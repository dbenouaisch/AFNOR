import { writeFileSync } from 'node:fs';
import { getDb } from '../lib/db';
import { executerCycle } from '../lib/taches/service';

// Processus worker : traitements de nuit (surveillance des imports, évaluation des scores), séparé de l'application.
// Lancer : pnpm worker. Variables : WORKER_HEURE_UTC (0 à 23, défaut 1), WORKER_BATTEMENT (fichier touché à chaque tour,
// pour la sonde de santé du conteneur).

const heureUtc = Number(process.env.WORKER_HEURE_UTC ?? '1');
if (!Number.isInteger(heureUtc) || heureUtc < 0 || heureUtc > 23) {
  throw new Error('WORKER_HEURE_UTC doit être un entier de 0 à 23.');
}
const battement = process.env.WORKER_BATTEMENT;
const INTERVALLE_MS = 60_000;

const journal = (niveau: string, message: string, extra: object = {}) =>
  console.log(JSON.stringify({ le: new Date().toISOString(), niveau, message, ...extra }));

async function main() {
  const db = getDb();
  let arret = false;
  const stop = () => {
    arret = true;
    journal('info', 'Arrêt demandé : fin du tour en cours.');
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
  journal('info', 'Worker démarré.', { heureUtc });

  while (!arret) {
    try {
      const faits = await executerCycle(db, new Date(), heureUtc);
      for (const f of faits)
        journal(f.issue === 'TERMINEE' ? 'info' : 'erreur', 'Tâche exécutée.', f);
      if (battement) writeFileSync(battement, new Date().toISOString());
    } catch (e) {
      journal('erreur', 'Tour du worker en échec.', {
        erreur: e instanceof Error ? e.message : String(e),
      });
    }
    for (let i = 0; i < INTERVALLE_MS / 1000 && !arret; i++)
      await new Promise((r) => setTimeout(r, 1000));
  }
  await db.$disconnect();
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
