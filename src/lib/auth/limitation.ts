/**
 * Limiteur de tentatives de connexion, en mémoire : l'application tourne dans un seul conteneur
 * (voir ADR 0001). Si elle passe à plusieurs instances, déplacer ce compteur en base ou dans Redis.
 */
export class LimiteurTentatives {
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

  /** Vrai si la clé a atteint le nombre maximal d'échecs dans la fenêtre. */
  bloque(cle: string): boolean {
    return this.recents(cle).length >= this.max;
  }

  echec(cle: string): void {
    this.echecs.set(cle, [...this.recents(cle), this.horloge()]);
  }

  succes(cle: string): void {
    this.echecs.delete(cle);
  }
}
