import type { EtatDropbox } from '@/lib/reglages/dropbox';
import { espaceStockage } from '@/lib/stockage';
import { RACINE_STOCKAGE } from '@/lib/stockage/cles';
import styles from '../../coquille.module.css';
import { Carte } from '@/ui/carte';
import { Pastille, type VariantePastille } from '@/ui/pastille';
import carte from '../carte.module.css';
import { ActionsDropbox, FormulaireDropbox } from '../formulaires';

const STATUT: Record<EtatDropbox['statut'], string> = {
  connecte: 'Connecté',
  non_connecte: 'Non connecté',
  inactif: 'Inactif',
  en_erreur: 'En erreur',
  a_redefinir: 'À redéfinir',
};

const VARIANTE: Record<EtatDropbox['statut'], VariantePastille> = {
  connecte: 'ok',
  non_connecte: 'neutre',
  inactif: 'attention',
  en_erreur: 'danger',
  a_redefinir: 'attention',
};

const SOURCE: Record<EtatDropbox['source'], string> = {
  base: 'connexion enregistrée depuis l’administration',
  serveur: 'jeton de la configuration du serveur (instance.env)',
  aucune: 'aucun jeton',
};

// Retour du flux OAuth (/administration?dropbox=ok ou ?dropbox=erreur&motif=…), voir urlResultat.
const MOTIFS: Record<string, string> = {
  state:
    'La demande de connexion a expiré ou n’a pas été reconnue (10 minutes au plus). Relancez « Connecter Dropbox ».',
  refus: 'La connexion a été refusée sur Dropbox : rien n’a été modifié.',
  echange:
    'Dropbox n’a pas confirmé l’autorisation. Réessayez dans quelques instants ; rien n’a été modifié.',
  compte_verrouille:
    'Des documents sont déjà enregistrés dans un autre compte Dropbox : seul ce compte peut être reconnecté.',
  enregistrement:
    'L’autorisation a été accordée mais la connexion n’a pas pu être enregistrée. Réessayez.',
  configuration:
    'L’application Dropbox n’est pas configurée sur le serveur (DROPBOX_APP_KEY et DROPBOX_APP_SECRET dans instance.env).',
};

/** Dossier effectif des dépôts, pour l'affichage. `null` si l'identité de l'instance est illisible. */
export function dossierEffectif(
  etat: EtatDropbox,
  env: Record<string, string | undefined> = process.env,
): string | null {
  try {
    const sous = etat.reglages?.sousDossier;
    return `${RACINE_STOCKAGE}/${espaceStockage(env)}${sous ? `/${sous}` : ''}/`;
  } catch {
    return null;
  }
}

export type RetourDropbox = { ok: boolean; texte: string } | null;

export function messageRetourDropbox(
  dropbox: string | undefined,
  motif: string | undefined,
): RetourDropbox {
  if (dropbox === 'ok') return { ok: true, texte: 'Dropbox est connecté.' };
  if (dropbox !== 'erreur') return null;
  return {
    ok: false,
    texte:
      (motif && Object.hasOwn(MOTIFS, motif) && MOTIFS[motif]) ||
      'La connexion à Dropbox a échoué. Réessayez.',
  };
}

const dateHeure = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', {
    timeZone: 'Europe/Paris',
    dateStyle: 'short',
    timeStyle: 'short',
  });

/** Carte « Intégrations et stockage » (composant serveur) : aucun jeton n'est transmis au navigateur. */
export function CarteDropbox({
  etat,
  oauthDisponible,
  retour,
  dossier = null,
}: {
  etat: EtatDropbox;
  oauthDisponible: boolean;
  retour: RetourDropbox;
  /** Dossier effectif des dépôts (`/cockpit-nf518/<client>/<environnement>/<sous-dossier>/`), ou `null`. */
  dossier?: string | null;
}) {
  const r = etat.reglages;
  const ligneExiste = r !== null || etat.statut === 'a_redefinir';
  return (
    <Carte
      id="stockage"
      titre="Intégrations et stockage"
      description="Dropbox conserve les preuves déposées dans le Cockpit (documents et imports)."
      statut={<Pastille variante={VARIANTE[etat.statut]}>{STATUT[etat.statut]}</Pastille>}
    >
      {retour ? (
        <p
          role={retour.ok ? 'status' : 'alert'}
          className={retour.ok ? styles.succes : styles.erreur}
        >
          {retour.texte}
        </p>
      ) : null}
      <dl className={carte.etat}>
        <div>
          <dt className={styles.sousTitre}>Statut</dt>
          <dd>
            {STATUT[etat.statut]} ({SOURCE[etat.source]})
          </dd>
        </div>
        <div>
          <dt className={styles.sousTitre}>Compte</dt>
          <dd>{r?.compteEmail || 'inconnu (lancez « Tester la connexion »)'}</dd>
        </div>
        <div>
          <dt className={styles.sousTitre}>Dernier test</dt>
          <dd>
            {r?.dernierTest
              ? `${dateHeure(r.dernierTest.le)} — ${r.dernierTest.ok ? 'réussi' : 'échec'} : ${r.dernierTest.message}`
              : 'jamais'}
          </dd>
        </div>
        {dossier && etat.source !== 'aucune' && etat.statut !== 'a_redefinir' ? (
          <div>
            <dt className={styles.sousTitre}>Dossier</dt>
            <dd>
              <code>{dossier}</code> (dans Dropbox : Applications/&lt;nom de l’application&gt;
              {dossier})
            </dd>
          </div>
        ) : null}
      </dl>
      {etat.statut === 'a_redefinir' ? (
        <p className={styles.erreur}>
          Réglages Dropbox illisibles : reconnectez Dropbox ou revenez à la configuration du
          serveur.
        </p>
      ) : null}
      <form method="post" action="/administration/dropbox/connecter" className={carte.ligne}>
        <button type="submit" className={styles.bouton} disabled={!oauthDisponible}>
          Connecter Dropbox
        </button>
        <span className={carte.aide}>
          {oauthDisponible
            ? 'Ouvre Dropbox pour autoriser le Cockpit ; vous revenez ensuite ici.'
            : 'Indisponible : DROPBOX_APP_KEY et DROPBOX_APP_SECRET manquent dans instance.env.'}
        </span>
      </form>
      <FormulaireDropbox
        sousDossier={r?.sousDossier ?? ''}
        actif={r?.actif ?? true}
        verrouille={etat.verrouille}
      />
      <ActionsDropbox peutDeconnecter={etat.source === 'base'} peutRevenir={ligneExiste} />
    </Carte>
  );
}
