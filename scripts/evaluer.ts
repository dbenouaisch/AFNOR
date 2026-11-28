import { getDb } from '../src/lib/db';
import { surveillerImports } from '../src/lib/imports/surveillance';
import { evaluerNuit } from '../src/lib/scores/evaluation';

// Évaluation nocturne : à lancer chaque nuit (planification en production au lot 10). Rejouable sans risque.
async function main() {
  const db = getDb();
  try {
    const imports = await surveillerImports(db);
    console.log(
      `Imports : ${imports.manquants} export(s) manquant(s), ${imports.notifies} notification(s).`,
    );
    const bilan = await evaluerNuit(db);
    console.log(
      `Évaluation terminée : ${bilan.centres} centres, ${bilan.evaluations} règles évaluées, ${bilan.suspendues} suspendues, ${bilan.scores} scores.`,
    );
  } finally {
    await db.$disconnect();
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
