import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const RACINE = join(__dirname, '..');
const EXCLUS = [join('lib', 'instance.ts'), 'generated'];

function fichiers(dossier: string): string[] {
  return readdirSync(dossier, { withFileTypes: true }).flatMap((e) => {
    const chemin = join(dossier, e.name);
    if (e.isDirectory()) return fichiers(chemin);
    return /\.(ts|tsx)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [chemin] : [];
  });
}

describe('marque', () => {
  it('aucun nom de client écrit en dur', () => {
    const fautifs = fichiers(RACINE)
      .filter((f) => !EXCLUS.some((x) => relative(RACINE, f).startsWith(x)))
      .filter((f) => /Idéal Audition|idealaudition/i.test(readFileSync(f, 'utf8')))
      .map((f) => relative(RACINE, f));
    expect(fautifs).toEqual([]);
  });
});
