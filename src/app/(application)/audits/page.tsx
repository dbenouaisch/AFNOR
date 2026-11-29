import Link from 'next/link';
import { listerCentres } from '@/lib/acces/centres';
import { exigerDroit } from '@/lib/acces/garde';
import { LIBELLE_STATUT_AUDIT } from '@/lib/audits/regles';
import { listerAudits } from '@/lib/audits/service';
import { getDb } from '@/lib/db';
import { peut } from '@/lib/droits';
import { Pastille, type VariantePastille } from '@/ui/pastille';
import styles from '../coquille.module.css';
import { ChangerControleur } from './changer-controleur';
import { FormulairePlanification } from './formulaire-planification';

export const metadata = { title: 'Audits · Idéal Audition Qualité' };

const VARIANTE: Record<string, VariantePastille> = {
  PLANIFIE: 'info',
  EN_COURS: 'attention',
  CLOTURE: 'ok',
  ANNULE: 'neutre',
};

export default async function PageAudits() {
  const acteur = await exigerDroit('AUDIT_LIRE');
  const db = getDb();
  const peutPlanifier = peut(acteur, 'AUDIT_PLANIFIER');
  const [audits, centres, controleurs] = await Promise.all([
    listerAudits(db, acteur),
    peutPlanifier ? listerCentres(db, acteur, 'AUDIT_PLANIFIER') : [],
    peutPlanifier
      ? db.utilisateur.findMany({
          where: { roleGlobal: 'CONTROLEUR', actif: true },
          orderBy: { nom: 'asc' },
          select: { id: true, prenom: true, nom: true },
        })
      : [],
  ]);
  const date = (d: Date) => d.toLocaleDateString('fr-FR', { timeZone: 'UTC' });

  return (
    <>
      <header className={styles.entetePage}>
        <h1>Audits</h1>
        <span className={styles.sousTitre}>
          Planning des audits. Pendant un audit en cours, le contrôleur assigné peut lire les
          fichiers du centre ; l’accès se ferme à la clôture.
        </span>
      </header>

      {peutPlanifier ? (
        <section aria-label="Planifier un audit">
          <h2>Planifier un audit</h2>
          <FormulairePlanification
            centres={centres.map((c) => ({ id: c.id, nom: c.nom }))}
            controleurs={controleurs.map((c) => ({ id: c.id, nom: `${c.prenom} ${c.nom}` }))}
          />
        </section>
      ) : null}

      <h2>Planning</h2>
      {audits.length === 0 ? (
        <p className={styles.note}>Aucun audit pour le moment.</p>
      ) : (
        <table className={styles.tableau}>
          <caption className="sr-only">Liste des audits</caption>
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Centre</th>
              <th scope="col">Type</th>
              <th scope="col">Contrôleur</th>
              <th scope="col">Statut</th>
            </tr>
          </thead>
          <tbody>
            {audits.map((a) => (
              <tr key={a.id}>
                <td>
                  <Link href={`/audits/${a.id}`}>{date(a.dateAudit)}</Link>
                </td>
                <td>{a.centre.nom}</td>
                <td>{a.type === 'CIBLE' ? 'Ciblé' : 'Programmé'}</td>
                <td>
                  {peutPlanifier && a.statut === 'PLANIFIE' ? (
                    <ChangerControleur
                      auditId={a.id}
                      controleurId={a.controleurId}
                      controleurs={controleurs.map((c) => ({
                        id: c.id,
                        nom: `${c.prenom} ${c.nom}`,
                      }))}
                    />
                  ) : (
                    <>
                      {a.controleur.prenom} {a.controleur.nom}
                    </>
                  )}
                </td>
                <td>
                  <Pastille variante={VARIANTE[a.statut] ?? 'neutre'}>
                    {LIBELLE_STATUT_AUDIT[a.statut]}
                  </Pastille>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
