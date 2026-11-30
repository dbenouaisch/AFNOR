import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../db';
import { ecrireReglage, effacerReglage, lireReglage } from './depot';

// Nécessite une base PostgreSQL migrée (pnpm test:integration).
// La table n'a que deux clés possibles : on sauvegarde puis restaure la ligne « dropbox ».
describe('dépôt des réglages', () => {
  const db = getDb();
  const secretSession = process.env.SESSION_SECRET;
  const acteurId = randomUUID();
  let sauvegarde: Awaited<ReturnType<typeof db.reglage.findUnique>> = null;

  beforeAll(async () => {
    sauvegarde = await db.reglage.findUnique({ where: { cle: 'dropbox' } });
  });

  afterEach(() => {
    if (secretSession === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = secretSession;
  });

  afterAll(async () => {
    await db.reglage.deleteMany({ where: { cle: 'dropbox' } });
    if (sauvegarde) {
      const { valeur, ...reste } = sauvegarde;
      await db.reglage.create({ data: { ...reste, valeur: valeur ?? {} } });
    }
  });

  it('écrit puis relit valeur et secret', async () => {
    await ecrireReglage(db, 'dropbox', { dossier: '/NF518' }, 'jeton-123', acteurId);
    const l = await lireReglage<{ dossier: string }>(db, 'dropbox');
    expect(l.etat).toBe('present');
    if (l.etat !== 'present') return;
    expect(l.valeur).toEqual({ dossier: '/NF518' });
    expect(l.secret).toBe('jeton-123');
    expect(l.modifieLe).toBeInstanceOf(Date);
    const ligne = await db.reglage.findUnique({ where: { cle: 'dropbox' } });
    expect(ligne?.modifiePar).toBe(acteurId);
  });

  it('secret absent de la ligne en clair', async () => {
    await ecrireReglage(db, 'dropbox', { dossier: '/NF518' }, 'jeton-tres-secret', acteurId);
    const ligne = await db.reglage.findUnique({ where: { cle: 'dropbox' } });
    expect(ligne?.secretChiffre).toBeTruthy();
    expect(ligne?.secretChiffre).not.toContain('jeton-tres-secret');
    expect(JSON.stringify(ligne?.valeur)).not.toContain('jeton-tres-secret');
  });

  it("undefined conserve le secret, null l'efface", async () => {
    await ecrireReglage(db, 'dropbox', { dossier: '/a' }, 'garde-moi', acteurId);
    await ecrireReglage(db, 'dropbox', { dossier: '/b' }, undefined, acteurId);
    let l = await lireReglage<{ dossier: string }>(db, 'dropbox');
    expect(l.etat === 'present' && l.valeur.dossier).toBe('/b');
    expect(l.etat === 'present' && l.secret).toBe('garde-moi');

    await ecrireReglage(db, 'dropbox', { dossier: '/c' }, null, acteurId);
    l = await lireReglage<{ dossier: string }>(db, 'dropbox');
    expect(l.etat).toBe('present');
    expect(l.etat === 'present' && l.secret).toBeNull();
    const ligne = await db.reglage.findUnique({ where: { cle: 'dropbox' } });
    expect(ligne?.secretChiffre).toBeNull();
  });

  it("un secret indéchiffrable donne l'état a_redefinir", async () => {
    process.env.SESSION_SECRET = 'a'.repeat(48);
    await ecrireReglage(db, 'dropbox', { dossier: '/x' }, 'ancien-jeton', acteurId);
    process.env.SESSION_SECRET = 'b'.repeat(48);
    const l = await lireReglage<{ dossier: string }>(db, 'dropbox');
    expect(l.etat).toBe('a_redefinir');
    if (l.etat !== 'a_redefinir') return;
    expect(l.valeur).toEqual({ dossier: '/x' });
    expect(l.modifieLe).toBeInstanceOf(Date);
    expect(l).not.toHaveProperty('secret');
  });

  it("SESSION_SECRET absent : lireReglage échoue (erreur d'environnement), pas a_redefinir", async () => {
    await ecrireReglage(db, 'dropbox', { dossier: '/x' }, 'jeton', acteurId);
    delete process.env.SESSION_SECRET;
    await expect(lireReglage(db, 'dropbox')).rejects.toThrow(/SESSION_SECRET/);
  });

  it('effacerReglage → absent', async () => {
    await ecrireReglage(db, 'dropbox', { dossier: '/x' }, 'j', acteurId);
    await effacerReglage(db, 'dropbox');
    expect(await lireReglage(db, 'dropbox')).toEqual({ etat: 'absent' });
    await expect(effacerReglage(db, 'dropbox')).resolves.toBeUndefined();
  });
});
