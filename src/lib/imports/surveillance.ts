import type { PrismaClient, SourceImport } from '@/generated/prisma/client';
import { journaliser } from '../journal';
import { notifier } from '../notifications/service';
import { ajouterJours, jourUtc } from '../scores/calcul';
import { joursSansDonnee } from '../scores/evaluation';
import { STATUTS_EXPLOITABLES, verifierTransition } from './statuts';

export interface BilanSurveillance {
  manquants: number;
  notifies: number;
}

const SOURCES: readonly SourceImport[] = ['COSIUM', 'WIZZVILLE'];
const LIBELLE_SOURCE: Record<SourceImport, string> = { COSIUM: 'Cosium', WIZZVILLE: 'Wizzville' };

/**
 * Surveillance de la nuit (SPEC 4.6) : un centre actif sans export exploitable depuis `evaluation.jours_sans_donnee`
 * jours (3 par défaut) passe « manquant » pour ce logiciel, et la qualité est prévenue. Une seule ligne
 * « manquant » reste ouverte par centre et logiciel ; elle disparaît quand un export tardif arrive.
 * Rejouable sans risque : un deuxième passage le même jour ne crée ni doublon ni nouvelle notification.
 */
export async function surveillerImports(
  db: PrismaClient,
  jour: Date = new Date(),
  options: { centreIds?: string[] } = {},
): Promise<BilanSurveillance> {
  const aujourdhui = jourUtc(jour);
  const delai = await joursSansDonnee(db);
  const limite = ajouterJours(aujourdhui, -delai);
  const centres = await db.centre.findMany({
    where: { actif: true, ...(options.centreIds ? { id: { in: options.centreIds } } : {}) },
    select: { id: true },
  });

  const recents = await db.import.findMany({
    where: { statut: { in: [...STATUTS_EXPLOITABLES] }, periode: { gt: limite } },
    select: { centreId: true, source: true },
  });
  const aJour = new Set(recents.map((r) => `${r.centreId}|${r.source}`));
  const ouverts = await db.import.findMany({ where: { statut: 'MANQUANT' } });
  const ouvert = new Map(ouverts.map((o) => [`${o.centreId}|${o.source}`, o]));

  const parSource: Record<SourceImport, number> = { COSIUM: 0, WIZZVILLE: 0 };
  for (const c of centres) {
    for (const source of SOURCES) {
      const cle = `${c.id}|${source}`;
      const deja = ouvert.get(cle);
      if (aJour.has(cle)) {
        if (deja) await db.import.delete({ where: { id: deja.id } });
        continue;
      }
      parSource[source]++;
      const message = `Aucun export reçu depuis ${delai} jours.`;
      if (deja) {
        if (deja.periode.getTime() !== aujourdhui.getTime()) {
          await db.import.update({
            where: { id: deja.id },
            data: { periode: aujourdhui, message },
          });
        }
        continue;
      }
      verifierTransition('ATTENDU', 'MANQUANT');
      const cree = await db.import.create({
        data: { source, centreId: c.id, periode: aujourdhui, statut: 'MANQUANT', message },
      });
      await journaliser(db, {
        utilisateurId: null,
        action: 'import.statut',
        entite: 'Import',
        entiteId: cree.id,
        avant: { statut: 'ATTENDU' },
        apres: { statut: 'MANQUANT' },
      });
    }
  }

  const manquants = parSource.COSIUM + parSource.WIZZVILLE;
  let notifies = 0;
  if (manquants > 0) {
    const destinataires = await db.utilisateur.findMany({
      where: { actif: true, roleGlobal: { in: ['SIEGE_QUALITE', 'ADMIN'] } },
      select: { id: true },
    });
    const detail = SOURCES.filter((s) => parSource[s] > 0)
      .map((s) => `${LIBELLE_SOURCE[s]} : ${parSource[s]} centre${parSource[s] > 1 ? 's' : ''}`)
      .join(' ; ');
    for (const u of destinataires) {
      const dejaPrevenu = await db.notification.count({
        where: {
          utilisateurId: u.id,
          type: 'IMPORT_MANQUANT',
          createdAt: { gte: jourUtc(new Date()) },
        },
      });
      if (dejaPrevenu > 0) continue;
      await notifier(db, {
        utilisateurId: u.id,
        type: 'IMPORT_MANQUANT',
        titre: 'Exports manquants',
        message: `Aucun export reçu depuis ${delai} jours — ${detail}.`,
        lien: '/imports',
      });
      notifies++;
    }
  }
  return { manquants, notifies };
}
