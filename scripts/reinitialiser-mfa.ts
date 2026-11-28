import { desactiverMfa } from '../src/lib/auth/mfa';
import { normaliserEmail } from '../src/lib/auth/email';
import { getDb } from '../src/lib/db';

// Réinitialisation du double facteur d'un compte perdu (téléphone changé, codes de secours épuisés).
// Usage : pnpm mfa:reinitialiser prenom.nom@exemple.fr. L'utilisateur devra le réactiver à sa prochaine connexion.
async function main() {
  const email = process.argv[2];
  if (!email) throw new Error('Usage : pnpm mfa:reinitialiser <adresse e-mail>');
  const db = getDb();
  try {
    const u = await db.utilisateur.findUnique({ where: { email: normaliserEmail(email) } });
    if (!u) throw new Error('Aucun compte avec cette adresse.');
    await desactiverMfa(db, u.id, null);
    console.log('Double facteur réinitialisé. Les sessions de ce compte sont révoquées.');
  } finally {
    await db.$disconnect();
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
