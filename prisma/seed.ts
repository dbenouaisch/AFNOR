import { getDb } from '../src/lib/db';

// Données de démonstration : les trois centres d'un franchisé, repris du prototype (écran 12).
// Idempotent : ne fait rien si des centres existent déjà.
async function main() {
  const db = getDb();
  try {
    if ((await db.centre.count()) > 0) {
      console.log('Seed ignoré : des centres existent déjà.');
      return;
    }
    await db.centre.createMany({
      data: [
        { nom: 'Saint-Étienne Centre', type: 'FRANCHISE' },
        { nom: 'Firminy', type: 'FRANCHISE' },
        { nom: 'Roanne', type: 'FRANCHISE' },
      ],
    });
    console.log('Seed terminé : 3 centres créés.');
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
