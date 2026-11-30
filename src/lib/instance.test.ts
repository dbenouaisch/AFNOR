import { describe, expect, it } from 'vitest';
import { nomInstance, parseIdentite } from './instance';

describe('parseIdentite', () => {
  it('applique les défauts hors production', () => {
    expect(parseIdentite({ NODE_ENV: 'development' })).toEqual({
      clientId: 'ideal',
      clientNom: 'Idéal Audition',
      environnement: 'dev',
    });
    // Les tests ne doivent jamais viser la vraie racine Dropbox ideal/test.
    expect(parseIdentite({ NODE_ENV: 'test' }).environnement).toBe('dev');
  });

  it('lit les variables', () => {
    expect(
      parseIdentite({
        NODE_ENV: 'production',
        CLIENT_ID: 'clientb',
        CLIENT_NOM: 'Client B',
        ENVIRONNEMENT: 'test',
      }),
    ).toEqual({ clientId: 'clientb', clientNom: 'Client B', environnement: 'test' });
  });

  it.each(['CLIENT_ID', 'CLIENT_NOM', 'ENVIRONNEMENT'])(
    'refuse la production sans %s',
    (manquante) => {
      const source: Record<string, string> = {
        NODE_ENV: 'production',
        CLIENT_ID: 'clientb',
        CLIENT_NOM: 'Client B',
        ENVIRONNEMENT: 'prod',
      };
      delete source[manquante];
      expect(() => parseIdentite(source)).toThrow(manquante);
    },
  );

  it.each(['Ideal', 'i', 'ideal/test', '-x'])('refuse un CLIENT_ID invalide : %s', (id) => {
    expect(() => parseIdentite({ NODE_ENV: 'development', CLIENT_ID: id })).toThrow();
  });
});

describe('nomInstance', () => {
  it('concatène client et environnement', () => {
    expect(nomInstance({ clientId: 'clientb', clientNom: 'Client B', environnement: 'test' })).toBe(
      'clientb-test',
    );
  });
});
