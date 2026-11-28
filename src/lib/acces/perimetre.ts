import type { Prisma } from '@/generated/prisma/client';
import type { Perimetre } from '../droits';

/**
 * Traduit un périmètre en filtre Prisma sur les centres. Toute requête qui lit des données d'un centre
 * passe par ce filtre : c'est ce qui rend « jamais un autre centre » vrai au niveau de la base, et pas
 * seulement à l'écran.
 */
export function clauseCentres(p: Perimetre): Prisma.CentreWhereInput {
  switch (p.type) {
    case 'TOUS':
      return {};
    case 'REGION':
      return { regionId: p.regionId, type: 'SUCCURSALE' };
    case 'CENTRES':
      return { id: { in: p.centreIds } };
    case 'AUCUN':
      return { id: { in: [] } };
  }
}
