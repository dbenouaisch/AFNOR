/** Les courriels sont stockés en minuscules et sans espaces : l'unicité devient insensible à la casse. */
export function normaliserEmail(email: string): string {
  return email.trim().toLowerCase();
}
