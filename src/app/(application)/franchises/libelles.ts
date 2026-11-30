import type { VariantePastille } from '@/ui/pastille';

export const COMPTE: Record<
  'ACTIF' | 'INVITE' | 'DESACTIVE',
  { texte: string; variante: VariantePastille }
> = {
  ACTIF: { texte: 'Actif', variante: 'ok' },
  INVITE: { texte: 'Invité', variante: 'info' },
  DESACTIVE: { texte: 'Désactivé', variante: 'neutre' },
};
