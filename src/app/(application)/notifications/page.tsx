import Link from 'next/link';
import { Pastille, type VariantePastille } from '@/ui/pastille';
import { exigerSession } from '@/lib/acces/garde';
import { getDb } from '@/lib/db';
import { listerNotifications } from '@/lib/notifications/service';
import styles from '../coquille.module.css';
import { lire, toutLire } from './actions';

export const metadata = { title: 'Notifications · Idéal Audition Qualité' };

const THEME: Record<string, { libelle: string; variante: VariantePastille }> = {
  INVITATION: { libelle: 'Équipe', variante: 'info' },
  ACCES: { libelle: 'Équipe', variante: 'info' },
  IMPORT: { libelle: 'Données', variante: 'attention' },
  TRAITEMENT: { libelle: 'Données', variante: 'danger' },
  AUDIT: { libelle: 'Audit', variante: 'info' },
  ACTION: { libelle: 'Tâche', variante: 'neutre' },
  ALERTE: { libelle: 'Alerte', variante: 'attention' },
};
const theme = (type: string) =>
  THEME[type.split('_')[0] ?? ''] ?? { libelle: 'Info', variante: 'neutre' as const };

export default async function PageNotifications() {
  const acteur = await exigerSession();
  const liste = await listerNotifications(getDb(), acteur.id);
  return (
    <>
      <header className={styles.entetePage}>
        <h1>Notifications</h1>
        <form action={toutLire}>
          <button type="submit" className={styles.boutonSecondaire}>
            Tout marquer comme lu
          </button>
        </form>
      </header>
      {liste.length === 0 ? <p>Aucune notification.</p> : null}
      {[
        { titre: 'Nouvelles', items: liste.filter((n) => !n.luLe) },
        { titre: 'Déjà lues', items: liste.filter((n) => n.luLe) },
      ].map((groupe) =>
        groupe.items.length === 0 ? null : (
          <section key={groupe.titre} aria-label={groupe.titre}>
            <h2>
              {groupe.titre} ({groupe.items.length})
            </h2>
            <ul>
              {groupe.items.map((n) => (
                <li key={n.id}>
                  <Pastille variante={theme(n.type).variante}>{theme(n.type).libelle}</Pastille>{' '}
                  <strong>{n.titre}</strong>
                  <br />
                  {n.message} <small>{n.createdAt.toLocaleString('fr-FR')}</small>
                  {n.lien ? (
                    <>
                      {' '}
                      <Link href={n.lien}>Ouvrir</Link>
                    </>
                  ) : null}
                  {n.luLe ? null : (
                    <form action={lire}>
                      <input type="hidden" name="id" value={n.id} />
                      <button type="submit" className={styles.boutonSecondaire}>
                        Marquer comme lu
                      </button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ),
      )}
    </>
  );
}
