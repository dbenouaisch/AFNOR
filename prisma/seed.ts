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
    const societe = await db.societe.create({
      data: { nom: 'Société franchisée de démonstration', type: 'FRANCHISEE' },
    });
    const region = await db.region.create({ data: { nom: 'Auvergne-Rhône-Alpes' } });
    await db.centre.createMany({
      data: [
        { nom: 'Saint-Étienne Centre', ville: 'Saint-Étienne', departement: '42' },
        { nom: 'Firminy', ville: 'Firminy', departement: '42' },
        { nom: 'Roanne', ville: 'Roanne', departement: '42' },
      ].map((c) => ({
        ...c,
        type: 'FRANCHISE' as const,
        societeId: societe.id,
        regionId: region.id,
      })),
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
