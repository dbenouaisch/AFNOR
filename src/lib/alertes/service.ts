import type { Alerte, PrismaClient } from '@/generated/prisma/client';
import { responsablesCentre } from '../actions/service';
import { planifierAuditCibleAuto } from '../audits/service';
import { journaliser } from '../journal';
import { notifier } from '../notifications/service';
import {
  JOURS_ESCALADE,
  LIBELLE_NIVEAU,
  moyennesHebdomadaires,
  niveauCible,
  type NiveauScore,
  RANG,
  SEMAINES_HEATMAP,
} from './regles';

const JOUR_MS = 86_400_000;
const jourUtc = (d: Date) =>
  new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

export async function utilisateursRole(
  db: PrismaClient,
  role: 'SIEGE_QUALITE' | 'REFERENT_QUALITE',
) {
  const u = await db.utilisateur.findMany({
    where: { roleGlobal: role, actif: true },
    select: { id: true },
  });
  return u.map((x) => x.id);
}

/** Effets d'un passage à un niveau (SPEC 4.5). Aucun texte ne contient de donnée de patient. */
async function appliquerEffets(
  db: PrismaClient,
  alerte: Alerte,
  centre: { id: string; nom: string },
  engagement: { libelle: string },
  niveau: NiveauScore,
  jour: Date,
  etalonnage = false,
) {
  const lien = `/centres/${centre.id}`;
  if (niveau === 'INFORMATION') {
    for (const id of await responsablesCentre(db, centre.id)) {
      await notifier(db, {
        utilisateurId: id,
        type: 'ALERTE_SCORE',
        titre: 'Une exigence passe sous 90 %',
        message: `« ${engagement.libelle} » est sous l’objectif de 90 %.`,
        lien: '/actions',
      });
    }
  } else if (niveau === 'ALERTE') {
    await db.action.create({
      data: {
        centreId: centre.id,
        engagementId: alerte.engagementId,
        alerteId: alerte.id,
        titre: `Rattraper : ${engagement.libelle}`.slice(0, 200),
        pourquoi: 'Le score de cette exigence reste sous 80 % depuis deux semaines.',
        origine: 'ALERTE',
        echeance: new Date(jour.getTime() + 14 * JOUR_MS),
      },
    });
    const dest = [
      ...(await responsablesCentre(db, centre.id)),
      ...(await utilisateursRole(db, 'REFERENT_QUALITE')),
    ];
    for (const id of dest) {
      await notifier(db, {
        utilisateurId: id,
        type: 'ALERTE_SCORE',
        titre: `Alerte : ${centre.nom}`,
        message: `« ${engagement.libelle} » reste sous 80 % depuis deux semaines ; une tâche est créée.`,
        lien,
      });
    }
  } else {
    // Escalade : un audit ciblé est planifié automatiquement (SPEC 4.5), sous 30 jours.
    const audit = await planifierAuditCibleAuto(db, centre.id, jour);
    const motif = etalonnage
      ? `le certificat d’étalonnage de « ${engagement.libelle} » est échu`
      : `« ${engagement.libelle} » reste sous 70 % depuis quatre semaines`;
    const suite = audit
      ? `un audit ciblé est planifié le ${audit.dateAudit.toLocaleDateString('fr-FR', { timeZone: 'UTC' })}.`
      : 'un audit ciblé est à planifier sous 30 jours (aucun contrôleur disponible ou audit déjà ouvert).';
    for (const id of await utilisateursRole(db, 'SIEGE_QUALITE')) {
      await notifier(db, {
        utilisateurId: id,
        type: 'ALERTE_ESCALADE',
        titre: `Escalade : ${centre.nom}`,
        message: `Pour ${centre.nom}, ${motif} : ${suite}`,
        lien: audit ? `/audits/${audit.id}` : '/audits',
      });
    }
  }
}

export interface BilanAlertes {
  ouvertes: number;
  changees: number;
  resolues: number;
  techniques: number;
}

/**
 * Clés « centre|engagement » dont le dernier certificat d'étalonnage (document non supprimé et non refusé,
 * rattaché à l'engagement qui porte la règle ETALONNAGE) est échu. Un centre sans certificat n'en fait pas partie
 * (le score de l'exigence s'en charge).
 */
export async function etalonnagesEchus(
  db: PrismaClient,
  jour: Date,
  centreIds?: string[],
): Promise<Set<string>> {
  const regles = await db.regle.findMany({
    where: { code: 'ETALONNAGE' },
    select: { engagementId: true },
  });
  const engagementIds = [...new Set(regles.map((r) => r.engagementId))];
  if (engagementIds.length === 0) return new Set();
  const docs = await db.document.findMany({
    where: {
      engagementId: { in: engagementIds },
      supprimeLe: null,
      statut: { not: 'REFUSE' },
      echeance: { not: null },
      centre: { actif: true, ...(centreIds ? { id: { in: centreIds } } : {}) },
    },
    select: { centreId: true, engagementId: true, echeance: true },
  });
  const derniere = new Map<string, Date>();
  for (const d of docs) {
    const cle = `${d.centreId}|${d.engagementId}`;
    const e = d.echeance!;
    const c = derniere.get(cle);
    if (!c || e > c) derniere.set(cle, e);
  }
  const echus = new Set<string>();
  for (const [cle, e] of derniere) if (e < jour) echus.add(cle);
  return echus;
}

/**
 * Évalue les alertes de score de tous les centres actifs à partir des 28 derniers jours de scores par exigence.
 * Idempotent : une alerte ouverte par centre et exigence, jamais de doublon ni de nouvel effet sans changement de niveau.
 * Un niveau qui baisse (score remonté) est rétrogradé ; une Escalade ne se résout que par un audit ciblé clôturé.
 */
export async function evaluerAlertes(
  db: PrismaClient,
  jourDonne: Date = new Date(),
  options: { centreIds?: string[] } = {},
): Promise<BilanAlertes> {
  const jour = jourUtc(jourDonne);
  const debut = new Date(jour.getTime() - (JOURS_ESCALADE - 1) * JOUR_MS);
  const [scores, ouvertes, centres, engagements] = await Promise.all([
    db.score.findMany({
      where: {
        engagementId: { not: null },
        jour: { gte: debut, lte: jour },
        centre: { actif: true, ...(options.centreIds ? { id: { in: options.centreIds } } : {}) },
      },
      select: { centreId: true, engagementId: true, jour: true, valeurPct: true },
    }),
    db.alerte.findMany({
      where: {
        famille: 'SCORE',
        statut: 'OUVERTE',
        ...(options.centreIds ? { centreId: { in: options.centreIds } } : {}),
      },
    }),
    db.centre.findMany({
      where: { actif: true, ...(options.centreIds ? { id: { in: options.centreIds } } : {}) },
      select: { id: true, nom: true },
    }),
    db.engagement.findMany({ select: { id: true, libelle: true } }),
  ]);
  const centreParId = new Map(centres.map((c) => [c.id, c]));
  const engParId = new Map(engagements.map((e) => [e.id, e]));
  const histo = new Map<string, { jour: Date; pct: number }[]>();
  for (const s of scores) {
    const cle = `${s.centreId}|${s.engagementId}`;
    const l = histo.get(cle) ?? [];
    l.push({ jour: s.jour, pct: Number(s.valeurPct) });
    histo.set(cle, l);
  }
  const echus = await etalonnagesEchus(db, jour, options.centreIds);
  for (const cle of echus) if (!histo.has(cle)) histo.set(cle, []);
  const ouverteParCle = new Map(ouvertes.map((a) => [`${a.centreId}|${a.engagementId}`, a]));
  const bilan: BilanAlertes = { ouvertes: 0, changees: 0, resolues: 0, techniques: 0 };

  for (const [cle, h] of histo) {
    const [centreId, engagementId] = cle.split('|') as [string, string];
    const centre = centreParId.get(centreId);
    const engagement = engParId.get(engagementId);
    if (!centre || !engagement) continue;
    // Un étalonnage échu déclenche directement l'escalade, quel que soit le score.
    const etalonnage = echus.has(cle);
    const cible: NiveauScore | null = etalonnage ? 'ESCALADE' : niveauCible(h, jour);
    const existante = ouverteParCle.get(cle);
    if (!existante) {
      if (!cible) continue;
      const a = await db.alerte.create({
        data: { centreId, engagementId, famille: 'SCORE', niveau: cible, ouverteLe: jour },
      });
      await journaliser(db, {
        utilisateurId: null,
        action: 'alerte.ouverte',
        entite: 'Alerte',
        entiteId: a.id,
        apres: { niveau: cible },
      });
      await appliquerEffets(db, a, centre, engagement, cible, jour, etalonnage);
      bilan.ouvertes++;
      continue;
    }
    const courant = existante.niveau as NiveauScore;
    if (!cible) {
      let resoudre = courant !== 'ESCALADE';
      if (courant === 'ESCALADE') {
        // Audit ciblé réalisé depuis l'ouverture de l'escalade, et score rétabli.
        resoudre =
          (await db.audit.count({
            where: {
              centreId,
              type: 'CIBLE',
              statut: 'CLOTURE',
              clotureLe: { gte: existante.ouverteLe },
            },
          })) > 0;
      }
      if (resoudre) {
        await db.alerte.update({
          where: { id: existante.id },
          data: { statut: 'RESOLUE', resolueLe: jour },
        });
        await journaliser(db, {
          utilisateurId: null,
          action: 'alerte.resolue',
          entite: 'Alerte',
          entiteId: existante.id,
          avant: { niveau: courant },
        });
        bilan.resolues++;
      }
      continue;
    }
    if (RANG[cible] === RANG[courant]) continue;
    await db.alerte.update({ where: { id: existante.id }, data: { niveau: cible } });
    await journaliser(db, {
      utilisateurId: null,
      action: 'alerte.niveau',
      entite: 'Alerte',
      entiteId: existante.id,
      avant: { niveau: courant },
      apres: { niveau: cible },
    });
    bilan.changees++;
    // Les effets ne se déclenchent qu'en montant ; en redescendant (score remonté), on ne renotifie pas.
    if (RANG[cible] > RANG[courant]) {
      await appliquerEffets(
        db,
        { ...existante, niveau: cible },
        centre,
        engagement,
        cible,
        jour,
        etalonnage,
      );
    }
  }

  // Alertes de score dont l'exigence n'a plus aucun score récent : elles restent ouvertes (rien à conclure).
  bilan.techniques = await evaluerAlertesTechniques(db, jour, options.centreIds);
  return bilan;
}

/** Famille technique : un export manquant ouvre une relance technique, résolue dès que l'export est reçu. */
async function evaluerAlertesTechniques(
  db: PrismaClient,
  jour: Date,
  centreIds?: string[],
): Promise<number> {
  const manquants = await db.import.findMany({
    where: { statut: 'MANQUANT', ...(centreIds ? { centreId: { in: centreIds } } : {}) },
    select: { centreId: true },
    distinct: ['centreId'],
  });
  const centresManquants = new Set(manquants.map((m) => m.centreId));
  const ouvertes = await db.alerte.findMany({
    where: {
      famille: 'TECHNIQUE',
      statut: 'OUVERTE',
      ...(centreIds ? { centreId: { in: centreIds } } : {}),
    },
  });
  const dejaOuvert = new Set(ouvertes.map((a) => a.centreId));
  let n = 0;
  for (const centreId of centresManquants) {
    if (dejaOuvert.has(centreId)) continue;
    const a = await db.alerte.create({
      data: {
        centreId,
        famille: 'TECHNIQUE',
        niveau: 'RELANCE_TECHNIQUE',
        ouverteLe: jour,
        prochaineAction: 'Relancer l’envoi de l’export.',
      },
    });
    await journaliser(db, {
      utilisateurId: null,
      action: 'alerte.ouverte',
      entite: 'Alerte',
      entiteId: a.id,
      apres: { niveau: 'RELANCE_TECHNIQUE' },
    });
    n++;
  }
  for (const a of ouvertes) {
    if (!centresManquants.has(a.centreId)) {
      await db.alerte.update({ where: { id: a.id }, data: { statut: 'RESOLUE', resolueLe: jour } });
    }
  }
  return n;
}

/** Alertes ouvertes de score et techniques ; celles des vérifications NF518 ont leur propre écran (/controles). */
export function listerAlertesOuvertes(db: PrismaClient, centreIds?: string[]) {
  return db.alerte.findMany({
    where: {
      statut: 'OUVERTE',
      famille: { not: 'VERIFICATION' },
      ...(centreIds ? { centreId: { in: centreIds } } : {}),
    },
    include: { centre: { select: { nom: true } }, engagement: { select: { libelle: true } } },
    orderBy: [{ niveau: 'desc' }, { ouverteLe: 'asc' }],
    take: 300,
  });
}

export { LIBELLE_NIVEAU };

export interface LigneHeatmap {
  centreId: string;
  centre: string;
  /** Moyenne hebdomadaire du score global du centre, de la plus ancienne à la plus récente semaine. */
  semaines: (number | null)[];
}

/** Carte de chaleur : score global hebdomadaire des centres sur 12 semaines, les plus bas en premier. */
export async function heatmapCentres(
  db: PrismaClient,
  centreIds: string[],
  jourDonne: Date = new Date(),
): Promise<LigneHeatmap[]> {
  const jour = jourUtc(jourDonne);
  const debut = new Date(jour.getTime() - (SEMAINES_HEATMAP * 7 - 1) * JOUR_MS);
  const [centres, scores] = await Promise.all([
    db.centre.findMany({
      where: { id: { in: centreIds }, actif: true },
      select: { id: true, nom: true },
    }),
    db.score.findMany({
      where: { centreId: { in: centreIds }, engagementId: null, jour: { gte: debut, lte: jour } },
      select: { centreId: true, jour: true, valeurPct: true },
    }),
  ]);
  const parCentre = new Map<string, { jour: Date; pct: number }[]>();
  for (const s of scores) {
    const l = parCentre.get(s.centreId) ?? [];
    l.push({ jour: s.jour, pct: Number(s.valeurPct) });
    parCentre.set(s.centreId, l);
  }
  const dernier = (l: (number | null)[]) => [...l].reverse().find((v) => v !== null) ?? 101;
  return centres
    .map((c) => ({
      centreId: c.id,
      centre: c.nom,
      semaines: moyennesHebdomadaires(parCentre.get(c.id) ?? [], jour),
    }))
    .sort((a, b) => dernier(a.semaines) - dernier(b.semaines) || a.centre.localeCompare(b.centre));
}
