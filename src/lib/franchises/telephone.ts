/** Numéro saisi → format international E.164 (+33612345678), ou null s'il n'est pas valide. */
export function normaliserTelephone(saisie: string): string | null {
  let n = saisie.trim().replace(/[\s.\-()]/g, '');
  if (n.startsWith('00')) n = `+${n.slice(2)}`;
  if (/^0\d{9}$/.test(n)) n = `+33${n.slice(1)}`;
  return /^\+\d{8,15}$/.test(n) ? n : null;
}

/** E.164 → affichage : « 06 12 34 56 78 » en France, « +32 470123456 » ailleurs. */
export function afficherTelephone(e164: string): string {
  const fr = /^\+33(\d{9})$/.exec(e164);
  if (fr) return `0${fr[1]}`.replace(/(\d{2})(?=\d)/g, '$1 ');
  return `${e164.slice(0, 3)} ${e164.slice(3)}`;
}
