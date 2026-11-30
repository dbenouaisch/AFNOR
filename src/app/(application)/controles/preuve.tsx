import type { PreuveVerification } from '@/lib/verifications/service';
import { Pastille } from '@/ui/pastille';
import styles from './controles.module.css';

/**
 * Preuve d'une vérification : « sans preuve », « preuve retirée » (document supprimé ou version absente),
 * « preuve jointe » sans titre ni lien si l'acteur ne peut pas ouvrir le document, sinon un lien vers la version vérifiée.
 */
export function Preuve({
  sansPreuve,
  preuve,
  avecVersion = false,
}: {
  sansPreuve: boolean;
  preuve: PreuveVerification | null;
  /** Ajoute « (vN) » au titre. */
  avecVersion?: boolean;
}) {
  if (sansPreuve) return <Pastille variante="doux">sans preuve</Pastille>;
  if (!preuve || preuve.retiree) return <span className={styles.vide}>preuve retirée</span>;
  if (!preuve.lisible) return <span className={styles.vide}>preuve jointe</span>;
  return (
    <a
      href={`/api/documents/${preuve.documentId}/view?v=${preuve.version}`}
      target="_blank"
      rel="noopener noreferrer"
    >
      {preuve.titre}
      {avecVersion ? ` (v${preuve.version})` : ''}
    </a>
  );
}
