import { createHash } from 'node:crypto';
import type { PrismaClient } from '@/generated/prisma/client';
import type { Limiteur } from './limitation';

const empreinteCle = (cle: string) => createHash('sha256').update(cle).digest('hex');

/** Limiteur partagé en base : survit aux redémarrages et fonctionne avec plusieurs instances. */
export class LimiteurBase implements Limiteur {
  constructor(
    private readonly db: PrismaClient,
    private readonly max = 5,
    private readonly fenetreMs = 15 * 60 * 1000,
    private readonly horloge: () => number = Date.now,
  ) {}

  async bloque(cle: string): Promise<boolean> {
    const depuis = new Date(this.horloge() - this.fenetreMs);
    const n = await this.db.tentativeConnexion.count({
      where: { cle: empreinteCle(cle), creeLe: { gt: depuis } },
    });
    return n >= this.max;
  }

  async echec(cle: string): Promise<void> {
    const maintenant = this.horloge();
    await this.db.tentativeConnexion.create({
      data: { cle: empreinteCle(cle), creeLe: new Date(maintenant) },
    });
    // Purge opportuniste des lignes hors fenêtre (la table reste minuscule).
    await this.db.tentativeConnexion.deleteMany({
      where: { creeLe: { lt: new Date(maintenant - this.fenetreMs) } },
    });
  }

  async succes(cle: string): Promise<void> {
    await this.db.tentativeConnexion.deleteMany({ where: { cle: empreinteCle(cle) } });
  }
}
