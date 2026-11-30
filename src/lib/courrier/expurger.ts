/** Retire d'un message le mot de passe en clair, en base64 (AUTH PLAIN/LOGIN) et encodé pour une URL. */
export function expurger(message: string, motDePasse: string | null | undefined): string {
  if (!motDePasse) return message;
  const formes = new Set([
    motDePasse,
    Buffer.from(motDePasse).toString('base64'),
    encodeURIComponent(motDePasse),
  ]);
  let m = message;
  for (const f of formes) if (f) m = m.split(f).join('***');
  return m;
}
