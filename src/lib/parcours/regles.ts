import type { EtapeCertification, StatutEtape } from '@/generated/prisma/client';

// Parcours de certification (SPEC 4.8) : six étapes dans l'ordre. Le SPEC ne dit pas qui les fait avancer ni d'où
// viennent les dates (question 21) : ces règles ne portent que sur la cohérence de l'enchaînement.

export const ORDRE_ETAPES: readonly EtapeCertification[] = [
  'AUTO_EVALUATION',
  'RECEVABILITE',
  'AUDIT_SUR_SITE',
  'RAPPORT',
  'CERTIFICAT',
  'AUDITS_SUIVI',
];

export const LIBELLE_ETAPE: Record<EtapeCertification, string> = {
  AUTO_EVALUATION: 'Auto-évaluation',
  RECEVABILITE: 'Recevabilité',
  AUDIT_SUR_SITE: 'Audit sur site',
  RAPPORT: 'Rapport',
  CERTIFICAT: 'Certificat',
  AUDITS_SUIVI: 'Audits de suivi',
};

export const LIBELLE_STATUT_ETAPE: Record<StatutEtape, string> = {
  FAIT: 'Fait',
  EN_COURS: 'En cours',
  A_VENIR: 'À venir',
};

export type EtatParcours = Partial<
  Record<EtapeCertification, { statut: StatutEtape; date: Date | null }>
>;

export class ChangementEtapeInterdit extends Error {}

const statutDe = (e: EtatParcours, etape: EtapeCertification): StatutEtape =>
  e[etape]?.statut ?? 'A_VENIR';

/**
 * Vérifie qu'un changement garde le parcours cohérent : une étape ne démarre que si les précédentes sont faites,
 * et on ne remet « à venir » une étape que si aucune étape suivante n'a commencé. Une étape faite exige sa date.
 */
export function verifierChangement(
  etat: EtatParcours,
  etape: EtapeCertification,
  statut: StatutEtape,
  date: Date | null,
  aujourdhui: Date = new Date(),
): void {
  const i = ORDRE_ETAPES.indexOf(etape);
  if (statut === 'FAIT') {
    if (!date) throw new ChangementEtapeInterdit('Indiquez la date de réalisation.');
    if (date.getTime() > aujourdhui.getTime() + 24 * 3600_000) {
      throw new ChangementEtapeInterdit('Une étape faite ne peut pas avoir une date future.');
    }
  }
  if (statut !== 'A_VENIR') {
    const bloquante = ORDRE_ETAPES.slice(0, i).find((e) => statutDe(etat, e) !== 'FAIT');
    if (bloquante) {
      throw new ChangementEtapeInterdit(
        `Terminez d’abord l’étape « ${LIBELLE_ETAPE[bloquante]} ».`,
      );
    }
  } else {
    const suivante = ORDRE_ETAPES.slice(i + 1).find((e) => statutDe(etat, e) !== 'A_VENIR');
    if (suivante) {
      throw new ChangementEtapeInterdit(
        `L’étape « ${LIBELLE_ETAPE[suivante]} » a déjà commencé : remettez-la d’abord à venir.`,
      );
    }
  }
}

const ajouterAns = (d: Date, n: number) => {
  const r = new Date(d.getTime());
  r.setUTCFullYear(r.getUTCFullYear() + n);
  return r;
};

/** Le certificat est valable 3 ans ; un audit de suivi a lieu chaque année (SPEC 4.8). */
export function echeances(etat: EtatParcours): {
  validJusqu: Date | null;
  prochainSuivi: Date | null;
} {
  const c = etat.CERTIFICAT;
  if (c?.statut !== 'FAIT' || !c.date) return { validJusqu: null, prochainSuivi: null };
  const suivi = etat.AUDITS_SUIVI;
  const base = suivi?.statut === 'FAIT' && suivi.date ? suivi.date : c.date;
  return { validJusqu: ajouterAns(c.date, 3), prochainSuivi: ajouterAns(base, 1) };
}
