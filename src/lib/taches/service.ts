import type { PrismaClient } from '@/generated/prisma/client';
import { envoyerRappels } from '../actions/service';
import { invaliderCourrier } from '../courrier';
import { evaluerAlertes } from '../alertes/service';
import { surveillerImports } from '../imports/surveillance';
import { evaluerAlertesVerifications } from '../verifications/alertes';
import { espaceEffectif } from '../reglages/dropbox';
import { espaceStockage, getStockage, invaliderStockage } from '../stockage';
import { stockageEffectif } from '../stockage/resolution';
import { reconcilierStockage, sonderStockage } from '../stockage/sante';
import { journaliser } from '../journal';
import { notifier } from '../notifications/service';
import { jourUtc } from '../scores/calcul';
import { evaluerNuit } from '../scores/evaluation';

// Traitements de nuit exécutés par le worker (ADR 0008). Chaque tâche est rejouable sans risque : la file ne
// sert qu'à ordonner, relancer après un échec et garder la trace de ce qui a tourné.

export interface DefinitionTache {
  nom: string;
  ordre: number;
  executer: (db: PrismaClient, jour: Date) => Promise<unknown>;
}

export const TACHES: readonly DefinitionTache[] = [
  { nom: 'imports.surveillance', ordre: 1, executer: (db, j) => surveillerImports(db, j) },
  { nom: 'scores.evaluation', ordre: 2, executer: (db, j) => evaluerNuit(db, j) },
  { nom: 'alertes.evaluation', ordre: 3, executer: (db, j) => evaluerAlertes(db, j) },
  { nom: 'actions.rappels', ordre: 4, executer: (db, j) => envoyerRappels(db, j) },
  {
    nom: 'verifications.alertes',
    ordre: 4,
    executer: (db, j) => evaluerAlertesVerifications(db, j),
  },
  // Le stockage est lu à l'exécution : une configuration absente fait échouer la tâche, pas le chargement du module.
  { nom: 'stockage.sonde', ordre: 5, executer: (db, j) => sonderEspaceEffectif(db, j) },
  { nom: 'stockage.reconciliation', ordre: 6, executer: (db, j) => reconcilierEtSignaler(db, j) },
];

/** La sonde vise le dossier des dépôts (sous-dossier compris) et passe même quand les dépôts sont désactivés. */
async function sonderEspaceEffectif(db: PrismaClient, jour: Date) {
  // Service brut (pas l'interrupteur Actif) mais erreurs expurgées : elles finissent dans le journal des tâches.
  const service = await stockageEffectif();
  return sonderStockage(service, await espaceEffectif(db), jour.toISOString().slice(0, 10));
}

/** Une fiche sans fichier est une preuve perdue : la tâche échoue, donc les administrateurs sont prévenus. Les orphelins sont seulement comptés. */
async function reconcilierEtSignaler(db: PrismaClient, jour: Date) {
  const bilan = await reconcilierStockage(
    db,
    getStockage(),
    espaceStockage(),
    jour,
    await espaceEffectif(db),
  );
  if (bilan.manquants.length > 0)
    throw new Error(
      `${bilan.manquants.length} fichier(s) absent(s) du stockage : ${bilan.manquants.slice(0, 3).join(', ')}`,
    );
  return bilan;
}

export const MAX_TENTATIVES = 3;
export const DELAI_ENTRE_TENTATIVES_MS = 5 * 60 * 1000;
/** Une tâche « en cours » depuis plus longtemps a perdu son processus : elle est reprise. */
export const DELAI_TACHE_BLOQUEE_MS = 30 * 60 * 1000;

/** Crée les tâches du jour (une seule fois par tâche et par jour). */
export async function planifierJour(
  db: PrismaClient,
  jour: Date,
  defs: readonly DefinitionTache[] = TACHES,
): Promise<number> {
  const j = jourUtc(jour);
  const r = await db.tacheNocturne.createMany({
    data: defs.map((t) => ({ nom: t.nom, ordre: t.ordre, jour: j, apresLe: jour })),
    skipDuplicates: true,
  });
  return r.count;
}

export async function reprendreBloquees(db: PrismaClient, maintenant: Date): Promise<number> {
  const limite = new Date(maintenant.getTime() - DELAI_TACHE_BLOQUEE_MS);
  const r = await db.tacheNocturne.updateMany({
    where: { statut: 'EN_COURS', debutLe: { lt: limite } },
    data: {
      statut: 'EN_ATTENTE',
      erreur: 'Reprise : le traitement précédent ne s’est pas terminé.',
    },
  });
  return r.count;
}

/** Réserve la prochaine tâche prête (la précédente du même jour doit être finie). Sûr avec plusieurs workers. */
export async function reserverProchaine(db: PrismaClient, maintenant: Date) {
  const candidates = await db.tacheNocturne.findMany({
    where: { statut: 'EN_ATTENTE', apresLe: { lte: maintenant } },
    orderBy: [{ jour: 'asc' }, { ordre: 'asc' }],
    take: 10,
  });
  for (const c of candidates) {
    const devant = await db.tacheNocturne.count({
      where: { jour: c.jour, ordre: { lt: c.ordre }, statut: { in: ['EN_ATTENTE', 'EN_COURS'] } },
    });
    if (devant > 0) continue;
    const r = await db.tacheNocturne.updateMany({
      where: { id: c.id, statut: 'EN_ATTENTE' },
      data: { statut: 'EN_COURS', debutLe: maintenant, tentatives: { increment: 1 } },
    });
    if (r.count === 1) return db.tacheNocturne.findUniqueOrThrow({ where: { id: c.id } });
  }
  return null;
}

async function prevenirAdmins(db: PrismaClient, nom: string) {
  const admins = await db.utilisateur.findMany({
    where: { actif: true, roleGlobal: 'ADMIN' },
    select: { id: true },
  });
  for (const a of admins) {
    await notifier(db, {
      utilisateurId: a.id,
      type: 'TRAITEMENT_ECHEC',
      titre: 'Traitement de nuit en échec',
      message: `La tâche « ${nom} » a échoué ${MAX_TENTATIVES} fois. Consultez le journal d’activité.`,
      lien: '/administration/journal',
    });
  }
}

/** Exécute une tâche réservée : succès, nouvelle tentative différée, ou échec définitif avec alerte. */
export async function executerTache(
  db: PrismaClient,
  tache: { id: string; nom: string; jour: Date; tentatives: number },
  maintenant: Date = new Date(),
  defs: readonly DefinitionTache[] = TACHES,
): Promise<'TERMINEE' | 'REPRISE' | 'ECHEC'> {
  // Les réglages de messagerie et de stockage ont pu changer depuis un autre processus (l'application web).
  invaliderCourrier();
  invaliderStockage();
  const def = defs.find((t) => t.nom === tache.nom);
  try {
    if (!def) throw new Error('Tâche inconnue.');
    const resultat = await def.executer(db, maintenant);
    await db.tacheNocturne.update({
      where: { id: tache.id },
      data: { statut: 'TERMINEE', finLe: new Date(), erreur: null, resultat: resultat as object },
    });
    await journaliser(db, {
      utilisateurId: null,
      action: 'TACHE_NOCTURNE',
      entite: 'TacheNocturne',
      entiteId: tache.id,
      apres: { nom: tache.nom, statut: 'TERMINEE' },
    });
    return 'TERMINEE';
  } catch (e) {
    const message = (e instanceof Error ? e.message : String(e)).slice(0, 500);
    const definitif = tache.tentatives >= MAX_TENTATIVES;
    await db.tacheNocturne.update({
      where: { id: tache.id },
      data: {
        statut: definitif ? 'ECHEC' : 'EN_ATTENTE',
        finLe: new Date(),
        erreur: message,
        apresLe: new Date(maintenant.getTime() + DELAI_ENTRE_TENTATIVES_MS * tache.tentatives),
      },
    });
    await journaliser(db, {
      utilisateurId: null,
      action: 'TACHE_NOCTURNE',
      entite: 'TacheNocturne',
      entiteId: tache.id,
      apres: {
        nom: tache.nom,
        statut: definitif ? 'ECHEC' : 'EN_ATTENTE',
        tentative: tache.tentatives,
      },
    });
    if (definitif) await prevenirAdmins(db, tache.nom);
    return definitif ? 'ECHEC' : 'REPRISE';
  }
}

/**
 * Un tour du worker : planifie le jour si l'heure est passée, reprend les tâches bloquées, puis exécute
 * tout ce qui est prêt. Renvoie ce qui a tourné.
 */
export async function executerCycle(
  db: PrismaClient,
  maintenant: Date,
  heureUtc: number,
  defs: readonly DefinitionTache[] = TACHES,
): Promise<{ nom: string; issue: string }[]> {
  if (maintenant.getUTCHours() >= heureUtc) await planifierJour(db, maintenant, defs);
  await reprendreBloquees(db, maintenant);
  const faits: { nom: string; issue: string }[] = [];
  for (let i = 0; i < defs.length * MAX_TENTATIVES; i++) {
    const t = await reserverProchaine(db, maintenant);
    if (!t) break;
    faits.push({ nom: t.nom, issue: await executerTache(db, t, maintenant, defs) });
  }
  return faits;
}
