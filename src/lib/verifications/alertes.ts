import type { PrismaClient } from '@/generated/prisma/client';
import { responsablesCentre } from '../actions/service';
import { utilisateursRole } from '../alertes/service';
import { journaliser } from '../journal';
import { notifier } from '../notifications/service';
import { type EtatCouple, etatsCouples } from './service';

export interface BilanAlertesVerifications {
  ouvertes: number;
  escaladees: number;
  resolues: number;
}

type Niveau = 'ALERTE' | 'ESCALADE';
const RANG: Record<Niveau, number> = { ALERTE: 1, ESCALADE: 2 };

const date = (d: Date) => d.toLocaleDateString('fr-FR', { timeZone: 'UTC' });

/** Notification de changement de niveau. Aucun texte ne contient de donnée de patient. */
async function prevenir(db: PrismaClient, c: EtatCouple, niveau: Niveau) {
  const lien = `/controles/${c.centreId}/${c.engagementId}`;
  const echeance = c.echeance ? date(c.echeance) : '';
  const responsables = await responsablesCentre(db, c.centreId);
  if (niveau === 'ALERTE') {
    for (const id of responsables) {
      await notifier(db, {
        utilisateurId: id,
        type: 'VERIFICATION_ECHEANCE',
        titre: `Vérification à renouveler : ${c.centreNom}`,
        message: `« ${c.engagementLibelle} » arrive à échéance le ${echeance}.`,
        lien,
      });
    }
    return;
  }
  const dest = new Set([
    ...responsables,
    ...(await utilisateursRole(db, 'REFERENT_QUALITE')),
    ...(await utilisateursRole(db, 'SIEGE_QUALITE')),
  ]);
  for (const id of dest) {
    await notifier(db, {
      utilisateurId: id,
      type: 'VERIFICATION_ECHUE',
      titre: `Vérification échue : ${c.centreNom}`,
      message: `« ${c.engagementLibelle} » n'est plus vérifié depuis le ${echeance}.`,
      lien,
    });
  }
}

/**
 * Évalue les alertes d'échéance de vérification (famille VERIFICATION, indépendante des alertes de score).
 * Idempotent : une alerte ouverte par couple centre × engagement, une notification seulement quand le niveau monte.
 * Bientôt échu → ALERTE ; échu → ESCALADE ; à jour, sans preuve ou non applicable → résolue ; jamais vérifié → inchangé.
 */
export async function evaluerAlertesVerifications(
  db: PrismaClient,
  jour: Date = new Date(),
  options: { centreIds?: string[] } = {},
): Promise<BilanAlertesVerifications> {
  const { centreIds } = options;
  const [couples, ouvertes] = await Promise.all([
    etatsCouples(db, centreIds, jour),
    db.alerte.findMany({
      where: {
        famille: 'VERIFICATION',
        statut: 'OUVERTE',
        ...(centreIds ? { centreId: { in: centreIds } } : {}),
      },
    }),
  ]);
  const ouverteParCle = new Map(ouvertes.map((a) => [`${a.centreId}|${a.engagementId}`, a]));
  const bilan: BilanAlertesVerifications = { ouvertes: 0, escaladees: 0, resolues: 0 };
  const vus = new Set<string>();
  const statutParCle = new Map(couples.map((c) => [`${c.centreId}|${c.engagementId}`, c.statut]));

  for (const c of couples) {
    const cle = `${c.centreId}|${c.engagementId}`;
    const cible: Niveau | null =
      c.statut === 'ECHU' ? 'ESCALADE' : c.statut === 'BIENTOT' ? 'ALERTE' : null;
    if (!cible) continue;
    vus.add(cle);
    const existante = ouverteParCle.get(cle);
    if (!existante) {
      const a = await db.alerte.create({
        data: {
          centreId: c.centreId,
          engagementId: c.engagementId,
          famille: 'VERIFICATION',
          niveau: cible,
          ouverteLe: jour,
        },
      });
      await journaliser(db, {
        utilisateurId: null,
        action: 'alerte.ouverte',
        entite: 'Alerte',
        entiteId: a.id,
        apres: { famille: 'VERIFICATION', niveau: cible },
      });
      await prevenir(db, c, cible);
      bilan.ouvertes++;
      if (cible === 'ESCALADE') bilan.escaladees++;
      continue;
    }
    const courant = existante.niveau as Niveau;
    if (courant === cible) continue;
    await db.alerte.update({ where: { id: existante.id }, data: { niveau: cible } });
    await journaliser(db, {
      utilisateurId: null,
      action: 'alerte.niveau',
      entite: 'Alerte',
      entiteId: existante.id,
      avant: { niveau: courant },
      apres: { niveau: cible },
    });
    // On ne renotifie pas quand le niveau redescend (échéance repoussée).
    if (RANG[cible] > RANG[courant]) {
      await prevenir(db, c, cible);
      bilan.escaladees++;
    }
  }

  // Résolution : couple vérifié (A_JOUR, SANS_PREUVE) ou NON_APPLICABLE. Un couple JAMAIS (vérification annulée)
  // garde son alerte ouverte, intacte. Un couple que etatsCouples ne renvoie plus (centre désactivé, engagement
  // hors référentiel actif) est résolu : il n'y a plus rien à surveiller.
  for (const a of ouvertes) {
    const cle = `${a.centreId}|${a.engagementId}`;
    if (vus.has(cle) || statutParCle.get(cle) === 'JAMAIS') continue;
    await db.alerte.update({ where: { id: a.id }, data: { statut: 'RESOLUE', resolueLe: jour } });
    await journaliser(db, {
      utilisateurId: null,
      action: 'alerte.resolue',
      entite: 'Alerte',
      entiteId: a.id,
      avant: { niveau: a.niveau },
    });
    bilan.resolues++;
  }
  return bilan;
}
