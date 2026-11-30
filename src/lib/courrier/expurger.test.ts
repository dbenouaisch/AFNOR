import { describe, expect, it } from 'vitest';
import { expurger } from './expurger';

describe('expurger', () => {
  it('retire les formes clair, base64 et URL du mot de passe', () => {
    const p = 'p@ss mot/9';
    const m = `a ${p} b ${Buffer.from(p).toString('base64')} c ${encodeURIComponent(p)}`;
    const r = expurger(m, p);
    expect(r).toBe('a *** b *** c ***');
  });
  it('sans mot de passe, renvoie le message tel quel', () => {
    expect(expurger('x', null)).toBe('x');
  });
});
