/** Compteur d'échecs par clé (e-mail, adresse IP, utilisateur) sur une fenêtre glissante. */
export interface Limiteur {
  /** Vrai si la clé a atteint le nombre maximal d'échecs dans la fenêtre. */
  bloque(cle: string): Promise<boolean>;
  echec(cle: string): Promise<void>;
  succes(cle: string): Promise<void>;
}

/**
 * Limiteur en mémoire : pour les tests et le développement. En production, `LimiteurBase` (partagé entre
 * redémarrages et instances) est utilisé.
 */
export class LimiteurTentatives implements Limiteur {
  private readonly echecs = new Map<string, number[]>();

  constructor(
    private readonly max = 5,
    private readonly fenetreMs = 15 * 60 * 1000,
    private readonly horloge: () => number = Date.now,
  ) {}

  private recents(cle: string): number[] {
    const limite = this.horloge() - this.fenetreMs;
    const liste = (this.echecs.get(cle) ?? []).filter((t) => t > limite);
    if (liste.length > 0) this.echecs.set(cle, liste);
    else this.echecs.delete(cle);
    return liste;
  }

  async bloque(cle: string): Promise<boolean> {
    return this.recents(cle).length >= this.max;
  }

  async echec(cle: string): Promise<void> {
    this.echecs.set(cle, [...this.recents(cle), this.horloge()]);
  }

  async succes(cle: string): Promise<void> {
    this.echecs.delete(cle);
  }
}
