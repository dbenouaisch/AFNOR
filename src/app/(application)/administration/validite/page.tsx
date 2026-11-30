import { exigerDroit } from '@/lib/acces/garde';
import { getDb } from '@/lib/db';
import styles from '../../coquille.module.css';
import { FormulaireDuree } from './formulaire-duree';

export const metadata = { title: 'Durées de validité' };

export default async function PageValidite() {
  await exigerDroit('VALIDITE_REGLER');
  const criteres = await getDb().critere.findMany({
    where: { referentiel: { actif: true } },
    orderBy: { ordre: 'asc' },
    select: {
      id: true,
      libelle: true,
      engagements: {
        orderBy: { ordre: 'asc' },
        select: { id: true, libelle: true, dureeValiditeMois: true },
      },
    },
  });
  return (
    <>
      <header className={styles.entetePage}>
        <h1>Durées de validité</h1>
        <span className={styles.sousTitre}>
          Durée pendant laquelle une vérification reste valable, par engagement (1 à 60 mois, 12 par
          défaut). Elle s’applique aux prochaines vérifications ; chaque changement est journalisé.
        </span>
      </header>
      {criteres.map((c) => (
        <section key={c.id} aria-labelledby={`critere-${c.id}`}>
          <h2 id={`critere-${c.id}`}>{c.libelle}</h2>
          <ul>
            {c.engagements.map((e) => (
              <li key={e.id}>
                <p>{e.libelle}</p>
                <FormulaireDuree
                  engagementId={e.id}
                  libelle={e.libelle}
                  mois={e.dureeValiditeMois}
                />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
