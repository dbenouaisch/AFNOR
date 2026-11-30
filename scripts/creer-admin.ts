import { getDb } from '../src/lib/db';
import { creerAdminInitial } from '../src/lib/equipe/comptes-siege';
import { ErreurEquipe } from '../src/lib/equipe/invitations';

// Création du premier administrateur d'une installation (les suivants se créent depuis la page Administration).
// Usage : pnpm admin:creer prenom.nom@idealaudition.fr Prénom Nom
// Un mot de passe provisoire est affiché une seule fois ; la personne doit le changer à sa première connexion.
async function main() {
  const [email, prenom, ...reste] = process.argv.slice(2);
  const nom = reste.join(' ');
  if (!email || !prenom || !nom)
    throw new Error('Usage : pnpm admin:creer <e-mail> <prénom> <nom>');
  const db = getDb();
  try {
    const r = await creerAdminInitial(db, { email, prenom, nom });
    console.log(`Administrateur créé (${email}).`);
    console.log(
      `Mot de passe provisoire (à transmettre en main propre, affiché une seule fois) : ${r.motDePasseProvisoire}`,
    );
  } finally {
    await db.$disconnect();
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof ErreurEquipe || e instanceof Error ? e.message : e);
  process.exit(1);
});
