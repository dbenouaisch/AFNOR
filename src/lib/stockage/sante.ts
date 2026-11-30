import { createHash } from 'node:crypto';
import type { PrismaClient } from '@/generated/prisma/client';
import { cleSonde, prefixeDocuments, prefixeImports, racineEspace } from './cles';
import type { StorageService } from './types';

/** Un petit fichier est écrit, relu, comparé puis supprimé : prouve que le jeton et le dossier fonctionnent. */
export async function sonderStockage(
  stockage: StorageService,
  espace: string,
  jour: string,
): Promise<{ ok: true; ms: number }> {
  const debut = Date.now();
  const cle = cleSonde(espace, jour);
  const contenu = Buffer.from(`sonde ${jour}\n`, 'utf-8');
  const sha256 = createHash('sha256').update(contenu).digest('hex');
  await stockage.put(cle, contenu, { size: contenu.length, contentType: 'text/plain', sha256 });
  try {
    const objet = await stockage.get(cle);
    const morceaux: Buffer[] = [];
    for await (const m of objet.stream) morceaux.push(Buffer.from(m));
    const relu = createHash('sha256').update(Buffer.concat(morceaux)).digest('hex');
    if (relu !== sha256)
      throw new Error('Le stockage a rendu un contenu différent de celui écrit.');
  } finally {
    await stockage.delete(cle).catch(() => undefined);
  }
  return { ok: true, ms: Date.now() - debut };
}

export interface BilanReconciliation {
  verifies: number;
  /** Fiche en base dont le fichier n'est plus dans le stockage : perte de preuve. */
  manquants: string[];
  /** Fichier dans le stockage sans fiche en base : à examiner, jamais supprimé automatiquement. */
  orphelins: string[];
}

const GRACE_MS = 60 * 60 * 1000;
const MAX_CLES_RAPPORTEES = 50;
const norm = (k: string) => k.toLowerCase();

/**
 * Compare les fiches de la base et les fichiers du stockage. Un dépôt de moins d'une heure n'est pas compté
 * comme orphelin (le fichier est écrit avant sa fiche). Ne supprime et ne modifie rien.
 */
export async function reconcilierStockage(
  db: PrismaClient,
  stockage: StorageService,
  espace: string,
  maintenant: Date = new Date(),
  /** Espace des dépôts (sous-dossier réglé compris) ; toujours à l'intérieur de `espace`. */
  espaceDepots: string = espace,
): Promise<BilanReconciliation> {
  const [versions, imports] = await Promise.all([
    db.documentVersion.findMany({ select: { cleStockage: true } }),
    db.import.findMany({ where: { cleStockage: { not: null } }, select: { cleStockage: true } }),
  ]);
  const attendues = new Set(
    [...versions.map((v) => v.cleStockage), ...imports.map((i) => i.cleStockage!)]
      .filter((k) => k.startsWith(racineEspace(espace)))
      .map(norm),
  );
  const presentes = new Map<string, Date>();
  const espaces = [...new Set([espace, espaceDepots])];
  const prefixes = espaces.flatMap((e) => [prefixeDocuments(e), prefixeImports(e)]);
  for (const prefixe of prefixes) {
    for await (const o of stockage.list(prefixe)) presentes.set(norm(o.key), o.modifiedAt);
  }
  const manquants = [...attendues].filter((k) => !presentes.has(k));
  const orphelins = [...presentes]
    .filter(([k, quand]) => !attendues.has(k) && maintenant.getTime() - quand.getTime() > GRACE_MS)
    .map(([k]) => k);
  return {
    verifies: attendues.size - manquants.length,
    manquants: manquants.slice(0, MAX_CLES_RAPPORTEES),
    orphelins: orphelins.slice(0, MAX_CLES_RAPPORTEES),
  };
}
