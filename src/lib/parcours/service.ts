import { z } from 'zod';
import type { EtapeCertification, PrismaClient, StatutEtape } from '@/generated/prisma/client';
import { trouverCentre } from '../acces/centres';
import type { Acteur } from '../droits';
import { journaliser } from '../journal';
import {
  ChangementEtapeInterdit,
  echeances,
  type EtatParcours,
  ORDRE_ETAPES,
  verifierChangement,
} from './regles';

export async function lireParcours(db: PrismaClient, centreId: string) {
  const lignes = await db.etapeParcours.findMany({ where: { centreId } });
  const etat: EtatParcours = {};
  for (const l of lignes) etat[l.etape] = { statut: l.statut, date: l.date };
  return {
    etapes: ORDRE_ETAPES.map((etape) => ({
      etape,
      statut: etat[etape]?.statut ?? ('A_VENIR' as StatutEtape),
      date: etat[etape]?.date ?? null,
    })),
    ...echeances(etat),
  };
}

const Entree = z.object({
  etape: z.enum(ORDRE_ETAPES as [EtapeCertification, ...EtapeCertification[]]),
  statut: z.enum(['FAIT', 'EN_COURS', 'A_VENIR']),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .or(z.literal('')),
});

export class ErreurParcours extends Error {}

/** Fait avancer (ou corrige) une étape du parcours d'un centre. Droit `PARCOURS_ECRIRE`, enchaînement vérifié, journalisé. */
export async function definirEtape(
  db: PrismaClient,
  acteur: Acteur,
  centreId: string,
  entree: { etape: string; statut: string; date?: string },
  maintenant: Date = new Date(),
): Promise<void> {
  const centre = await trouverCentre(db, acteur, 'PARCOURS_ECRIRE', centreId);
  if (!centre) throw new ErreurParcours('Centre introuvable.');
  const p = Entree.safeParse(entree);
  if (!p.success) throw new ErreurParcours('Étape, statut ou date invalide.');
  const date = p.data.date ? new Date(`${p.data.date}T00:00:00.000Z`) : null;
  if (date && Number.isNaN(date.getTime())) throw new ErreurParcours('Date invalide.');

  const actuel = await lireParcours(db, centre.id);
  const etat: EtatParcours = {};
  for (const e of actuel.etapes) etat[e.etape] = { statut: e.statut, date: e.date };
  try {
    verifierChangement(etat, p.data.etape, p.data.statut, date, maintenant);
  } catch (e) {
    if (e instanceof ChangementEtapeInterdit) throw new ErreurParcours(e.message);
    throw e;
  }
  const avant = etat[p.data.etape];
  if (p.data.statut === 'A_VENIR') {
    await db.etapeParcours.deleteMany({ where: { centreId: centre.id, etape: p.data.etape } });
  } else {
    await db.etapeParcours.upsert({
      where: { centreId_etape: { centreId: centre.id, etape: p.data.etape } },
      create: { centreId: centre.id, etape: p.data.etape, statut: p.data.statut, date },
      update: { statut: p.data.statut, date },
    });
  }
  await journaliser(db, {
    utilisateurId: acteur.id,
    action: 'parcours.etape',
    entite: 'Centre',
    entiteId: centre.id,
    avant: { etape: p.data.etape, statut: avant?.statut ?? 'A_VENIR' },
    apres: { etape: p.data.etape, statut: p.data.statut, date: p.data.date || null },
  });
}
