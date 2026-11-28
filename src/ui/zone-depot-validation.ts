export type FichierDepose = { name: string; size: number };

export type Refus = { nom: string; motif: string };

export type ResultatValidation<T extends FichierDepose> = {
  acceptes: T[];
  refuses: Refus[];
};

export function extensionDe(nom: string): string {
  const point = nom.lastIndexOf('.');
  return point < 0 ? '' : nom.slice(point + 1).toLowerCase();
}

/**
 * Contrôle côté navigateur, pour le confort de l'utilisateur uniquement.
 * Le serveur revalide toujours le type (sur le contenu), la taille et les droits (SPEC.md 6.4).
 */
export function validerFichiers<T extends FichierDepose>(
  fichiers: T[],
  regles: { extensions: string[]; tailleMaxOctets: number },
): ResultatValidation<T> {
  const autorisees = regles.extensions.map((e) => e.toLowerCase());
  const acceptes: T[] = [];
  const refuses: Refus[] = [];
  for (const fichier of fichiers) {
    if (!autorisees.includes(extensionDe(fichier.name))) {
      refuses.push({ nom: fichier.name, motif: 'format non accepté' });
    } else if (fichier.size > regles.tailleMaxOctets) {
      const mo = Math.round(regles.tailleMaxOctets / (1024 * 1024));
      refuses.push({ nom: fichier.name, motif: `plus de ${mo} Mo` });
    } else {
      acceptes.push(fichier);
    }
  }
  return { acceptes, refuses };
}
