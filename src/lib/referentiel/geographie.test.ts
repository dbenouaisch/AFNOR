import { describe, expect, it } from 'vitest';
import { DEPARTEMENTS, HORS_FRANCE, REGIONS } from './geographie';

describe('référentiel géographique officiel', () => {
  it('18 régions officielles (13 en métropole, 5 en outre-mer) et « Hors France »', () => {
    expect(REGIONS).toHaveLength(19);
    expect(new Set(REGIONS.map((r) => r.code)).size).toBe(19);
    expect(new Set(REGIONS.map((r) => r.nom)).size).toBe(19);
    expect(REGIONS.find((r) => r.code === HORS_FRANCE)?.nom).toBe('Hors France');
  });

  it('101 départements et le 99 « Hors France », chacun relié à une région existante', () => {
    expect(DEPARTEMENTS).toHaveLength(102);
    expect(new Set(DEPARTEMENTS.map((d) => d.code)).size).toBe(102);
    const regions = new Set(REGIONS.map((r) => r.code));
    for (const d of DEPARTEMENTS) expect(regions.has(d.region), d.code).toBe(true);
    expect(DEPARTEMENTS.find((d) => d.code === '99')).toMatchObject({
      nom: 'Hors France',
      region: HORS_FRANCE,
    });
  });

  it('Corse en 2A/2B, outre-mer en 971 à 976 (sans 975)', () => {
    const corse = REGIONS.find((r) => r.nom === 'Corse')!.code;
    expect(DEPARTEMENTS.filter((d) => d.region === corse).map((d) => d.code)).toEqual(['2A', '2B']);
    expect(DEPARTEMENTS.filter((d) => d.code.length === 3).map((d) => d.code)).toEqual([
      '971',
      '972',
      '973',
      '974',
      '976',
    ]);
  });

  it('nombre de départements par région de métropole', () => {
    const nb = (nom: string) => {
      const code = REGIONS.find((r) => r.nom === nom)!.code;
      return DEPARTEMENTS.filter((d) => d.region === code).length;
    };
    expect(nb('Auvergne-Rhône-Alpes')).toBe(12);
    expect(nb('Bourgogne-Franche-Comté')).toBe(8);
    expect(nb('Bretagne')).toBe(4);
    expect(nb('Centre-Val de Loire')).toBe(6);
    expect(nb('Grand Est')).toBe(10);
    expect(nb('Hauts-de-France')).toBe(5);
    expect(nb('Île-de-France')).toBe(8);
    expect(nb('Normandie')).toBe(5);
    expect(nb('Nouvelle-Aquitaine')).toBe(12);
    expect(nb('Occitanie')).toBe(13);
    expect(nb('Pays de la Loire')).toBe(5);
    expect(nb('Provence-Alpes-Côte d’Azur')).toBe(6);
  });

  it('exemples de rattachement', () => {
    const regionDe = (code: string) =>
      REGIONS.find((r) => r.code === DEPARTEMENTS.find((d) => d.code === code)!.region)!.nom;
    expect(regionDe('69')).toBe('Auvergne-Rhône-Alpes');
    expect(regionDe('42')).toBe('Auvergne-Rhône-Alpes');
    expect(regionDe('29')).toBe('Bretagne');
    expect(regionDe('75')).toBe('Île-de-France');
    expect(regionDe('974')).toBe('La Réunion');
  });
});
