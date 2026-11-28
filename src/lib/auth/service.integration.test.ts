import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../db';
import { LimiteurTentatives } from './limitation';
import { hacherMotDePasse } from './mot-de-passe';
import { authentifier, chargerActeur, revoquerSessions } from './service';

// Nécessite une base PostgreSQL migrée (pnpm test:integration).
describe('authentification en base', () => {
  const db = getDb();
  const email = `test-auth-${Date.now()}@exemple.fr`;
  let id = '';

  beforeAll(async () => {
    const u = await db.utilisateur.create({
      data: {
        email,
        nom: 'Test',
        prenom: 'Auth',
        motDePasseHash: await hacherMotDePasse('mot-de-passe-de-test'),
        roleGlobal: 'SIEGE_QUALITE',
      },
    });
    id = u.id;
  });

  afterAll(async () => {
    await db.utilisateur.deleteMany({ where: { email } });
    await db.$disconnect();
  });

  it('accepte les bons identifiants quelle que soit la casse de l’e-mail', async () => {
    const r = await authentifier(db, new LimiteurTentatives(), {
      email: email.toUpperCase(),
      motDePasse: 'mot-de-passe-de-test',
    });
    expect(r).toEqual({ ok: true, utilisateurId: id, versionJeton: 0 });
    const u = await db.utilisateur.findUnique({ where: { id } });
    expect(u?.derniereConnexion).not.toBeNull();
  });

  it('donne la même réponse pour un compte inconnu et un mauvais mot de passe', async () => {
    const l = new LimiteurTentatives();
    const faux = await authentifier(db, l, { email, motDePasse: 'mauvais-mot-de-passe' });
    const inconnu = await authentifier(db, l, {
      email: 'personne@exemple.fr',
      motDePasse: 'mauvais-mot-de-passe',
    });
    expect(faux).toEqual({ ok: false, raison: 'IDENTIFIANTS_INVALIDES' });
    expect(inconnu).toEqual(faux);
  });

  it('bloque après 5 échecs, même avec le bon mot de passe', async () => {
    const l = new LimiteurTentatives();
    for (let i = 0; i < 5; i++) {
      await authentifier(db, l, { email, motDePasse: 'mauvais-mot-de-passe' });
    }
    const r = await authentifier(db, l, { email, motDePasse: 'mot-de-passe-de-test' });
    expect(r).toEqual({ ok: false, raison: 'TROP_DE_TENTATIVES' });
  });

  it('journalise les connexions sans le mot de passe', async () => {
    const lignes = await db.journalActivite.findMany({ where: { utilisateurId: id } });
    expect(lignes.length).toBeGreaterThan(0);
    expect(JSON.stringify(lignes)).not.toContain('mot-de-passe-de-test');
  });

  it('charge l’acteur, puis le refuse après révocation ou désactivation', async () => {
    expect((await chargerActeur(db, id, 0))?.roleGlobal).toBe('SIEGE_QUALITE');
    await revoquerSessions(db, id);
    expect(await chargerActeur(db, id, 0)).toBeNull();
    expect(await chargerActeur(db, id, 1)).not.toBeNull();
    await db.utilisateur.update({ where: { id }, data: { actif: false } });
    expect(await chargerActeur(db, id, 1)).toBeNull();
    const r = await authentifier(db, new LimiteurTentatives(), {
      email,
      motDePasse: 'mot-de-passe-de-test',
    });
    expect(r).toEqual({ ok: false, raison: 'IDENTIFIANTS_INVALIDES' });
  });
});
