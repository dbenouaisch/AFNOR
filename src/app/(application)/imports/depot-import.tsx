'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import styles from '../coquille.module.css';

interface Resultat {
  statut: string;
  message: string;
  nbLignes: number;
  nbMesures: number;
  erreurs: { ligne: number; motif: string }[];
  apercu: string[];
  dejaImporte: boolean;
}

const LIBELLES: Record<string, string> = {
  CONTROLE: 'Terminé',
  A_SURVEILLER: 'À surveiller',
  REJETE: 'Rejeté',
};
const MAX = 25 * 1024 * 1024;

/** Dépôt d'un export : choix du logiciel, du centre et de la période, puis glisser-déposer ou bouton. */
export function DepotImport({
  centres,
  periodeParDefaut,
}: {
  centres: { id: string; nom: string }[];
  periodeParDefaut: string;
}) {
  const routeur = useRouter();
  const entree = useRef<HTMLInputElement>(null);
  const [source, setSource] = useState('COSIUM');
  const [centreId, setCentreId] = useState(centres[0]?.id ?? '');
  const [periode, setPeriode] = useState(periodeParDefaut);
  const [survol, setSurvol] = useState(false);
  const [envoi, setEnvoi] = useState<{ nom: string; progression: number } | null>(null);
  const [erreur, setErreur] = useState('');
  const [resultat, setResultat] = useState<Resultat | null>(null);

  function deposer(f: File) {
    setErreur('');
    setResultat(null);
    if (f.size > MAX) return setErreur('Fichier trop volumineux (25 Mo maximum).');
    const d = new FormData();
    d.set('fichier', f);
    d.set('source', source);
    d.set('centreId', centreId);
    d.set('periode', periode);
    setEnvoi({ nom: f.name, progression: 0 });
    const x = new XMLHttpRequest();
    x.open('POST', '/api/imports');
    x.upload.onprogress = (e) =>
      e.lengthComputable &&
      setEnvoi({ nom: f.name, progression: Math.round((e.loaded / e.total) * 100) });
    x.onload = () => {
      setEnvoi(null);
      let corps: Resultat & { erreur?: string } = {} as Resultat;
      try {
        corps = JSON.parse(x.responseText);
      } catch {}
      if (x.status >= 200 && x.status < 300) {
        setResultat(corps);
        routeur.refresh();
      } else setErreur(corps.erreur ?? 'Échec du dépôt.');
    };
    x.onerror = () => {
      setEnvoi(null);
      setErreur('Connexion perdue pendant l’envoi.');
    };
    x.send(d);
  }

  return (
    <div className={styles.depot}>
      <div className={styles.formulaire}>
        <label className={styles.champ}>
          Logiciel
          <select value={source} onChange={(e) => setSource(e.target.value)}>
            <option value="COSIUM">Cosium</option>
            <option value="WIZZVILLE">Wizzville</option>
          </select>
        </label>
        <label className={styles.champ}>
          Centre
          <select value={centreId} onChange={(e) => setCentreId(e.target.value)}>
            {centres.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nom}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.champ}>
          Dernier jour couvert par l’export
          <input
            type="date"
            value={periode}
            max={periodeParDefaut}
            onChange={(e) => setPeriode(e.target.value)}
          />
        </label>
      </div>
      <div
        className={`${styles.zoneDepot} ${survol ? styles.zoneDepotActive : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setSurvol(true);
        }}
        onDragLeave={() => setSurvol(false)}
        onDrop={(e) => {
          e.preventDefault();
          setSurvol(false);
          const f = e.dataTransfer.files[0];
          if (f) deposer(f);
        }}
      >
        <span>
          Glissez l’export ici (CSV, UTF-8, 25 Mo max.). Aucun nom de patient dans le fichier.
        </span>
        <button
          type="button"
          className={styles.boutonSecondaire}
          disabled={!centreId || !periode}
          onClick={() => entree.current?.click()}
        >
          Choisir un fichier
        </button>
        <input
          ref={entree}
          type="file"
          hidden
          accept=".csv"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) deposer(f);
            e.target.value = '';
          }}
        />
      </div>
      <div aria-live="polite">
        {envoi ? (
          <p>
            {envoi.nom} <progress value={envoi.progression} max={100} aria-label="Envoi en cours" />
          </p>
        ) : null}
        {erreur ? (
          <p role="alert" className={styles.erreur}>
            {erreur}
          </p>
        ) : null}
        {resultat ? (
          <div>
            <p className={resultat.statut === 'REJETE' ? styles.erreur : styles.succes}>
              {LIBELLES[resultat.statut] ?? resultat.statut}
              {resultat.dejaImporte ? ' (fichier déjà importé : rien n’a changé)' : ''} —{' '}
              {resultat.message}
            </p>
            {resultat.erreurs.length > 0 ? (
              <ul>
                {resultat.erreurs.map((e) => (
                  <li key={e.ligne}>
                    Ligne {e.ligne} : {e.motif}
                  </li>
                ))}
              </ul>
            ) : null}
            {resultat.apercu.length > 0 ? (
              <>
                <small>Aperçu des premières lignes (dossiers pseudonymisés) :</small>
                <pre style={{ overflow: 'auto', fontSize: 12 }}>{resultat.apercu.join('\n')}</pre>
              </>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
