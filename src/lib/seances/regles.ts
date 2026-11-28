import type { EvolutionAudition, Satisfaction } from '@/generated/prisma/client';

export const LIBELLE_EVOLUTION: Record<EvolutionAudition, string> = {
  STABLE: 'Stable',
  LEGERE_EVOLUTION: 'Légère évolution',
  ORIENTER_MEDECIN: 'À orienter vers un médecin',
};

export const LIBELLE_SATISFACTION: Record<Satisfaction, string> = {
  TRES_SATISFAIT: 'Très satisfait',
  SATISFAIT: 'Satisfait',
  MITIGE: 'Mitigé',
  PEU_SATISFAIT: 'Peu satisfait',
  PAS_SATISFAIT: 'Pas satisfait',
};

const NOM_PROPRE = "[A-ZÀ-ÖØ-Þ][a-zà-öø-ÿ'’-]{2,}";
const MOTIFS: { motif: RegExp; raison: string }[] = [
  {
    motif: new RegExp(
      `\\b(?:[Mm]\\.|[Mm]r|[Mm]me|[Mm]lle|[Mm]onsieur|[Mm]adame|[Mm]ademoiselle|[Dd]r|[Dd]octeur)\\s+${NOM_PROPRE}`,
    ),
    raison: 'une civilité suivie d’un nom',
  },
  { motif: /\b\d{1,2}[/.-]\d{1,2}[/.-](?:19|20)?\d{2}\b/, raison: 'une date complète' },
  { motif: /\bn[ée]e?\s+le\b/i, raison: 'une date de naissance' },
  { motif: /[\w.+-]+@[\w-]+\.[\w.-]+/, raison: 'une adresse e-mail' },
  { motif: /(?:\+33|\b0)\s?[1-9](?:[\s.-]?\d{2}){4}\b/, raison: 'un numéro de téléphone' },
];

/**
 * Contrôle de la note libre d'une séance : refuse les formes qui ressemblent à une donnée d'identité.
 * C'est un garde-fou (civilité + nom, date, e-mail, téléphone), pas une garantie : la case « aucun nom
 * de patient » reste obligatoire. Un prénom ou un nom écrit seul n'est pas détectable.
 */
export function controlerNote(texte: string): { ok: true } | { ok: false; raison: string } {
  for (const m of MOTIFS) {
    if (m.motif.test(texte)) {
      return { ok: false, raison: `La note semble contenir ${m.raison} : retirez-le.` };
    }
  }
  return { ok: true };
}

export interface SaisieSeance {
  realisee: boolean;
  dateRealisee?: Date | null;
  evolution?: EvolutionAudition | null;
  satisfaction?: Satisfaction | null;
  confirmeSansNomPatient: boolean;
}

/** Champs manquants pour valider la séance (SPEC 4.1 : date, évolution, satisfaction et case cochée). */
export function champsManquants(s: SaisieSeance): string[] {
  const m: string[] = [];
  if (s.realisee) {
    if (!s.dateRealisee) m.push('la date de la séance');
    if (!s.evolution) m.push('l’évolution de l’audition');
    if (!s.satisfaction) m.push('le ressenti du patient');
  }
  if (!s.confirmeSansNomPatient) m.push('la confirmation « aucun nom de patient »');
  return m;
}
