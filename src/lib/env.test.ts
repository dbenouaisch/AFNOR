import { describe, expect, it } from 'vitest';
import { parseEnv } from './env';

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
