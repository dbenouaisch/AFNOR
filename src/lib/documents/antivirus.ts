export interface Antivirus {
  analyser(contenu: Buffer): Promise<{ sain: boolean; motif?: string }>;
}

// Chaîne de test standard EICAR : inoffensive, reconnue par tous les antivirus.
const EICAR = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';

/**
 * Antivirus simulé (SPEC 6.4) : ne détecte que la chaîne de test EICAR. Il est remplacé par ClamAV
 * conteneurisé au déploiement (lot 10) sans changer l'appelant.
 */
export class AntivirusSimule implements Antivirus {
  async analyser(contenu: Buffer) {
    if (contenu.toString('latin1').includes(EICAR))
      return { sain: false, motif: 'Fichier infecté détecté.' };
    return { sain: true };
  }
}

export const CHAINE_EICAR = EICAR;
