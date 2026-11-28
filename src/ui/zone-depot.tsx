'use client';

import { useId, useState, type DragEvent } from 'react';
import styles from './zone-depot.module.css';
import { validerFichiers } from './zone-depot-validation';

/**
 * Zone de dépôt : glisser-déposer ET bouton « Choisir des fichiers » (même traitement).
 * Ne fait que valider et remettre les fichiers à `onFichiers` ; l'envoi au serveur est l'affaire de l'appelant.
 */
export function ZoneDepot({
  extensions,
  tailleMaxMo,
  onFichiers,
  titre = 'Glissez vos fichiers ici',
  aide,
}: {
  extensions: string[];
  tailleMaxMo: number;
  onFichiers: (fichiers: File[]) => void;
  titre?: string;
  aide?: string;
}) {
  const idChamp = useId();
  const [survol, setSurvol] = useState(false);
  const [message, setMessage] = useState<{ texte: string; erreur: boolean } | null>(null);

  function traiter(liste: FileList | null) {
    const { acceptes, refuses } = validerFichiers(Array.from(liste ?? []), {
      extensions,
      tailleMaxOctets: tailleMaxMo * 1024 * 1024,
    });
    if (acceptes.length > 0) onFichiers(acceptes);
    const parties: string[] = [];
    if (acceptes.length > 0) {
      parties.push(
        acceptes.length > 1 ? `${acceptes.length} fichiers déposés.` : '1 fichier déposé.',
      );
    }
    if (refuses.length > 0) {
      parties.push(`Refusé : ${refuses.map((r) => `${r.nom} (${r.motif})`).join(' ; ')}`);
    }
    setMessage(
      parties.length > 0 ? { texte: parties.join(' '), erreur: refuses.length > 0 } : null,
    );
  }

  function surDepot(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setSurvol(false);
    traiter(e.dataTransfer.files);
  }

  return (
    <div>
      <div
        className={`${styles.zone} ${survol ? styles.survol : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setSurvol(true);
        }}
        onDragLeave={() => setSurvol(false)}
        onDrop={surDepot}
      >
        <div className={styles.texte}>
          <span className={styles.titre}>{survol ? 'Relâchez pour déposer' : titre}</span>
          <span className={styles.aide}>
            {aide ??
              `${extensions.join(', ').toUpperCase()} · ${tailleMaxMo} Mo maximum par fichier.`}
          </span>
        </div>
        <input
          id={idChamp}
          className={styles.champ}
          type="file"
          multiple
          accept={extensions.map((e) => `.${e}`).join(',')}
          onChange={(e) => {
            traiter(e.target.files);
            e.target.value = '';
          }}
        />
        <label htmlFor={idChamp} className={styles.bouton}>
          Choisir des fichiers
        </label>
      </div>
      <div aria-live="polite" className={message?.erreur ? styles.erreur : styles.succes}>
        {message?.texte}
      </div>
    </div>
  );
}
