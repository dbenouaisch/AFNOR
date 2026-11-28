/** Le siège qualité et l'administrateur doivent activer le double facteur ; les autres le peuvent. */
export function mfaObligatoire(roleGlobal: string | null | undefined): boolean {
  // Interrupteur de développement : MFA_OBLIGATOIRE=0 est ignoré en production.
  if (process.env.NODE_ENV !== 'production' && process.env.MFA_OBLIGATOIRE === '0') return false;
  return roleGlobal === 'ADMIN' || roleGlobal === 'SIEGE_QUALITE';
}

/** Un acteur dont le rôle l'impose mais qui n'a pas encore activé le double facteur n'a accès qu'à /securite. */
export function mfaManquante(a: { roleGlobal?: string | null; mfaActif?: boolean }): boolean {
  return mfaObligatoire(a.roleGlobal) && a.mfaActif === false;
}
