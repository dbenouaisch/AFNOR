import { describe, expect, it } from 'vitest';
import { enTetesLecture, origineValide } from './http';

describe('en-têtes de lecture', () => {
  it('pose les protections de la SPEC 6.5', () => {
    const h = enTetesLecture('view', 'certificat.pdf', 'application/pdf', 10);
    expect(h.get('content-disposition')).toMatch(/^inline;/);
    expect(h.get('x-content-type-options')).toBe('nosniff');
    expect(h.get('content-security-policy')).toBe('sandbox');
    expect(h.get('cache-control')).toBe('private, no-store');
    expect(
      enTetesLecture('download', 'a.pdf', 'application/pdf', 1).get('content-disposition'),
    ).toMatch(/^attachment;/);
  });

  it('neutralise un nom de fichier piégé dans l’en-tête', () => {
    const h = enTetesLecture(
      'download',
      'a"; filename=evil.exe\r\nX: y é.pdf',
      'application/pdf',
      1,
    );
    const v = h.get('content-disposition')!;
    expect(v).not.toMatch(/[\r\n]/);
    expect(v.match(/filename="([^"]*)"/)?.[1]).not.toContain('"');
    expect(v).toContain("filename*=UTF-8''");
  });
});

describe('origine des requêtes qui écrivent', () => {
  const r = (origin: string | null, host = 'cockpit.exemple.fr') =>
    new Request('https://cockpit.exemple.fr/x', {
      method: 'POST',
      headers: { ...(origin ? { origin } : {}), host },
    });
  it('accepte la même origine et l’absence d’en-tête, refuse une autre origine', () => {
    expect(origineValide(r('https://cockpit.exemple.fr'))).toBe(true);
    expect(origineValide(r(null))).toBe(true);
    expect(origineValide(r('https://pirate.example'))).toBe(false);
    expect(origineValide(r('pas une url'))).toBe(false);
  });
});
