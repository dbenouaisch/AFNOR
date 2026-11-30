import Link from 'next/link';
import { notFound } from 'next/navigation';
import { exigerDroit } from '@/lib/acces/garde';
import { getDb } from '@/lib/db';
import { peut } from '@/lib/droits';
import {
  centresSansProprietaire,
  ficheFranchise,
  listerFranchises,
} from '@/lib/franchises/service';
import { afficherTelephone } from '@/lib/franchises/telephone';
import { Pastille } from '@/ui/pastille';
import styles from '../../gestion/gestion.module.css';
import {
  ActionsCentre,
  BoutonEtat,
  FormulaireCentre,
  FormulaireContact,
  FormulaireEmail,
  FormulaireRattacher,
} from '../formulaires';
import local from '../franchises.module.css';
import { COMPTE } from '../libelles';

export const metadata = { title: 'Franchisé · Idéal Audition Qualité' };

const date = (d: Date) => d.toLocaleDateString('fr-FR', { timeZone: 'UTC' });
const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : '');

export default async function PageFranchise({ params }: { params: Promise<{ id: string }> }) {
  const acteur = await exigerDroit('FRANCHISE_LIRE');
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = getDb();
  const fiche = await ficheFranchise(db, acteur, id);
  if (!fiche) notFound();
  const gere = peut(acteur, 'FRANCHISE_GERER');
  const [libres, tous, centres] = await Promise.all([
    gere ? centresSansProprietaire(db) : [],
    gere ? listerFranchises(db, acteur) : [],
    db.centre.findMany({
      where: { id: { in: fiche.centres.map((c) => c.id) } },
      orderBy: { nom: 'asc' },
    }),
  ]);
  const autres = tous
    .filter((f) => f.id !== fiche.id && f.actif)
    .map((f) => ({ id: f.id, nom: `${f.prenom} ${f.nom}` }));

  return (
    <>
      <Link href="/franchises" className={local.retour}>
        ← Tous les franchisés
      </Link>
      <header className={styles.hero}>
        <div>
          <h1>
            {fiche.nom.toUpperCase()} {fiche.prenom}
          </h1>
          <p>
            {fiche.centres.length} centre(s) ·{' '}
            {fiche.telephone ? afficherTelephone(fiche.telephone) : 'téléphone à compléter'} ·{' '}
            {fiche.email}
          </p>
        </div>
        <Pastille variante={COMPTE[fiche.compte].variante}>{COMPTE[fiche.compte].texte}</Pastille>
      </header>

      <section className={styles.section} aria-labelledby="contact">
        <h2 id="contact">Contact</h2>
        <dl className={`${styles.carte} ${local.identite}`}>
          <div>
            <dt>Nom</dt>
            <dd>{fiche.nom || '—'}</dd>
          </div>
          <div>
            <dt>Prénom</dt>
            <dd>{fiche.prenom || '—'}</dd>
          </div>
          <div>
            <dt>E-mail de connexion</dt>
            <dd>
              <a href={`mailto:${fiche.email}`}>{fiche.email}</a>
            </dd>
          </div>
          <div>
            <dt>Téléphone</dt>
            <dd>{fiche.telephone ? afficherTelephone(fiche.telephone) : 'À compléter'}</dd>
          </div>
        </dl>
        {gere ? (
          <div className={local.deuxColonnes}>
            <div className={styles.carte}>
              <FormulaireContact
                id={fiche.id}
                nom={fiche.nom}
                prenom={fiche.prenom}
                telephone={fiche.telephone ? afficherTelephone(fiche.telephone) : ''}
                notes={fiche.notes ?? ''}
                entreeLe={iso(fiche.entreeLe)}
              />
            </div>
            <div className={styles.carte}>
              <FormulaireEmail id={fiche.id} email={fiche.email} />
            </div>
          </div>
        ) : (
          <div className={styles.carte}>
            <dl className={local.lecture}>
              <dt>Téléphone</dt>
              <dd>{fiche.telephone ? afficherTelephone(fiche.telephone) : '—'}</dd>
              <dt>E-mail</dt>
              <dd>{fiche.email}</dd>
              <dt>Entrée dans le réseau</dt>
              <dd>{fiche.entreeLe ? date(fiche.entreeLe) : '—'}</dd>
              <dt>Notes</dt>
              <dd>{fiche.notes ?? '—'}</dd>
            </dl>
          </div>
        )}
      </section>

      <section className={styles.section} aria-labelledby="centres">
        <h2 id="centres">Centres du franchisé</h2>
        <p className={styles.intro}>
          {gere
            ? 'Ajoutez un centre, modifiez ses coordonnées, retirez-le ou transférez-le à un autre franchisé. Ajouter ouvre l’accès du franchisé, retirer le ferme ; lors d’un transfert, l’équipe du centre garde ses accès.'
            : 'Le franchisé est le gérant de ses centres.'}
        </p>
        <div className={styles.carte}>
          {gere && fiche.actif ? (
            <div className={local.centreBloc}>
              <FormulaireRattacher id={fiche.id} centres={libres} />
            </div>
          ) : null}
          {centres.length === 0 ? <p className={styles.vide}>Aucun centre actuellement.</p> : null}
          {centres.map((c) => (
            <div key={c.id} className={local.centreBloc}>
              <div className={local.centreTete}>
                <strong>
                  {c.nom} <small>{c.ville}</small>
                </strong>
                {gere ? (
                  <ActionsCentre franchiseId={fiche.id} centreId={c.id} autres={autres} />
                ) : null}
              </div>
              {gere ? (
                <FormulaireCentre
                  franchiseId={fiche.id}
                  centre={{
                    id: c.id,
                    code: c.code ?? '',
                    adresse: c.adresse ?? '',
                    codePostal: c.codePostal ?? '',
                    telephone: c.telephone ? afficherTelephone(c.telephone) : '',
                  }}
                />
              ) : (
                <dl className={local.lecture}>
                  <dt>Code</dt>
                  <dd>{c.code ?? '—'}</dd>
                  <dt>Adresse</dt>
                  <dd>{[c.adresse, c.codePostal, c.ville].filter(Boolean).join(', ') || '—'}</dd>
                  <dt>Téléphone</dt>
                  <dd>{c.telephone ? afficherTelephone(c.telephone) : '—'}</dd>
                </dl>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className={styles.section} aria-labelledby="historique">
        <h2 id="historique">Historique des possessions</h2>
        <div className={`${styles.carte} ${styles.tableau}`}>
          {fiche.historique.length === 0 ? (
            <p className={styles.vide}>Aucune possession enregistrée.</p>
          ) : (
            <table>
              <caption className="sr-only">Historique des possessions</caption>
              <thead>
                <tr>
                  <th scope="col">Centre</th>
                  <th scope="col">Depuis le</th>
                  <th scope="col">Jusqu’au</th>
                </tr>
              </thead>
              <tbody>
                {fiche.historique.map((h, i) => (
                  <tr key={`${h.centreId}-${i}`}>
                    <td>{h.centre}</td>
                    <td>{date(h.debut)}</td>
                    <td>{h.fin ? date(h.fin) : <Pastille variante="ok">Actuel</Pastille>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {gere ? (
        <section className={styles.section} aria-labelledby="etat">
          <h2 id="etat">État du franchisé</h2>
          <div className={styles.carte}>
            <BoutonEtat id={fiche.id} actif={fiche.actif} />
          </div>
        </section>
      ) : null}
    </>
  );
}
