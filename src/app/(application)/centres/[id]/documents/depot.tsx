'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import styles from '../../../coquille.module.css';

interface Option {
  id: string;
  libelle: string;
}

interface Envoi {
  nom: string;
  progression: number;
  erreur?: string;
  fini?: boolean;
}

const MAX = 25 * 1024 * 1024;

function envoyer(
  url: string,
  donnees: FormData,
  surProgression: (p: number) => void,
): Promise<{ ok: boolean; message?: string }> {
  return new Promise((resoudre) => {
    const x = new XMLHttpRequest();
    x.open('POST', url);
    x.upload.onprogress = (e) =>
      e.lengthComputable && surProgression(Math.round((e.loaded / e.total) * 100));
    x.onload = () => {
      if (x.status >= 200 && x.status < 300) return resoudre({ ok: true });
      let message = 'Échec de l’envoi.';
      try {
        message = (JSON.parse(x.responseText) as { erreur?: string }).erreur ?? message;
      } catch {}
      resoudre({ ok: false, message });
    };
    x.onerror = () => resoudre({ ok: false, message: 'Connexion perdue pendant l’envoi.' });
    x.send(donnees);
  });
}

/**
 * Dépôt par glisser-déposer ou bouton, un fichier par requête (progression par fichier). Les contrôles de
 * format, de taille et d'antivirus se font côté serveur : ceux d'ici ne servent qu'à répondre plus vite.
 */
export function DepotFichiers({
  centreId,
  engagements,
  documentId,
  peutChoisirPrive,
}: {
  centreId: string;
  engagements: Option[];
  documentId?: string;
  peutChoisirPrive?: boolean;
}) {
  const routeur = useRouter();
  const entree = useRef<HTMLInputElement>(null);
  const [envois, setEnvois] = useState<Envoi[]>([]);
  const [survol, setSurvol] = useState(false);
  const [engagementId, setEngagementId] = useState('');
  const [echeance, setEcheance] = useState('');
  const [prive, setPrive] = useState(false);

  async function deposer(fichiers: FileList | File[]) {
    const liste = Array.from(fichiers);
    setEnvois(liste.map((f) => ({ nom: f.name, progression: 0 })));
    for (const [i, f] of liste.entries()) {
      const maj = (patch: Partial<Envoi>) =>
        setEnvois((e) => e.map((x, j) => (j === i ? { ...x, ...patch } : x)));
      if (f.size > MAX) {
        maj({ erreur: 'Fichier trop volumineux (25 Mo maximum).' });
        continue;
      }
      const d = new FormData();
      d.set('fichier', f);
      if (documentId) d.set('documentId', documentId);
      else {
        if (engagementId) d.set('engagementId', engagementId);
        if (echeance) d.set('echeance', echeance);
        if (prive) d.set('visibilite', 'PRIVE_QUALITE');
      }
      const r = await envoyer(`/api/centres/${centreId}/documents`, d, (p) =>
        maj({ progression: p }),
      );
      maj(r.ok ? { progression: 100, fini: true } : { erreur: r.message });
    }
    routeur.refresh();
  }

  return (
    <div className={styles.depot}>
      {!documentId ? (
        <div className={styles.formulaire}>
          <label className={styles.champ}>
            Engagement concerné (facultatif)
            <select value={engagementId} onChange={(e) => setEngagementId(e.target.value)}>
              <option value="">Aucun</option>
              {engagements.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.libelle}
                </option>
              ))}
            </select>
          </label>
          <label className={styles.champ}>
            Échéance (facultatif)
            <input type="date" value={echeance} onChange={(e) => setEcheance(e.target.value)} />
          </label>
          {peutChoisirPrive ? (
            <label className={styles.champ}>
              Visibilité
              <select
                value={prive ? 'PRIVE' : 'CENTRE'}
                onChange={(e) => setPrive(e.target.value === 'PRIVE')}
              >
                <option value="CENTRE">Centre seulement</option>
                <option value="PRIVE">Privé qualité</option>
              </select>
            </label>
          ) : null}
        </div>
      ) : null}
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
          if (e.dataTransfer.files.length) void deposer(e.dataTransfer.files);
        }}
      >
        <span>
          {documentId
            ? 'Déposer une nouvelle version'
            : 'Glissez vos fichiers ici (PDF, PNG, JPG, DOCX, XLSX, CSV, 25 Mo max.)'}
        </span>
        <button
          type="button"
          className={styles.boutonSecondaire}
          onClick={() => entree.current?.click()}
        >
          Choisir {documentId ? 'un fichier' : 'des fichiers'}
        </button>
        <input
          ref={entree}
          type="file"
          hidden
          multiple={!documentId}
          accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx,.csv"
          onChange={(e) => {
            if (e.target.files?.length) void deposer(e.target.files);
            e.target.value = '';
          }}
        />
      </div>
      <ul className={styles.envois} aria-live="polite">
        {envois.map((e, i) => (
          <li key={i}>
            <span>{e.nom}</span>
            {e.erreur ? (
              <span role="alert" className={styles.erreur}>
                {e.erreur}
              </span>
            ) : (
              <progress value={e.progression} max={100} aria-label={`Envoi de ${e.nom}`} />
            )}
            {e.fini ? <span className={styles.succes}>Déposé</span> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
