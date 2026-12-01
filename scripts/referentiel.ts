import { getDb } from '../src/lib/db';
import { mettreAJourReferentiel } from '../src/lib/referentiel/mise-a-jour';

// Met le référentiel NF 518 (et les exigences complémentaires) à jour en base. Idempotent, sans données de démonstration :
// lancé à chaque déploiement par le conteneur migrate, après les migrations. Usage manuel : pnpm referentiel:maj
async function main() {
  const db = getDb();
  try {
    const b = await mettreAJourReferentiel(db);
    console.log(
      `Référentiel à jour : ${b.criteres} critères, ${b.engagements} engagements` +
        (b.engagementsAjoutes ? ` (${b.engagementsAjoutes} ajoutés).` : ' (aucun ajout).'),
    );
    if (b.engagementsRenommes) console.log(`${b.engagementsRenommes} intitulé(s) renommé(s).`);
    if (b.engagementsRetires) console.log(`${b.engagementsRetires} intitulé(s) retiré(s).`);
    for (const l of b.retraitsBloques)
      console.warn(
        `À traiter à la main : « ${l} » est retiré du référentiel mais a des données rattachées.`,
      );
  } finally {
    await db.$disconnect();
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
