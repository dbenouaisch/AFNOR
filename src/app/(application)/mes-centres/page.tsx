import Link from 'next/link';
import { listerCentres } from '@/lib/acces/centres';
import { exigerDroit } from '@/lib/acces/garde';
import { getDb } from '@/lib/db';
import styles from '../coquille.module.css';

export const metadata = { title: 'Mes centres · Idéal Audition Qualité' };

export default async function PageMesCentres() {
  const acteur = await exigerDroit('VUE_CENTRE');
  const centres = await listerCentres(getDb(), acteur, 'VUE_CENTRE');
  return (
    <>
      <header className={styles.entetePage}>
        <h1>Mes centres</h1>
        <span className={styles.sousTitre}>Choisissez le centre à ouvrir</span>
      </header>
      <section aria-label="Centres" className={styles.cartes}>
        {centres.map((c) => (
          <article key={c.id} className={styles.carte}>
            <h2>{c.nom}</h2>
            <span className={styles.sousTitre}>{c.ville}</span>
            <Link href={`/centres/${c.id}`} className={styles.ouvrir}>
              Ouvrir ce centre
            </Link>
          </article>
        ))}
      </section>
      <p className={styles.note}>
        Chaque centre garde ses propres preuves, tâches et accès. Seuls les centres rattachés à
        votre société apparaissent ici.
      </p>
    </>
  );
}
