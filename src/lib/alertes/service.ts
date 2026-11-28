import type { Alerte, PrismaClient } from '@/generated/prisma/client';
import { responsablesCentre } from '../actions/service';
import { journaliser } from '../journal';
import { notifier } from '../notifications/service';
import { JOURS_ESCALADE, LIBELLE_NIVEAU, niveauCible, type NiveauScore, RANG } from './regles';

const JOUR_MS = 86_400_000;
const jourUtc = (d: Date) =>
  new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

async function utilisateursRole(db: PrismaClient, role: 'SIEGE_QUALITE' | 'REFERENT_QUALITE') {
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
    for (const id of await utilisateursRole(db, 'SIEGE_QUALITE')) {
      await notifier(db, {
        utilisateurId: id,
        type: 'ALERTE_ESCALADE',
        titre: `Escalade : ${centre.nom}`,
        message: `« ${engagement.libelle} » reste sous 70 % depuis quatre semaines : un audit ciblé est à planifier sous 30 jours.`,
        lien: '/audits',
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
  const ouverteParCle = new Map(ouvertes.map((a) => [`${a.centreId}|${a.engagementId}`, a]));
  const bilan: BilanAlertes = { ouvertes: 0, changees: 0, resolues: 0, techniques: 0 };

  for (const [cle, h] of histo) {
    const [centreId, engagementId] = cle.split('|') as [string, string];
    const centre = centreParId.get(centreId);
    const engagement = engParId.get(engagementId);
    if (!centre || !engagement) continue;
    const cible = niveauCible(h, jour);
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
      await appliquerEffets(db, a, centre, engagement, cible, jour);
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
      await appliquerEffets(db, { ...existante, niveau: cible }, centre, engagement, cible, jour);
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

export function listerAlertesOuvertes(db: PrismaClient, centreIds?: string[]) {
  return db.alerte.findMany({
    where: { statut: 'OUVERTE', ...(centreIds ? { centreId: { in: centreIds } } : {}) },
    include: { centre: { select: { nom: true } }, engagement: { select: { libelle: true } } },
    orderBy: [{ niveau: 'desc' }, { ouverteLe: 'asc' }],
    take: 300,
  });
}

export { LIBELLE_NIVEAU };
