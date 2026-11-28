import Link from 'next/link';
import { exigerCentre } from '@/lib/acces/garde';
import styles from '../../coquille.module.css';

// Coquille du lot 1 : la vue centre (écran 4) arrive au lot 2. Un centre interdit ou inconnu donne un 404.
export default async function PageCentre({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { centre } = await exigerCentre('VUE_CENTRE', id);
  return (
    <>
      <header className={styles.entetePage}>
        <h1>{centre.nom}</h1>
        <span className={styles.sousTitre}>{centre.ville}</span>
      </header>
      <p>
        <Link href={`/centres/${centre.id}/documents`}>Preuves et documents</Link>
      </p>
      <p className={styles.note}>Le suivi de ce centre arrive avec un lot suivant.</p>
    </>
  );
}
