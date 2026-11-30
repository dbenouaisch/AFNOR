import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { creerStockage, espaceStockage, type StorageService } from '../src/lib/stockage';
import { racineEspace } from '../src/lib/stockage/cles';

// Vide l'espace de stockage d'une installation (réinitialisation) : supprime tous les objets sous
// /cockpit-nf518/<client>/<env>/ et rien d'autre. Lancé par scripts/instance.sh reinitialiser :
//   docker compose ... run --rm --no-deps migrate pnpm stockage:vider <client>/<env>
// L'argument doit répéter l'espace lu dans l'environnement du conteneur (garde-fou contre une erreur d'instance).

const ESPACE = /^[a-z][a-z0-9-]{1,29}\/(dev|test|prod)$/;

/** Supprime tous les objets de l'espace `<client>/<env>` ; renvoie le nombre d'objets supprimés. */
export async function viderEspace(stockage: StorageService, espace: string): Promise<number> {
  if (!espace || espace.split('/').length !== 2 || !ESPACE.test(espace)) {
    throw new Error(
      `Espace de stockage refusé : « ${espace} » (attendu <client>/<environnement>).`,
    );
  }
  const racine = racineEspace(espace);
  const cles: string[] = [];
  for await (const o of stockage.list(racine)) {
    // Dropbox renvoie les chemins avec leur casse d'origine : comparaison sans casse.
    if (o.key.toLowerCase().startsWith(racine.toLowerCase())) cles.push(o.key);
  }
  for (const cle of cles) await stockage.delete(cle);
  return cles.length;
}

async function main() {
  const espace = espaceStockage();
  const attendu = process.argv[2];
  if (attendu !== espace) {
    throw new Error(
      `L'espace à vider (« ${attendu ?? ''} ») ne correspond pas à celui de l'installation (« ${espace} »).`,
    );
  }
  const n = await viderEspace(creerStockage(), espace);
  console.log(`Stockage vidé : ${n} objet(s) supprimé(s) sous ${racineEspace(espace)}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
