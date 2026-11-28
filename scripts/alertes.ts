import { evaluerAlertes } from '../src/lib/alertes/service';
import { getDb } from '../src/lib/db';

// Évaluation des alertes à la demande (en production, la tâche de nuit `alertes.evaluation` s'en charge). Rejouable sans risque.
async function main() {
  const db = getDb();
  try {
    const b = await evaluerAlertes(db);
    console.log(
      `Alertes : ${b.ouvertes} ouverte(s), ${b.changees} changée(s), ${b.resolues} résolue(s), ${b.techniques} relance(s) technique(s).`,
    );
  } finally {
    await db.$disconnect();
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
