import { describe, expect, it } from 'vitest';
import { CourrierMemoire } from '../courrier/memoire';
import { envoyerCourrierReinitialisation } from './courrier-mot-de-passe';

describe('e-mail de réinitialisation', () => {
  const expireLe = new Date('2026-12-01T10:00:00Z');
  it('met le jeton dans le lien, encodé, et rien d’autre de sensible', async () => {
    const c = new CourrierMemoire();
    await envoyerCourrierReinitialisation(c, {
      a: 'a@x.fr',
      jeton: 'a/b+c',
      urlApp: 'https://app.fr',
      expireLe,
    });
    expect(c.envoyes[0]!.texte).toContain('https://app.fr/reinitialisation/a%2Fb%2Bc');
    expect(c.envoyes[0]!.texte).toMatch(/ne sert qu'une fois/);
  });
  it('mentionne qui a fait la demande, et échappe son nom dans la version HTML', async () => {
    const c = new CourrierMemoire();
    await envoyerCourrierReinitialisation(c, {
      a: 'a@x.fr',
      jeton: 'j'.repeat(30),
      urlApp: 'https://app.fr',
      expireLe,
      demandePar: '<b>Pat</b>',
    });
    expect(c.envoyes[0]!.texte).toContain('<b>Pat</b> vous demande');
    expect(c.envoyes[0]!.html).not.toContain('<b>Pat</b>');
  });
});
