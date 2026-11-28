import Link from 'next/link';
import { exigerDroit } from '@/lib/acces/garde';
import { lireJournal } from '@/lib/administration/journal';
import { getDb } from '@/lib/db';
import styles from '../../coquille.module.css';

export const metadata = { title: 'Journal d’activité · Idéal Audition Qualité' };

type Params = { action?: string; utilisateur?: string; du?: string; au?: string; page?: string };

export default async function PageJournal({ searchParams }: { searchParams: Promise<Params> }) {
  const acteur = await exigerDroit('ADMINISTRATION_ECRIRE');
  const p = await searchParams;
  const r = await lireJournal(getDb(), acteur, { ...p, page: Number(p.page) || 1 });
  const lien = (page: number) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...p, page: String(page) })) if (v) q.set(k, v);
    return `/administration/journal?${q}`;
  };
  return (
    <>
      <header className={styles.entetePage}>
        <h1>Journal d’activité</h1>
        <span className={styles.sousTitre}>
          Lecture seule. {r.total.toLocaleString('fr-FR')} entrée(s). Aucun nom de patient n’y
          figure.
        </span>
      </header>
      <form method="get" className={styles.formulaire}>
        <label className={styles.champ}>
          Action
          <input name="action" defaultValue={p.action ?? ''} placeholder="ex. CONNEXION" />
        </label>
        <label className={styles.champ}>
          Personne
          <input
            name="utilisateur"
            defaultValue={p.utilisateur ?? ''}
            placeholder="nom ou e-mail"
          />
        </label>
        <label className={styles.champ}>
          Du
          <input type="date" name="du" defaultValue={p.du ?? ''} />
        </label>
        <label className={styles.champ}>
          Au
          <input type="date" name="au" defaultValue={p.au ?? ''} />
        </label>
        <button type="submit" className={styles.bouton}>
          Filtrer
        </button>
      </form>
      <div style={{ overflowX: 'auto' }}>
        <table className={styles.tableau}>
          <thead>
            <tr>
              <th>Date</th>
              <th>Personne</th>
              <th>Action</th>
              <th>Élément</th>
              <th>Détail</th>
              <th>IP</th>
            </tr>
          </thead>
          <tbody>
            {r.lignes.length === 0 ? (
              <tr>
                <td colSpan={6}>Aucune entrée.</td>
              </tr>
            ) : (
              r.lignes.map((l) => (
                <tr key={l.id}>
                  <td>{l.le.toLocaleString('fr-FR', { timeZone: 'Europe/Paris' })}</td>
                  <td>
                    {l.utilisateur ? `${l.utilisateur.prenom} ${l.utilisateur.nom}` : 'Système'}
                  </td>
                  <td>
                    <code>{l.action}</code>
                  </td>
                  <td>{l.entite}</td>
                  <td style={{ maxWidth: 280, overflowWrap: 'anywhere' }}>
                    {l.apres ? JSON.stringify(l.apres).slice(0, 160) : ''}
                  </td>
                  <td>{l.adresseIp ?? ''}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <p>
        Page {r.page} sur {r.pages}{' '}
        {r.page > 1 ? <Link href={lien(r.page - 1)}>Précédente</Link> : null}{' '}
        {r.page < r.pages ? <Link href={lien(r.page + 1)}>Suivante</Link> : null}
      </p>
    </>
  );
}
