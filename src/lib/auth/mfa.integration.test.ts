import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../db';
import { LimiteurTentatives } from './limitation';
import {
  confirmerActivation,
  demarrerActivation,
  desactiverMfa,
  ErreurMfa,
  verifierSecondFacteur,
} from './mfa';
import { chargerActeur } from './service';
import { codeTotp, pasCourant } from './totp';

// Nécessite une base PostgreSQL migrée (pnpm test:integration).
describe('double facteur en base', () => {
  const db = getDb();
  const S = 'secret-de-test-de-plus-de-trente-deux-caracteres';
  const s = Date.now();
  let id = '';
  let secret = '';
  let codes: string[] = [];
  const maintenant = Date.now();
  const limiteur = new LimiteurTentatives();

  beforeAll(async () => {
    id = (
      await db.utilisateur.create({
        data: {
          email: `test-mfa-${s}@exemple.fr`,
          nom: 'T',
          prenom: 'T',
          motDePasseHash: 'x',
          roleGlobal: 'SIEGE_QUALITE',
        },
      })
    ).id;
  });
  afterAll(async () => {
    await db.journalActivite.deleteMany({ where: { entiteId: id } });
    await db.utilisateur.deleteMany({ where: { id } });
    await db.$disconnect();
  });

  it('active avec un bon code, génère 8 codes de secours et révoque les sessions', async () => {
    secret = (await demarrerActivation(db, S, id)).secret;
    const brut = await db.utilisateur.findUniqueOrThrow({ where: { id } });
    expect(brut.mfaSecret).not.toContain(secret);
    await expect(
      confirmerActivation(db, limiteur, S, id, '000000', maintenant),
    ).rejects.toBeInstanceOf(ErreurMfa);
    const pas = pasCourant(maintenant);
    codes = await confirmerActivation(db, limiteur, S, id, codeTotp(secret, pas), maintenant);
    expect(codes).toHaveLength(8);
    const apres = await db.utilisateur.findUniqueOrThrow({ where: { id } });
    expect(apres.mfaActifLe).not.toBeNull();
    expect(apres.versionJeton).toBe(brut.versionJeton + 1);
    expect(apres.mfaCodesSecours.join()).not.toContain(codes[0]!.replace('-', ''));
    expect((await chargerActeur(db, id, apres.versionJeton))?.mfaActif).toBe(true);
  });

  it('refuse le rejeu du même code, accepte le suivant', async () => {
    const pas = pasCourant(maintenant);
    expect(
      await verifierSecondFacteur(db, limiteur, S, id, codeTotp(secret, pas), maintenant),
    ).toBe('CODE_INVALIDE');
    expect(
      await verifierSecondFacteur(
        db,
        limiteur,
        S,
        id,
        codeTotp(secret, pas + 1),
        maintenant + 30_000,
      ),
    ).toBe('OK');
  });

  it('accepte un code de secours une seule fois', async () => {
    expect(await verifierSecondFacteur(db, limiteur, S, id, codes[0]!, maintenant)).toBe('OK');
    expect(await verifierSecondFacteur(db, limiteur, S, id, codes[0]!, maintenant)).toBe(
      'CODE_INVALIDE',
    );
    expect(
      (await db.utilisateur.findUniqueOrThrow({ where: { id } })).mfaCodesSecours,
    ).toHaveLength(7);
  });

  it('bloque après 5 échecs', async () => {
    const l = new LimiteurTentatives();
    for (let i = 0; i < 5; i++) await verifierSecondFacteur(db, l, S, id, '111111', maintenant);
    expect(await verifierSecondFacteur(db, l, S, id, codes[1]!, maintenant)).toBe(
      'TROP_DE_TENTATIVES',
    );
  });

  it('se réinitialise et révoque les sessions', async () => {
    const avant = await db.utilisateur.findUniqueOrThrow({ where: { id } });
    await desactiverMfa(db, id, null);
    const apres = await db.utilisateur.findUniqueOrThrow({ where: { id } });
    expect([apres.mfaSecret, apres.mfaActifLe, apres.mfaCodesSecours]).toEqual([null, null, []]);
    expect(apres.versionJeton).toBe(avant.versionJeton + 1);
  });
});
