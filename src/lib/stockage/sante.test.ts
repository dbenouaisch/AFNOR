import { describe, expect, it } from 'vitest';
import type { PrismaClient } from '@/generated/prisma/client';
import { cleDocument, cleImport, cleSonde } from './cles';
import { InMemoryStorageService } from './memoire';
import { reconcilierStockage, sonderStockage } from './sante';
import { verifierCle } from './types';

const ENV = 'ideal/dev';
const meta = (b: Buffer) => ({ size: b.length, contentType: 'text/plain', sha256: 'x' });
const dbFactice = (docs: string[], imports: (string | null)[]) =>
  ({
    documentVersion: { findMany: async () => docs.map((c) => ({ cleStockage: c })) },
    import: {
      findMany: async () => imports.filter((c) => c !== null).map((c) => ({ cleStockage: c })),
    },
  }) as unknown as PrismaClient;

describe('clés de stockage', () => {
  it('ne contiennent que des identifiants et passent la validation', () => {
    const cles = [
      cleDocument(ENV, 'c1', 'd1', 2),
      cleImport(ENV, 'COSIUM', '2026-11-01', 'i1'),
      cleSonde(ENV, '2026-11-29'),
    ];
    expect(cles[0]).toBe('/cockpit-nf518/ideal/dev/documents/c1/d1/v2');
    expect(cles[1]).toBe('/cockpit-nf518/ideal/dev/imports/cosium/2026/11/i1');
    for (const c of cles) expect(() => verifierCle(c)).not.toThrow();
  });
});

describe('sonde du stockage', () => {
  it('écrit, relit, puis supprime son fichier', async () => {
    const s = new InMemoryStorageService();
    const r = await sonderStockage(s, ENV, '2026-11-29');
    expect(r.ok).toBe(true);
    expect(await s.exists(cleSonde(ENV, '2026-11-29'))).toBe(false);
  });
  it('échoue quand le stockage refuse l’écriture', async () => {
    const s = new InMemoryStorageService();
    s.put = async () => {
      throw new Error('jeton révoqué');
    };
    await expect(sonderStockage(s, ENV, '2026-11-29')).rejects.toThrow('jeton révoqué');
  });
});

describe('réconciliation base et stockage', () => {
  const doc = cleDocument(ENV, 'c1', 'd1', 1);
  const imp = cleImport(ENV, 'WIZZVILLE', '2026-11-01', 'i1');
  const b = Buffer.from('x');

  it('ne signale rien quand tout correspond', async () => {
    const s = new InMemoryStorageService();
    await s.put(doc, b, meta(b));
    await s.put(imp, b, meta(b));
    const bilan = await reconcilierStockage(dbFactice([doc], [imp, null]), s, ENV);
    expect(bilan).toEqual({ verifies: 2, manquants: [], orphelins: [] });
  });
  it('trouve les fichiers déposés sous le sous-dossier réglé', async () => {
    const s = new InMemoryStorageService();
    const sous = `${ENV}/preuves/2026`;
    const docSous = cleDocument(sous, 'c1', 'd1', 1);
    await s.put(doc, b, meta(b));
    await s.put(docSous, b, meta(b));
    const bilan = await reconcilierStockage(
      dbFactice([doc, docSous], []),
      s,
      ENV,
      new Date(),
      sous,
    );
    expect(bilan).toEqual({ verifies: 2, manquants: [], orphelins: [] });
  });
  it('signale une fiche dont le fichier a disparu', async () => {
    const s = new InMemoryStorageService();
    const bilan = await reconcilierStockage(dbFactice([doc], []), s, ENV);
    expect(bilan.manquants).toEqual([doc]);
    expect(bilan.verifies).toBe(0);
  });
  it('signale un fichier sans fiche, mais pas un dépôt de moins d’une heure', async () => {
    const s = new InMemoryStorageService();
    await s.put(doc, b, meta(b));
    const recent = await reconcilierStockage(dbFactice([], []), s, ENV);
    expect(recent.orphelins).toEqual([]);
    const plusTard = new Date(Date.now() + 2 * 3600 * 1000);
    const ancien = await reconcilierStockage(dbFactice([], []), s, ENV, plusTard);
    expect(ancien.orphelins).toEqual([doc]);
  });
  it('la réconciliation ignore les clés hors de l’espace du client', async () => {
    const s = new InMemoryStorageService();
    const bilan = await reconcilierStockage(
      dbFactice(
        ['/cockpit-nf518/prod/documents/a/b/v1', '/cockpit-nf518/clientb/test/documents/a/b/v1'],
        [],
      ),
      s,
      ENV,
    );
    expect(bilan.manquants).toEqual([]);
    expect(bilan.orphelins).toEqual([]);
    expect(bilan.verifies).toBe(0);
  });
});
