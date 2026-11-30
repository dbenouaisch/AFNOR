import Link from 'next/link';
import { exigerDroit } from '@/lib/acces/garde';
import { gerantsDuCentre, lireTri, listerCentresFiltres } from '@/lib/acces/liste-centres';
import { getDb } from '@/lib/db';
import {
  ChampsFiltresColonnes,
  ChampsTriCaches,
  EnteteTri,
  lireFiltresColonnes,
  type ParamsUrl,
  premier,
} from '../centres/tri-filtres';
import { seuilsDepuisParametres } from '@/lib/referentiel/bareme';
import { lireEtatDropbox } from '@/lib/reglages/dropbox';
import { lireEtatMessagerie } from '@/lib/reglages/messagerie';
import { applicationDropbox } from '@/lib/stockage';
import styles from '../coquille.module.css';
import { basculerCentre, lancerEvaluation } from './actions';
import { Carte, Cartes } from '@/ui/carte';
import carte from './carte.module.css';
import { CarteDropbox, dossierEffectif, messageRetourDropbox } from './cartes/dropbox';
import { CarteMessagerie } from './cartes/messagerie';
import {
  FormulaireCentre,
  FormulaireRegion,
  FormulaireSeuils,
  FormulaireSociete,
} from './formulaires';
import { BoutonEnvoi } from '@/ui/bouton-envoi';
import { Pastille } from '@/ui/pastille';

export const metadata = { title: 'Administration' };

export default async function PageAdministration({
  searchParams,
}: {
  searchParams: Promise<ParamsUrl>;
}) {
  const acteur = await exigerDroit('ADMINISTRATION_ECRIRE');
  const p = await searchParams;
  const filtres = { ...lireFiltresColonnes(p), inclureInactifs: true };
  const tri = lireTri(premier(p.tri), premier(p.sens));
  const db = getDb();
  const [societes, regions, departements, centres, parametres, messagerie, dropbox] =
    await Promise.all([
      db.societe.findMany({ orderBy: { nom: 'asc' } }),
      db.region.findMany({ orderBy: { nom: 'asc' } }),
      db.departement.findMany({ orderBy: { code: 'asc' } }),
      listerCentresFiltres(db, acteur, 'ADMINISTRATION_ECRIRE', filtres, tri),
      db.parametre.findMany(),
      lireEtatMessagerie(db),
      lireEtatDropbox(db),
    ]);
  const seuils = seuilsDepuisParametres(parametres);
  const retourDropbox = messageRetourDropbox(premier(p.dropbox), premier(p.motif));
  return (
    <>
      <header className={styles.entetePage}>
        <h1>Administration</h1>
        <span className={styles.sousTitre}>
          Réseau, référentiel, messagerie et stockage. Chaque changement est journalisé.
        </span>
      </header>
      <Cartes>
        <Carte
          id="reseau"
          titre="Réseau"
          description="Sociétés, régions et centres du réseau ; un centre désactivé sort des tableaux de bord."
          large
        >
          <h3>Sociétés et régions</h3>
          <FormulaireSociete />
          <FormulaireRegion />
          <h3>Centres</h3>
          <FormulaireCentre
            societes={societes}
            regions={regions}
            departements={departements.map((d) => ({ id: d.code, nom: `${d.code} – ${d.nom}` }))}
          />
          <form
            method="get"
            className={styles.filtres}
            role="search"
            aria-label="Filtrer les centres"
          >
            <ChampsFiltresColonnes valeurs={filtres} />
            <ChampsTriCaches tri={tri} />
            <button type="submit" className={styles.bouton}>
              Filtrer
            </button>
            <Link href="/administration">Réinitialiser</Link>
          </form>
          <p className={styles.sousTitre}>
            {centres.length} centre{centres.length > 1 ? 's' : ''}
          </p>
          <div className={carte.defilement}>
            <table className={styles.tableau}>
              <thead>
                <tr>
                  <EnteteTri
                    colonne="nom"
                    libelle="Centre"
                    tri={tri}
                    params={p}
                    chemin="/administration"
                  />
                  <EnteteTri
                    colonne="departement"
                    libelle="Département"
                    tri={tri}
                    params={p}
                    chemin="/administration"
                  />
                  <EnteteTri
                    colonne="ville"
                    libelle="Ville"
                    tri={tri}
                    params={p}
                    chemin="/administration"
                  />
                  <EnteteTri
                    colonne="gerant"
                    libelle="Gérant"
                    tri={tri}
                    params={p}
                    chemin="/administration"
                  />
                  <th>Société</th>
                  <th>État</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {centres.map((c) => (
                  <tr key={c.id}>
                    <td>{c.nom}</td>
                    <td>{c.departement}</td>
                    <td>{c.ville}</td>
                    <td>{gerantsDuCentre(c) || '—'}</td>
                    <td>{c.societe.nom}</td>
                    <td>
                      <Pastille variante={c.actif ? 'ok' : 'neutre'}>
                        {c.actif ? 'Actif' : 'Désactivé'}
                      </Pastille>
                    </td>
                    <td>
                      <form action={basculerCentre}>
                        <input type="hidden" name="centreId" value={c.id} />
                        <input type="hidden" name="actif" value={String(!c.actif)} />
                        <BoutonEnvoi className={styles.boutonSecondaire}>
                          {c.actif ? 'Désactiver' : 'Réactiver'}
                        </BoutonEnvoi>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Carte>
        <Carte
          id="referentiel"
          titre="Référentiel et évaluation"
          description="Seuils des statuts de conformité et évaluation des règles du référentiel."
        >
          <h3>Seuils des statuts</h3>
          <FormulaireSeuils {...seuils} />
          <h3>Évaluation des règles</h3>
          <form action={lancerEvaluation} className={carte.ligne}>
            <BoutonEnvoi className={styles.boutonSecondaire}>
              Lancer l’évaluation maintenant
            </BoutonEnvoi>
            <span className={carte.aide}>
              Rejouable sans risque ; l’évaluation tourne aussi chaque nuit.
            </span>
          </form>
        </Carte>
        <CarteMessagerie etat={messagerie} />
        <CarteDropbox
          etat={dropbox}
          oauthDisponible={applicationDropbox() !== null}
          retour={retourDropbox}
          dossier={dossierEffectif(dropbox)}
        />
        <Carte
          id="acces"
          titre="Identité et accès"
          description="Comptes du siège, équipes des centres et règles de connexion."
        >
          <ul className={carte.liens}>
            <li>
              <Link href="/gestion#comptes-siege">Comptes du siège</Link>
            </li>
            <li>
              <Link href="/equipe">Équipes et accès des centres</Link>
            </li>
          </ul>
          <p className={carte.aide}>
            Le double facteur est obligatoire pour l’administrateur et le siège qualité : un compte
            qui ne l’a pas activé n’accède qu’à la page Sécurité du compte.
          </p>
        </Carte>
        <Carte
          id="conformite"
          titre="Conformité et journal"
          description="Chaque changement fait dans l’administration est tracé dans le journal d’activité."
        >
          <p>
            <Link href="/administration/journal">Consulter le journal d’activité</Link>
          </p>
        </Carte>
      </Cartes>
    </>
  );
}
