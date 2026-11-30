import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demarrerActivation } from './mfa';
import { emetteurMfa, parseIdentite, titreApplication } from '../instance';
import { chiffrer, dechiffrer } from './chiffrement';
import { creerJeton, lireJeton } from './jeton';
import { creerJetonAttenteMfa, lireJetonAttenteMfa } from './jeton-mfa';
import { mfaManquante, mfaObligatoire } from './mfa-regle';
import {
  codeTotp,
  decoderBase32,
  encoderBase32,
  genererSecretTotp,
  pasCourant,
  verifierTotp,
} from './totp';

// Vecteur de test de la RFC 6238 : secret ASCII « 12345678901234567890 ».
const SECRET_RFC = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

describe('TOTP', () => {
  it('encode et décode en base32', () => {
    expect(encoderBase32(Buffer.from('12345678901234567890'))).toBe(SECRET_RFC);
    expect(decoderBase32(SECRET_RFC).toString()).toBe('12345678901234567890');
  });
  it('donne les codes de la RFC 6238 (6 derniers chiffres)', () => {
    expect(codeTotp(SECRET_RFC, Math.floor(59 / 30))).toBe('287082');
    expect(codeTotp(SECRET_RFC, Math.floor(1111111109 / 30))).toBe('081804');
    expect(codeTotp(SECRET_RFC, Math.floor(20000000000 / 30))).toBe('353130');
  });
  it('accepte un pas de décalage, refuse au-delà et refuse le rejeu', () => {
    const t = 1_700_000_000_000;
    const pas = pasCourant(t);
    const code = codeTotp(SECRET_RFC, pas);
    expect(verifierTotp(SECRET_RFC, code, t)).toBe(pas);
    expect(verifierTotp(SECRET_RFC, code, t + 30_000)).toBe(pas);
    expect(verifierTotp(SECRET_RFC, code, t + 90_000)).toBeNull();
    expect(verifierTotp(SECRET_RFC, code, t, pas)).toBeNull();
  });
  it('refuse un code mal formé', () => {
    expect(verifierTotp(SECRET_RFC, '12345', 0)).toBeNull();
    expect(verifierTotp(SECRET_RFC, 'abcdef', 0)).toBeNull();
  });
  it('génère des secrets de 32 caractères base32', () => {
    expect(genererSecretTotp()).toMatch(/^[A-Z2-7]{32}$/);
  });
});

describe('chiffrement du secret', () => {
  const S = 'secret-de-test-de-plus-de-trente-deux-caracteres';
  it('se déchiffre avec la bonne clé seulement', () => {
    const c = chiffrer('JBSWY3DPEHPK3PXP', S);
    expect(c).not.toContain('JBSWY3DP');
    expect(dechiffrer(c, S)).toBe('JBSWY3DPEHPK3PXP');
    expect(() => dechiffrer(c, S + 'x')).toThrow();
  });
  it('produit un chiffré différent à chaque fois', () => {
    expect(chiffrer('a', S)).not.toBe(chiffrer('a', S));
  });
});

describe('jeton d’attente du second facteur', () => {
  const S = 'secret-de-test-de-plus-de-trente-deux-caracteres';
  it('ne peut pas servir de session, et inversement', async () => {
    const attente = await creerJetonAttenteMfa('u1', S);
    expect(await lireJetonAttenteMfa(attente, S)).toBe('u1');
    expect(await lireJeton(attente, S)).toBeNull();
    const session = await creerJeton({ sub: 'u1', v: 0 }, S);
    expect(await lireJetonAttenteMfa(session, S)).toBeNull();
  });
  it('expire après 5 minutes', async () => {
    const t = new Date('2026-11-28T10:00:00Z');
    const j = await creerJetonAttenteMfa('u1', S, t);
    expect(await lireJetonAttenteMfa(j, S, new Date(t.getTime() + 4 * 60_000))).toBe('u1');
    expect(await lireJetonAttenteMfa(j, S, new Date(t.getTime() + 6 * 60_000))).toBeNull();
  });
});

describe('obligation du double facteur', () => {
  // Le .env de développement peut contenir MFA_OBLIGATOIRE=0 : le test ne doit pas en dépendre.
  beforeEach(() => vi.stubEnv('MFA_OBLIGATOIRE', ''));
  afterEach(() => vi.unstubAllEnvs());
  it('peut être levée en développement, jamais en production', () => {
    vi.stubEnv('MFA_OBLIGATOIRE', '0');
    vi.stubEnv('NODE_ENV', 'development');
    expect(mfaObligatoire('ADMIN')).toBe(false);
    vi.stubEnv('NODE_ENV', 'production');
    expect(mfaObligatoire('ADMIN')).toBe(true);
  });
  it('concerne l’administrateur et le siège qualité seulement', () => {
    expect(mfaObligatoire('ADMIN')).toBe(true);
    expect(mfaObligatoire('SIEGE_QUALITE')).toBe(true);
    expect(mfaObligatoire('CONTROLEUR')).toBe(false);
    expect(mfaObligatoire(null)).toBe(false);
  });
  it('bloque un rôle concerné sans double facteur actif', () => {
    expect(mfaManquante({ roleGlobal: 'ADMIN', mfaActif: false })).toBe(true);
    expect(mfaManquante({ roleGlobal: 'ADMIN', mfaActif: true })).toBe(false);
    expect(mfaManquante({ roleGlobal: 'CONTROLEUR', mfaActif: false })).toBe(false);
  });
});

describe('émetteur du double facteur', () => {
  it('l’URL otpauth contient l’émetteur du client', async () => {
    const db = {
      utilisateur: {
        findUniqueOrThrow: async () => ({ id: 'u1', email: 'a@b.fr', mfaActifLe: null }),
        update: async () => ({}),
      },
    } as never;
    const emetteur = emetteurMfa(parseIdentite({ CLIENT_NOM: 'Client B', ENVIRONNEMENT: 'test' }));
    expect(emetteur).toBe('Client B Qualité (test)');
    const r = await demarrerActivation(db, 'secret-app-assez-long-0123456789', 'u1', emetteur);
    expect(r.uri).toContain(encodeURIComponent('Client B Qualité (test)'));
    expect(titreApplication(parseIdentite({ CLIENT_NOM: 'Client B' }))).toBe('Client B · Qualité');
  });
});
