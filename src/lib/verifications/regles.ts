// Registre des vérifications NF518 : règles pures (échéance, statut, contrôles de date). Pas d'accès base.
// Toutes les comparaisons de dates se font sur des jours UTC.

export type StatutControle =
  'NON_APPLICABLE' | 'JAMAIS' | 'ECHU' | 'BIENTOT' | 'SANS_PREUVE' | 'A_JOUR';

export const LIBELLE_STATUT_CONTROLE: Record<StatutControle, string> = {
  NON_APPLICABLE: 'Non applicable',
  JAMAIS: 'Jamais vérifié',
  ECHU: 'Échu',
  BIENTOT: 'Bientôt échu',
  SANS_PREUVE: 'Validé sans preuve',
  A_JOUR: 'À jour',
};

const JOUR_MS = 86_400_000;
const LIMITE_ANCIENNETE_JOURS = 30;

export type CodeErreurVerification =
  | 'DATE_FUTURE'
  | 'DATE_TROP_ANCIENNE'
  | 'PREUVE_INVALIDE'
  | 'PREUVE_ECHUE'
  | 'NON_APPLICABLE'
  | 'CONFIRMATION_REQUISE'
  | 'MOTIF_REQUIS'
  | 'INTERDIT'
  | 'DUREE_INVALIDE';

export const MESSAGE_ERREUR_VERIFICATION: Record<CodeErreurVerification, string> = {
  DATE_FUTURE: 'La date de vérification ne peut pas être dans le futur.',
  DATE_TROP_ANCIENNE: `La date de vérification ne peut pas remonter à plus de ${LIMITE_ANCIENNETE_JOURS} jours.`,
  PREUVE_INVALIDE: 'La preuve choisie n’est pas valide pour cette exigence.',
  PREUVE_ECHUE: 'La preuve choisie est échue.',
  NON_APPLICABLE: 'Cette exigence est marquée non applicable.',
  CONFIRMATION_REQUISE: 'Une confirmation est requise pour poursuivre.',
  MOTIF_REQUIS: 'Indiquez un motif.',
  INTERDIT: 'Action non autorisée.',
  DUREE_INVALIDE: 'La durée de validité doit être un nombre entier de mois entre 1 et 60.',
};

export class ErreurVerification extends Error {
  constructor(
    public readonly code: CodeErreurVerification,
    message: string = MESSAGE_ERREUR_VERIFICATION[code],
  ) {
    super(message);
    this.name = 'ErreurVerification';
  }
}

const jourUtc = (d: Date) => Math.floor(d.getTime() / JOUR_MS);

/** Ajoute des mois en UTC ; le jour est borné au dernier jour du mois d'arrivée (31/01 + 1 mois = 28/02). */
const ajouterMois = (d: Date, n: number) => {
  const total = d.getUTCFullYear() * 12 + d.getUTCMonth() + n;
  const annee = Math.floor(total / 12);
  const mois = total - annee * 12;
  const dernierJour = new Date(Date.UTC(annee, mois + 1, 0)).getUTCDate();
  const r = new Date(d.getTime());
  r.setUTCFullYear(annee, mois, Math.min(d.getUTCDate(), dernierJour));
  return r;
};

/** L'échéance du document prime sur la durée d'engagement, même si elle est plus proche. */
export function calculerEcheance(
  verifieLe: Date,
  dureeMois: number,
  echeanceDocument: Date | null,
): { echeance: Date; origine: 'DUREE_ENGAGEMENT' | 'DOCUMENT' } {
  if (echeanceDocument) return { echeance: echeanceDocument, origine: 'DOCUMENT' };
  return { echeance: ajouterMois(verifieLe, dureeMois), origine: 'DUREE_ENGAGEMENT' };
}

/** Priorité : non applicable, jamais, échu, bientôt, sans preuve, à jour. */
export function statutControle(
  e: { nonApplicable: boolean; derniere: { echeance: Date; sansPreuve: boolean } | null },
  aujourdhui: Date,
  seuilJours: number,
): StatutControle {
  if (e.nonApplicable) return 'NON_APPLICABLE';
  if (!e.derniere) return 'JAMAIS';
  const reste = jourUtc(e.derniere.echeance) - jourUtc(aujourdhui);
  if (reste < 0) return 'ECHU';
  if (reste <= seuilJours) return 'BIENTOT';
  if (e.derniere.sansPreuve) return 'SANS_PREUVE';
  return 'A_JOUR';
}

export function verifierDateControle(verifieLe: Date, aujourdhui: Date): void {
  const ecart = jourUtc(aujourdhui) - jourUtc(verifieLe);
  if (ecart < 0) throw new ErreurVerification('DATE_FUTURE');
  if (ecart > LIMITE_ANCIENNETE_JOURS) throw new ErreurVerification('DATE_TROP_ANCIENNE');
}

/**
 * Dernière vérification non annulée : `verifieLe` (jour UTC) le plus récent, puis `createdAt` le plus récent
 * en cas d'égalité ; `null` si tout est annulé. Une saisie antidatée plus tard ne supplante pas un contrôle plus récent.
 */
export function derniereValide<
  T extends { verifieLe: Date; createdAt: Date; annuleeLe: Date | null },
>(l: readonly T[]): T | null {
  let res: T | null = null;
  for (const x of l) {
    if (x.annuleeLe) continue;
    if (!res) {
      res = x;
      continue;
    }
    const dx = jourUtc(x.verifieLe);
    const dr = jourUtc(res.verifieLe);
    if (dx > dr || (dx === dr && x.createdAt.getTime() > res.createdAt.getTime())) res = x;
  }
  return res;
}
