import { describe, expect, it } from 'vitest';
import { depuisUrlSmtp, entetes, validerMessagerie } from './messagerie';

const base = {
  hote: 'smtp.exemple.fr',
  port: 587,
  chiffrement: 'STARTTLS',
  identifiant: 'cockpit',
  adresseExpediteur: 'no-reply@exemple.fr',
  nomExpediteur: 'Cockpit NF518',
  adresseReponse: '',
};

describe('validerMessagerie', () => {
  it('accepte des réglages valides et normalise une réponse vide en null', () => {
    expect(validerMessagerie(base).adresseReponse).toBeNull();
  });
  it('refuse un retour à la ligne dans le nom d’expéditeur', () => {
    expect(() => validerMessagerie({ ...base, nomExpediteur: 'Cockpit\r\nBcc: x@y.fr' })).toThrow(
      /retour à la ligne/,
    );
  });
  it('refuse une adresse de réponse mal formée', () => {
    expect(() => validerMessagerie({ ...base, adresseReponse: 'pas-une-adresse' })).toThrow(
      /Adresse de réponse/,
    );
  });
  it('refuse un retour à la ligne dans les adresses', () => {
    expect(() =>
      validerMessagerie({ ...base, adresseExpediteur: 'a@b.fr\nBcc: x@y.fr' }),
    ).toThrow();
  });
  it('port hors 1–65535 refusé', () => {
    expect(() => validerMessagerie({ ...base, port: 0 })).toThrow(/1 et 65535/);
    expect(() => validerMessagerie({ ...base, port: 70000 })).toThrow(/1 et 65535/);
  });
});

describe('entetes', () => {
  it('avec et sans Reply-To', () => {
    const sans = entetes(validerMessagerie(base));
    expect(sans).toEqual({ from: '"Cockpit NF518" <no-reply@exemple.fr>', replyTo: null });
    const avec = entetes(validerMessagerie({ ...base, adresseReponse: 'aide@exemple.fr' }));
    expect(avec.replyTo).toBe('aide@exemple.fr');
  });
  it('échappe les guillemets du nom', () => {
    const e = entetes(validerMessagerie({ ...base, nomExpediteur: 'Le "Cockpit"' }));
    expect(e.from).toBe('"Le \\"Cockpit\\"" <no-reply@exemple.fr>');
  });
});

describe('depuisUrlSmtp', () => {
  it('lit hôte, port, chiffrement (smtps → TLS) et identifiant, sans le mot de passe', () => {
    const r = depuisUrlSmtp(
      'smtps://cockpit%40exemple.fr:s3cret@smtp.exemple.fr:465',
      'Cockpit <no-reply@exemple.fr>',
    );
    expect(r).toMatchObject({
      hote: 'smtp.exemple.fr',
      port: 465,
      chiffrement: 'TLS',
      identifiant: 'cockpit@exemple.fr',
      adresseExpediteur: 'no-reply@exemple.fr',
      nomExpediteur: 'Cockpit',
    });
    expect(JSON.stringify(r)).not.toContain('s3cret');
  });
  it('smtp:// avec adresse seule', () => {
    const r = depuisUrlSmtp('smtp://u:p@h.fr:587', 'a@b.fr');
    expect(r.chiffrement).toBe('STARTTLS');
    expect(r.adresseExpediteur).toBe('a@b.fr');
  });
});
