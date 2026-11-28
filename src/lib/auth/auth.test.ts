import { describe, expect, it } from 'vitest';
import { normaliserEmail } from './email';
import { creerJeton, DUREE_SESSION_SECONDES, lireJeton } from './jeton';
import { LimiteurTentatives } from './limitation';
import { hacherMotDePasse, verifierMotDePasse, verifierPolitique } from './mot-de-passe';

const SECRET = 'a'.repeat(40);

describe('normaliserEmail', () => {
  it('met en minuscules et retire les espaces', () => {
    expect(normaliserEmail('  Marie.Dupont@Exemple.FR ')).toBe('marie.dupont@exemple.fr');
  });
});

describe('mot de passe', () => {
  it('refuse un mot de passe trop court ou trop long', () => {
    expect(verifierPolitique('court')).toMatch(/au moins 12/);
    expect(verifierPolitique('x'.repeat(129))).toMatch(/128/);
    expect(verifierPolitique('douze-caracteres')).toBeNull();
  });

  it('hache en argon2id avec un sel différent à chaque fois et vérifie', async () => {
    const a = await hacherMotDePasse('un-mot-de-passe-solide');
    const b = await hacherMotDePasse('un-mot-de-passe-solide');
    expect(a).toMatch(/^\$argon2id\$/);
    expect(a).not.toBe(b);
    expect(await verifierMotDePasse(a, 'un-mot-de-passe-solide')).toBe(true);
    expect(await verifierMotDePasse(a, 'un-autre-mot-de-passe')).toBe(false);
  });

  it('ne lève pas d’exception sur une empreinte invalide', async () => {
    expect(await verifierMotDePasse('pas-une-empreinte', 'peu-importe-12345')).toBe(false);
  });
});

describe('jeton de session', () => {
  it('relit ce qu’il a signé', async () => {
    const jeton = await creerJeton({ sub: 'u1', v: 3 }, SECRET);
    expect(await lireJeton(jeton, SECRET)).toEqual({ sub: 'u1', v: 3 });
  });

  it('refuse une signature faite avec un autre secret', async () => {
    const jeton = await creerJeton({ sub: 'u1', v: 0 }, SECRET);
    expect(await lireJeton(jeton, 'b'.repeat(40))).toBeNull();
  });

  it('refuse un jeton modifié ou n’importe quelle chaîne', async () => {
    const jeton = await creerJeton({ sub: 'u1', v: 0 }, SECRET);
    expect(await lireJeton(jeton.slice(0, -2) + 'xx', SECRET)).toBeNull();
    expect(await lireJeton('nimporte-quoi', SECRET)).toBeNull();
  });

  it('refuse un jeton expiré', async () => {
    const emis = new Date('2026-01-01T08:00:00Z');
    const jeton = await creerJeton({ sub: 'u1', v: 0 }, SECRET, emis);
    const apres = new Date(emis.getTime() + (DUREE_SESSION_SECONDES + 60) * 1000);
    expect(await lireJeton(jeton, SECRET, apres)).toBeNull();
    const avant = new Date(emis.getTime() + 60 * 1000);
    expect(await lireJeton(jeton, SECRET, avant)).not.toBeNull();
  });
});

describe('limiteur de tentatives', () => {
  it('bloque après 5 échecs puis libère après la fenêtre', async () => {
    let t = 0;
    const l = new LimiteurTentatives(5, 1000, () => t);
    for (let i = 0; i < 4; i++) await l.echec('k');
    expect(await l.bloque('k')).toBe(false);
    await l.echec('k');
    expect(await l.bloque('k')).toBe(true);
    expect(await l.bloque('autre')).toBe(false);
    t = 1001;
    expect(await l.bloque('k')).toBe(false);
  });

  it('un succès remet le compteur à zéro', async () => {
    const l = new LimiteurTentatives(2, 1000, () => 0);
    await l.echec('k');
    await l.succes('k');
    await l.echec('k');
    expect(await l.bloque('k')).toBe(false);
  });
});
