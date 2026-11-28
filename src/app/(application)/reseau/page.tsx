import { listerCentres } from '@/lib/acces/centres';
import { exigerDroit } from '@/lib/acces/garde';
import { getDb } from '@/lib/db';
import styles from '../coquille.module.css';

export const metadata = { title: 'Cockpit réseau · Idéal Audition Qualité' };

// Coquille du lot 1 : le contenu du cockpit réseau (écran 1) arrive au lot 2.
export default async function PageReseau() {
  const acteur = await exigerDroit('COCKPIT_RESEAU');
  const centres = await listerCentres(getDb(), acteur, 'COCKPIT_RESEAU');
  return (
    <>
      <header className={styles.entetePage}>
        <h1>Cockpit réseau</h1>
        <span className={styles.sousTitre}>
          {centres.length} centre{centres.length > 1 ? 's' : ''} dans votre périmètre
        </span>
      </header>
      <p className={styles.note}>Les indicateurs du réseau arrivent avec le lot suivant.</p>
    </>
  );
}
