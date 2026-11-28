import { z } from 'zod';
import type { PrismaClient } from '@/generated/prisma/client';
import { lireAction, passerEnCours, peutRemplir } from '../actions/service';
import type { Acteur } from '../droits';
import { journaliser } from '../journal';
import { champsManquants, controlerNote } from './regles';

export class ErreurSeance extends Error {}

const Saisie = z.object({
  realisee: z.boolean(),
  dateRealisee: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .or(z.literal('')),
  evolution: z
    .enum(['STABLE', 'LEGERE_EVOLUTION', 'ORIENTER_MEDECIN'])
    .optional()
    .or(z.literal('')),
  satisfaction: z
    .enum(['TRES_SATISFAIT', 'SATISFAIT', 'MITIGE', 'PEU_SATISFAIT', 'PAS_SATISFAIT'])
    .optional()
    .or(z.literal('')),
  note: z.string().trim().max(1000).optional(),
  confirmeSansNomPatient: z.boolean(),
  type: z.enum(['M3', 'M6', 'M12']).default('M6'),
  /** Vrai : « Valider cette séance ». Faux : « Continuer plus tard » (enregistrement partiel). */
  terminer: z.boolean(),
});

export type EntreeSeance = z.input<typeof Saisie>;

/**
 * Saisit la séance de contrôle d'un dossier dans une action (écran 6). L'acteur doit pouvoir remplir l'action
 * (gérant, responsable, ou collaborateur assigné). Un enregistrement partiel est permis ; la validation exige
 * date, évolution, ressenti et la case « aucun nom de patient ». La note est contrôlée dans tous les cas.
 */
export async function saisirSeance(
  db: PrismaClient,
  acteur: Acteur,
  actionId: string,
  dossierId: string,
  entree: EntreeSeance,
  maintenant: Date = new Date(),
): Promise<{ termine: boolean }> {
  const action = await lireAction(db, acteur, actionId);
  if (!action || !peutRemplir(acteur, action)) throw new ErreurSeance('Action introuvable.');
  if (action.statut === 'CLOTUREE' || action.statut === 'ANNULEE') {
    throw new ErreurSeance('Cette action n’est plus modifiable.');
  }
  if (!action.dossiers.some((d) => d.dossierId === dossierId)) {
    throw new ErreurSeance('Ce dossier ne fait pas partie de l’action.');
  }
  const p = Saisie.safeParse(entree);
  if (!p.success) throw new ErreurSeance('Saisie invalide.');
  const s = p.data;

  const note = s.note ?? '';
  if (note) {
    const c = controlerNote(note);
    if (!c.ok) throw new ErreurSeance(c.raison);
  }
  const date = s.dateRealisee ? new Date(`${s.dateRealisee}T00:00:00.000Z`) : null;
  if (
    date &&
    (Number.isNaN(date.getTime()) || date.getTime() > maintenant.getTime() + 86_400_000)
  ) {
    throw new ErreurSeance('La date de la séance est invalide ou future.');
  }
  const evolution = s.evolution || null;
  const satisfaction = s.satisfaction || null;
  if (s.terminer) {
    const manque = champsManquants({
      realisee: s.realisee,
      dateRealisee: date,
      evolution,
      satisfaction,
      confirmeSansNomPatient: s.confirmeSansNomPatient,
    });
    if (manque.length > 0) throw new ErreurSeance(`Il manque : ${manque.join(', ')}.`);
  }
  const statut = s.terminer ? (s.realisee ? 'REALISEE' : 'NON_REALISEE') : 'PROGRAMMEE';
  const donnees = {
    actionId: action.id,
    statut: statut as 'REALISEE' | 'NON_REALISEE' | 'PROGRAMMEE',
    dateRealisee: s.realisee ? date : null,
    evolution: s.realisee ? evolution : null,
    satisfaction: s.realisee ? satisfaction : null,
    note: note || null,
    confirmeSansNomPatient: s.confirmeSansNomPatient,
    saisiPar: acteur.id,
  };
  const seance = await db.seanceControle.upsert({
    where: { dossierId_type: { dossierId, type: s.type } },
    create: { dossierId, type: s.type, ...donnees },
    update: donnees,
  });
  await passerEnCours(db, acteur.id, action.id);
  // Le journal ne reçoit ni la note ni les valeurs de santé : seulement l'identifiant et l'état.
  await journaliser(db, {
    utilisateurId: acteur.id,
    action: 'seance.saisie',
    entite: 'Action',
    entiteId: action.id,
    apres: { seanceId: seance.id, statut },
  });
  return { termine: s.terminer };
}
