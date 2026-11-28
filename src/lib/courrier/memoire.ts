import type { Courrier, ServiceCourrier } from './types';

/** Garde les e-mails en mémoire : tests uniquement. */
export class CourrierMemoire implements ServiceCourrier {
  readonly envoyes: Courrier[] = [];
  async envoyer(courrier: Courrier): Promise<void> {
    this.envoyes.push(courrier);
  }
}
