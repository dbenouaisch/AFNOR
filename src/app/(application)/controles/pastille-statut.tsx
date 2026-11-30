import { LIBELLE_STATUT_CONTROLE, type StatutControle } from '@/lib/verifications/regles';
import { Pastille, type VariantePastille } from '@/ui/pastille';
import styles from './pastille-statut.module.css';

const VARIANTE: Record<StatutControle, VariantePastille> = {
  A_JOUR: 'ok',
  BIENTOT: 'attention',
  SANS_PREUVE: 'doux',
  ECHU: 'danger',
  JAMAIS: 'neutre',
  NON_APPLICABLE: 'neutre',
};

/** Statut d'un contrôle NF518. Le libellé est toujours affiché ; « Non applicable » est en plus rayé. */
export function PastilleStatut({ statut }: { statut: StatutControle }) {
  const pastille = (
    <Pastille variante={VARIANTE[statut]}>{LIBELLE_STATUT_CONTROLE[statut]}</Pastille>
  );
  return statut === 'NON_APPLICABLE' ? (
    <span className={styles.hachure}>{pastille}</span>
  ) : (
    pastille
  );
}
