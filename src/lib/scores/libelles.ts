export const LIBELLES_SOURCE: Record<string, string> = {
  COSIUM: 'Cosium',
  WIZZVILLE: 'Wizzville',
  COSIUM_WIZZVILLE: 'Cosium + Wizzville',
  DECLARATIF: 'Déclaratif',
};

export function libelleSources(sources: readonly string[]): string {
  return sources.map((s) => LIBELLES_SOURCE[s] ?? s).join(', ');
}

export function dateFr(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('fr-FR', { timeZone: 'UTC' });
}
