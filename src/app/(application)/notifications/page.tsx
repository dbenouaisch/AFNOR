import Link from 'next/link';
import { exigerSession } from '@/lib/acces/garde';
import { getDb } from '@/lib/db';
import { listerNotifications } from '@/lib/notifications/service';
import styles from '../coquille.module.css';
import { lire, toutLire } from './actions';

export const metadata = { title: 'Notifications · Idéal Audition Qualité' };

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
      <ul>
        {liste.map((n) => (
          <li key={n.id}>
            <strong>{n.titre}</strong>
            {n.luLe ? '' : ' · nouveau'}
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
    </>
  );
}
