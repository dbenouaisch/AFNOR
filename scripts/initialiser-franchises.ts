import { getDb } from '../src/lib/db';
import { initialiserPossessions } from '../src/lib/franchises/initialisation';

// Reprise des données, une fois après la mise en production du référentiel des franchisés (rejouable sans risque).
// Usage : pnpm franchises:initialiser
async function main() {
  const db = getDb();
  try {
    const r = await initialiserPossessions(db, new Date());
    console.log(
      `${r.crees} possession(s) créée(s). ${r.sansProprietaire} centre(s) franchisé(s) sans propriétaire, à rattacher depuis l'écran Franchisés.`,
    );
  } finally {
    await db.$disconnect();
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
