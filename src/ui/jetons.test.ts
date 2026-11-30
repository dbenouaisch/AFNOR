import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// Standard du design system (CLAUDE.md, « Cartes et design system ») : les modules CSS réutilisent les jetons de
// src/app/globals.css. Seul le bloc :root de globals.css définit des valeurs de couleur.

const RACINE = join(__dirname, '..');

function fichiers(dossier: string, ext: string[]): string[] {
  return readdirSync(dossier).flatMap((nom) => {
    const chemin = join(dossier, nom);
    if (statSync(chemin).isDirectory()) return nom === 'generated' ? [] : fichiers(chemin, ext);
    return ext.some((e) => nom.endsWith(e)) ? [chemin] : [];
  });
}

function sansRoot(css: string, chemin: string): string {
  return chemin.endsWith('globals.css') ? css.replace(/:root\s*\{[^}]*\}/, '') : css;
}

const COULEUR = /#[0-9a-fA-F]{3,8}\b|\b(rgba?|hsla?)\(/g;
const RAYON = /border-radius\s*:\s*([^;]+);/g;
const RAYON_PERMIS = /^(var\(--radius-[a-z]+\)|50%|0|inherit)(\s*!important)?$/;

describe('jetons de design', () => {
  const css = fichiers(RACINE, ['.css']);

  it('aucune couleur en dur dans les feuilles de style (hors définition des jetons)', () => {
    const fautes = css.flatMap((f) =>
      [...sansRoot(readFileSync(f, 'utf8'), f).matchAll(COULEUR)].map(
        (m) => `${relative(RACINE, f)} : ${m[0]}`,
      ),
    );
    expect(fautes).toEqual([]);
  });

  it('rayons de bordure uniquement par jetons (--radius-*), cercle ou zéro', () => {
    const fautes = css.flatMap((f) =>
      [...sansRoot(readFileSync(f, 'utf8'), f).matchAll(RAYON)]
        .map((m) => (m[1] ?? '').trim())
        .filter((v) => !v.split(/\s+(?!!)/).every((p) => RAYON_PERMIS.test(p)))
        .map((v) => `${relative(RACINE, f)} : ${v}`),
    );
    expect(fautes).toEqual([]);
  });

  it('aucune couleur en dur dans les styles des composants', () => {
    const fautes = fichiers(RACINE, ['.tsx'])
      .filter((f) => !f.endsWith('.test.tsx'))
      .flatMap((f) =>
        [
          ...readFileSync(f, 'utf8').matchAll(
            /(?:style=\{\{[^}]*|stopColor=|fill=|stroke=)['"]?(#[0-9a-fA-F]{3,8}\b)/g,
          ),
        ].map((m) => `${relative(RACINE, f)} : ${m[1]}`),
      );
    expect(fautes).toEqual([]);
  });
});
