import { createHash } from 'node:crypto';
import { creerStockage } from '../src/lib/stockage';
import { environnementStockage } from '../src/lib/stockage';
import { RACINE_STOCKAGE } from '../src/lib/stockage/cles';

// Essai de bout en bout du stockage réellement configuré (Dropbox en production). N'écrit que sous
// /cockpit-nf518/<env>/essai/ et nettoie après lui. À lancer une fois à la mise en service, puis après tout
// changement de jeton : docker compose ... run --rm worker pnpm stockage:verifier
async function main() {
  const stockage = creerStockage();
  const env = environnementStockage();
  const dossier = `${RACINE_STOCKAGE}/${env}/essai/${Date.now()}`;
  const a = `${dossier}/a`;
  const b = `${dossier}/b`;
  const contenu = Buffer.from('essai de stockage\n');
  const meta = {
    size: contenu.length,
    contentType: 'text/plain',
    sha256: createHash('sha256').update(contenu).digest('hex'),
  };
  const etapes: [string, () => Promise<unknown>][] = [
    ['écriture', () => stockage.put(a, contenu, meta)],
    [
      'existence',
      async () => assertOk(await stockage.exists(a), 'le fichier écrit est introuvable'),
    ],
    [
      'lecture identique',
      async () => {
        const o = await stockage.get(a);
        const m: Buffer[] = [];
        for await (const x of o.stream) m.push(Buffer.from(x));
        assertOk(Buffer.concat(m).equals(contenu), 'contenu relu différent');
      },
    ],
    ['déplacement', () => stockage.move(a, b)],
    [
      'liste',
      async () => {
        const cles: string[] = [];
        for await (const o of stockage.list(`${dossier}/`)) cles.push(o.key.toLowerCase());
        assertOk(cles.includes(b.toLowerCase()), 'le fichier déplacé n’apparaît pas dans la liste');
      },
    ],
    ['suppression', () => stockage.delete(b)],
    [
      'absence après suppression',
      async () => assertOk(!(await stockage.exists(b)), 'le fichier supprimé existe encore'),
    ],
  ];
  let echecs = 0;
  for (const [nom, fn] of etapes) {
    const t = Date.now();
    try {
      await fn();
      console.log(`OK     ${nom} (${Date.now() - t} ms)`);
    } catch (e) {
      echecs++;
      console.log(`ÉCHEC  ${nom} : ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  await stockage.delete(a).catch(() => undefined);
  await stockage.delete(b).catch(() => undefined);
  console.log(echecs === 0 ? '\nLe stockage est utilisable.' : `\n${echecs} étape(s) en échec.`);
  process.exit(echecs === 0 ? 0 : 1);
}

function assertOk(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
