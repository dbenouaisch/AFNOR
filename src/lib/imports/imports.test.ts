import { describe, expect, it } from 'vitest';
import { agreger, lireExport } from './lecteur';
import { codeDossier, empreinteReference } from './pseudonymisation';
import { peutPasser, TransitionImportInterdite, verifierTransition } from './statuts';

const CLE = 'cle-de-test-pour-la-pseudonymisation-32+';
const periode = new Date('2026-11-28T00:00:00Z');
const ctx = { periode, codesAutorises: new Set(['OTOSCOPIE', 'AUDIOMETRIE']) };
const lire = (texte: string) => lireExport(Buffer.from(texte, 'utf-8'), ctx);
const EN_TETE = 'ref_dossier;date;regle;resultat';

describe('statuts d’import', () => {
  it('suit le schéma du SPEC 4.6', () => {
    expect(peutPasser('ATTENDU', 'RECU')).toBe(true);
    expect(peutPasser('ATTENDU', 'MANQUANT')).toBe(true);
    expect(peutPasser('MANQUANT', 'RECU')).toBe(true);
    expect(peutPasser('RECU', 'EN_CONTROLE')).toBe(true);
    expect(peutPasser('EN_CONTROLE', 'CONTROLE')).toBe(true);
    expect(peutPasser('EN_CONTROLE', 'REJETE')).toBe(true);
    expect(peutPasser('CONTROLE', 'A_SURVEILLER')).toBe(true);
    expect(peutPasser('A_SURVEILLER', 'CONTROLE')).toBe(true);
  });
  it('refuse les raccourcis', () => {
    expect(peutPasser('RECU', 'CONTROLE')).toBe(false);
    expect(peutPasser('REJETE', 'CONTROLE')).toBe(false);
    expect(peutPasser('MANQUANT', 'CONTROLE')).toBe(false);
    expect(() => verifierTransition('ATTENDU', 'CONTROLE')).toThrow(TransitionImportInterdite);
  });
});

describe('pseudonymisation', () => {
  it('est stable pour une même clé, un même centre et une même référence', () => {
    const a = empreinteReference(CLE, 'centre-1', 'A12345');
    expect(empreinteReference(CLE, 'centre-1', 'A12345')).toBe(a);
    expect(codeDossier(CLE, a)).toBe(codeDossier(CLE, a));
  });
  it('change avec le centre, la référence et la clé', () => {
    const a = empreinteReference(CLE, 'centre-1', 'A12345');
    expect(empreinteReference(CLE, 'centre-2', 'A12345')).not.toBe(a);
    expect(empreinteReference(CLE, 'centre-1', 'A12346')).not.toBe(a);
    expect(empreinteReference(CLE + 'x', 'centre-1', 'A12345')).not.toBe(a);
  });
  it('ne laisse pas la référence dans l’empreinte ni dans le code', () => {
    const h = empreinteReference(CLE, 'centre-1', 'A12345');
    expect(h).not.toContain('A12345');
    expect(codeDossier(CLE, h)).toMatch(/^P-[0-9A-Z]{10}$/);
  });
});

describe('lecteur provisoire', () => {
  it('lit un fichier valide et agrège', () => {
    const r = lire(
      [
        EN_TETE,
        'A100;2026-11-27;OTOSCOPIE;1',
        'A101;2026-11-27;OTOSCOPIE;0',
        'A102;2026-11-27;OTOSCOPIE;1',
        'A100;2026-11-26;AUDIOMETRIE;1',
        '',
      ].join('\r\n'),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.lignes).toHaveLength(4);
    const m = agreger(r.lignes);
    const oto = m.find((x) => x.code === 'OTOSCOPIE')!;
    expect([oto.numerateur, oto.denominateur]).toEqual([2, 3]);
  });
  it('accepte un BOM et ignore les lignes vides', () => {
    expect(lire(`﻿${EN_TETE}\nA100;2026-11-27;OTOSCOPIE;1\n\n`).ok).toBe(true);
  });
  it('compte une seule fois le même dossier, jour et règle (la dernière ligne l’emporte)', () => {
    const r = lire(
      [EN_TETE, 'A100;2026-11-27;OTOSCOPIE;0', 'A100;2026-11-27;OTOSCOPIE;1'].join('\n'),
    );
    expect(r.ok && agreger(r.lignes)).toEqual([
      expect.objectContaining({ numerateur: 1, denominateur: 1 }),
    ]);
  });

  it.each([
    'nom',
    'prenom',
    'Nom_Patient',
    'date_naissance',
    'adresse',
    'telephone',
    'email',
    'nir',
  ])('rejette tout fichier avec une colonne « %s »', (colonne) => {
    const r = lire(`${EN_TETE};${colonne}\nA100;2026-11-27;OTOSCOPIE;1;x`);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('COLONNE_IDENTIFIANTE');
  });
  it('rejette des colonnes différentes de la liste blanche', () => {
    const r = lire('ref;date;regle;resultat\nA100;2026-11-27;OTOSCOPIE;1');
    expect(!r.ok && r.code).toBe('COLONNES');
  });
  it.each([
    ['un e-mail', 'jean@exemple.fr'],
    ['un téléphone', '06 12 34 56 78'],
    ['un numéro de sécurité sociale', '185057800608436'],
  ])('rejette tout le fichier si une référence est %s, sans la répéter', (_n, valeur) => {
    const r = lire(`${EN_TETE}\nA100;2026-11-27;OTOSCOPIE;1\n${valeur};2026-11-27;OTOSCOPIE;1`);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe('IDENTITE_DANS_DONNEES');
    expect(JSON.stringify(r)).not.toContain(valeur);
  });
  it('refuse une référence qui ressemble à un nom (lettres seules) sans la répéter', () => {
    const r = lire(`${EN_TETE}\nDUPONT;2026-11-27;OTOSCOPIE;1`);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe('LIGNES_INVALIDES');
    expect(JSON.stringify(r)).not.toContain('DUPONT');
  });
  it('signale les lignes invalides avec leur numéro et rejette le fichier', () => {
    const r = lire(
      [
        EN_TETE,
        'A100;2026-11-27;OTOSCOPIE;1',
        'A101;27/11/2026;OTOSCOPIE;1',
        'A102;2026-11-27;INCONNUE;1',
        'A103;2026-11-27;OTOSCOPIE;2',
        'A104;2026-11-29;OTOSCOPIE;1',
        'A105;2025-01-01;OTOSCOPIE;1',
        'A106;2026-11-27;OTOSCOPIE',
      ].join('\n'),
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.erreurs.map((e) => e.ligne)).toEqual([3, 4, 5, 6, 7, 8]);
  });
  it('rejette un fichier vide ou sans données', () => {
    expect((lire('') as { code: string }).code).toBe('VIDE');
    expect((lire(EN_TETE) as { code: string }).code).toBe('VIDE');
  });
});
