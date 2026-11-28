import Link from 'next/link';
import { listerCentres } from '@/lib/acces/centres';
import { exigerDroit } from '@/lib/acces/garde';
import { estEnRetard, LIBELLE_STATUT_ACTION, LIBELLE_TYPE_ACTION } from '@/lib/actions/regles';
import { listerActions } from '@/lib/actions/service';
import { getDb } from '@/lib/db';
import { peut } from '@/lib/droits';
import { Pastille, type VariantePastille } from '@/ui/pastille';
import styles from '../coquille.module.css';
import { FormulaireCreation } from './formulaires';

export const metadata = { title: 'Actions · Idéal Audition Qualité' };

const VARIANTE: Record<string, VariantePastille> = {
  OUVERTE: 'info',
  EN_COURS: 'attention',
  CLOTUREE: 'ok',
  ANNULEE: 'neutre',
};

export default async function PageActions({
  searchParams,
}: {
  searchParams: Promise<{ toutes?: string }>;
}) {
  const { toutes } = await searchParams;
  const acteur = await exigerDroit('ACTION_LIRE');
  const db = getDb();
  const maintenant = new Date();
  const peutCreer = !!acteur.roleGlobal && peut(acteur, 'ACTION_ECRIRE');
  const [actions, centres] = await Promise.all([
    listerActions(db, acteur, toutes ? {} : { statuts: ['OUVERTE', 'EN_COURS'] }),
    peutCreer ? listerCentres(db, acteur, 'ACTION_ECRIRE') : [],
  ]);
  const affectations = peutCreer
    ? await db.affectation.findMany({
        where: { centreId: { in: centres.map((c) => c.id) }, utilisateur: { actif: true } },
        include: {
          utilisateur: { select: { prenom: true, nom: true } },
          centre: { select: { nom: true } },
        },
        orderBy: { centre: { nom: 'asc' } },
        take: 500,
      })
    : [];
  const date = (d: Date) => d.toLocaleDateString('fr-FR', { timeZone: 'UTC' });

  return (
    <>
      <header className={styles.entetePage}>
        <h1>Actions</h1>
        <span className={styles.sousTitre}>
          Tâches des centres : contrôles d’efficacité, comptes rendus, preuves à déposer.
        </span>
      </header>

      {peutCreer ? (
        <section aria-label="Créer une action">
          <h2>Créer une action</h2>
          <FormulaireCreation
            centres={centres.map((c) => ({ id: c.id, nom: c.nom }))}
            responsables={affectations.map((a) => ({
              id: a.utilisateurId,
              nom: `${a.centre.nom} · ${a.utilisateur.prenom} ${a.utilisateur.nom}`,
            }))}
          />
        </section>
      ) : null}

      <h2>{toutes ? 'Toutes les actions' : 'Actions à faire'}</h2>
      <p>
        <Link href={toutes ? '/actions' : '/actions?toutes=1'}>
          {toutes ? 'Voir seulement les actions à faire' : 'Voir aussi les actions terminées'}
        </Link>
      </p>
      {actions.length === 0 ? (
        <p className={styles.note}>Aucune action.</p>
      ) : (
        <table className={styles.tableau}>
          <caption className="sr-only">Liste des actions</caption>
          <thead>
            <tr>
              <th scope="col">Échéance</th>
              <th scope="col">Action</th>
              <th scope="col">Centre</th>
              <th scope="col">Type</th>
              <th scope="col">Statut</th>
            </tr>
          </thead>
          <tbody>
            {actions.map((a) => (
              <tr key={a.id}>
                <td>{date(a.echeance)}</td>
                <td>
                  <Link href={`/actions/${a.id}`}>{a.titre}</Link>
                  {a._count.dossiers > 0 ? <small> · {a._count.dossiers} dossier(s)</small> : null}
                </td>
                <td>{a.centre.nom}</td>
                <td>{LIBELLE_TYPE_ACTION[a.type]}</td>
                <td>
                  <Pastille variante={VARIANTE[a.statut] ?? 'neutre'}>
                    {LIBELLE_STATUT_ACTION[a.statut]}
                  </Pastille>{' '}
                  {estEnRetard(a, maintenant) ? (
                    <Pastille variante="danger">En retard</Pastille>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
