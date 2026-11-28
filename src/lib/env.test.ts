import { describe, expect, it } from 'vitest';
import { parseEnv, parseSessionSecret } from './env';

describe('parseEnv', () => {
  it('accepte une configuration valide', () => {
    const env = parseEnv({ DATABASE_URL: 'postgresql://u:p@localhost:5433/cockpit' });
    expect(env.DATABASE_URL).toContain('localhost');
    expect(env.NODE_ENV).toBe('development');
  });

  it("refuse l'absence de DATABASE_URL", () => {
    expect(() => parseEnv({})).toThrow(/DATABASE_URL/);
  });

  it("refuse une URL qui n'est pas PostgreSQL", () => {
    expect(() => parseEnv({ DATABASE_URL: 'mysql://u:p@localhost/db' })).toThrow(/DATABASE_URL/);
  });
});

describe('parseSessionSecret', () => {
  it('accepte un secret de 32 caractères ou plus', () => {
    expect(parseSessionSecret({ SESSION_SECRET: 'x'.repeat(32) })).toHaveLength(32);
  });

  it('refuse un secret absent ou trop court', () => {
    expect(() => parseSessionSecret({})).toThrow(/SESSION_SECRET/);
    expect(() => parseSessionSecret({ SESSION_SECRET: 'court' })).toThrow(/SESSION_SECRET/);
  });
});
