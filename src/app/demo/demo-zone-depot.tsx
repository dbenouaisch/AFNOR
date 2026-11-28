'use client';

import { useState } from 'react';
import { ZoneDepot } from '@/ui/zone-depot';

/** Démonstration : liste les noms des fichiers reçus (rien n'est envoyé nulle part). */
export function DemoZoneDepot() {
  const [noms, setNoms] = useState<string[]>([]);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <ZoneDepot
        extensions={['pdf', 'png', 'jpg', 'docx', 'xlsx', 'csv']}
        tailleMaxMo={25}
        onFichiers={(fichiers) =>
          setNoms((actuels) => [...fichiers.map((f) => f.name), ...actuels])
        }
      />
      <ul aria-label="Fichiers reçus par la démonstration" style={{ margin: 0 }}>
        {noms.map((nom, i) => (
          <li key={`${nom}-${i}`}>{nom}</li>
        ))}
      </ul>
    </div>
  );
}
