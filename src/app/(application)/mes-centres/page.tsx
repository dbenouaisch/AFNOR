import Link from 'next/link';
import { exigerDroit } from '@/lib/acces/garde';
import { BarreScore, PastilleStatut, TexteTendance, formaterPct } from '@/components/scores';
import { getDb } from '@/lib/db';
import { cartesCentres } from '@/lib/scores/lecture';
import { dateFr } from '@/lib/scores/libelles';
import styles from '../coquille.module.css';

export const metadata = { title: 'Mes centres · Idéal Audition Qualité' };

export default async function PageMesCentres() {
  const acteur = await exigerDroit('VUE_CENTRE');
  const { cartes, jour } = await cartesCentres(getDb(), acteur, 'VUE_CENTRE');
  const mesures = cartes.filter((c) => c.scorePct !== null);
  const moyenne = mesures.length
    ? mesures.reduce((n, c) => n + c.scorePct!, 0) / mesures.length
    : null;
  return (
    <>
      <header className={styles.entetePage}>
        <h1>Mes centres</h1>
        <span className={styles.sousTitre}>
          Choisissez le centre à ouvrir
          {jour ? ` · données au ${dateFr(jour)}` : ''}
        </span>
      </header>
      {moyenne !== null ? (
        <p>
          Score moyen de vos centres : <strong>{formaterPct(moyenne)}</strong>
        </p>
      ) : null}
      <section aria-label="Centres" className={styles.cartes}>
        {cartes.map((c) => (
          <article key={c.id} className={styles.carte}>
            <h2>{c.nom}</h2>
            <span className={styles.sousTitre}>{c.ville}</span>
            {c.scorePct !== null ? (
              <>
                <p>
                  <strong>{formaterPct(c.scorePct)}</strong> <PastilleStatut statut={c.statut} />
                </p>
                <BarreScore
                  valeurPct={c.scorePct}
                  statut={c.statut}
                  libelle={`Score de ${c.nom}`}
                />
                <TexteTendance tendance={c.tendance} />
              </>
            ) : (
              <p>
                <PastilleStatut statut={null} />
                {c.enSuspens ? ' Données en attente : score suspendu.' : ''}
              </p>
            )}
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
