import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../db';
import type { Acteur } from '../droits';
import { getCourrier } from '../courrier';
import { remplacerFabriqueSmtp, type ConfigSmtp } from '../courrier/resolution';
import { CourrierMemoire } from '../courrier/memoire';
import {
  enregistrerMessagerie,
  envoyerTest,
  lireEtatMessagerie,
  revenirMessagerieServeur,
} from './messagerie';

// Nécessite une base PostgreSQL migrée (pnpm test:integration). La ligne « messagerie » est sauvegardée puis restaurée.
describe('réglages de messagerie en base', () => {
  const db = getDb();
  const s = Date.now();
  const mdp = 'mot-de-passe-smtp-tres-secret';
  let acteur: Acteur;
  let emailActeur = '';
  let sauvegarde: Awaited<ReturnType<typeof db.reglage.findUnique>> = null;
  const base = {
    hote: 'smtp.exemple.fr',
    port: 587,
    chiffrement: 'STARTTLS',
    identifiant: 'cockpit',
    adresseExpediteur: 'no-reply@exemple.fr',
    nomExpediteur: 'Cockpit NF518',
    adresseReponse: 'aide@exemple.fr',
  };
  const env = { u: process.env.MAIL_SMTP_URL, e: process.env.MAIL_EXPEDITEUR };

  beforeAll(async () => {
    sauvegarde = await db.reglage.findUnique({ where: { cle: 'messagerie' } });
    await db.reglage.deleteMany({ where: { cle: 'messagerie' } });
    emailActeur = `test-msg-${s}@exemple.fr`;
    const u = await db.utilisateur.create({
      data: { email: emailActeur, nom: 'A', prenom: 'A', motDePasseHash: 'x', roleGlobal: 'ADMIN' },
    });
    acteur = { id: u.id, actif: true, roleGlobal: 'ADMIN', affectations: [] };
  });

  afterEach(() => {
    remplacerFabriqueSmtp();
    if (env.u === undefined) delete process.env.MAIL_SMTP_URL;
    else process.env.MAIL_SMTP_URL = env.u;
    if (env.e === undefined) delete process.env.MAIL_EXPEDITEUR;
    else process.env.MAIL_EXPEDITEUR = env.e;
  });

  afterAll(async () => {
    await db.journalActivite.deleteMany({ where: { utilisateurId: acteur.id } });
    await db.reglage.deleteMany({ where: { cle: 'messagerie' } });
    if (sauvegarde) {
      const { valeur, ...reste } = sauvegarde;
      await db.reglage.create({ data: { ...reste, valeur: valeur ?? {} } });
    }
    await db.utilisateur.delete({ where: { id: acteur.id } });
  });

  it('enregistrer puis getCourrier envoie avec From et Reply-To réglés', async () => {
    const memoire = new CourrierMemoire();
    const vus: ConfigSmtp[] = [];
    remplacerFabriqueSmtp((c) => {
      vus.push(c);
      return memoire;
    });
    await enregistrerMessagerie(db, acteur, base, mdp);
    await getCourrier().envoyer({ a: 'x@y.fr', objet: 'o', texte: 't', html: '<p>t</p>' });
    expect(memoire.envoyes).toHaveLength(1);
    expect(vus[0]).toMatchObject({
      from: '"Cockpit NF518" <no-reply@exemple.fr>',
      replyTo: 'aide@exemple.fr',
      transport: { host: 'smtp.exemple.fr', port: 587, auth: { user: 'cockpit', pass: mdp } },
    });
    const etat = await lireEtatMessagerie(db);
    expect(etat).toMatchObject({ source: 'base', motDePasseDefini: true, aRedefinir: false });
    expect(JSON.stringify(etat)).not.toContain(mdp);
  });

  it('le journal ne contient pas le mot de passe et liste les champs modifiés', async () => {
    await enregistrerMessagerie(db, acteur, { ...base, nomExpediteur: 'Autre nom' }, undefined);
    const lignes = await db.journalActivite.findMany({ where: { utilisateurId: acteur.id } });
    expect(lignes.length).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(lignes)).not.toContain(mdp);
    const derniere = lignes.sort((a, b) => b.le.getTime() - a.le.getTime())[0]!;
    expect(derniere.apres).toEqual({ champs: ['nomExpediteur'] });
  });

  it('le test refuse de réutiliser le mot de passe pour un autre hôte', async () => {
    const vus: ConfigSmtp[] = [];
    const creer = (c: ConfigSmtp) => {
      vus.push(c);
      return new CourrierMemoire();
    };
    const autre = await envoyerTest(
      db,
      acteur,
      { ...base, hote: 'autre.exemple.fr' },
      undefined,
      creer,
    );
    expect(autre.ok).toBe(false);
    expect(vus).toHaveLength(0);
    // Même connexion : le mot de passe enregistré est réutilisé, le message part à l'acteur.
    const meme = await envoyerTest(
      db,
      acteur,
      { ...base, nomExpediteur: 'Test' },
      undefined,
      creer,
    );
    expect(meme).toEqual({ ok: true });
    expect(vus[0]!.transport).toMatchObject({ auth: { pass: mdp } });
  });

  it('le test n’expose pas le mot de passe dans l’erreur', async () => {
    const r = await envoyerTest(db, acteur, base, 'nouveau-secret-xyz', () => ({
      envoyer: async () => {
        throw new Error('535 mauvais nouveau-secret-xyz');
      },
    }));
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain('nouveau-secret-xyz');
  });

  it('réglage en base défaillant : l’envoi échoue, pas de repli sur instance.env', async () => {
    process.env.MAIL_SMTP_URL = 'smtp://u:p@serveur-env.fr:587';
    process.env.MAIL_EXPEDITEUR = 'env@exemple.fr';
    await db.reglage.update({ where: { cle: 'messagerie' }, data: { secretChiffre: 'illisible' } });
    remplacerFabriqueSmtp(() => {
      throw new Error('ne doit pas être appelée');
    });
    await expect(
      getCourrier().envoyer({ a: 'x@y.fr', objet: 'o', texte: 't', html: 'h' }),
    ).rejects.toThrow(/saisi à nouveau/);
    // Valeur invalide : même refus.
    await db.reglage.update({
      where: { cle: 'messagerie' },
      data: { valeur: { hote: '' }, secretChiffre: null },
    });
    await expect(
      getCourrier().envoyer({ a: 'x@y.fr', objet: 'o', texte: 't', html: 'h' }),
    ).rejects.toThrow(/invalides/);
  });

  it('ancienne valeur invalide + nouvel hôte sans mot de passe : le mot de passe est effacé', async () => {
    await enregistrerMessagerie(db, acteur, base, mdp);
    await db.reglage.update({ where: { cle: 'messagerie' }, data: { valeur: { hote: '' } } });
    await enregistrerMessagerie(
      db,
      acteur,
      { ...base, hote: 'nouveau.exemple.fr', identifiant: '' },
      undefined,
    );
    const ligne = await db.reglage.findUnique({ where: { cle: 'messagerie' } });
    expect(ligne?.secretChiffre).toBeNull();
  });

  it('identifiant sans mot de passe stocké : enregistrement refusé, rien n’est modifié', async () => {
    await db.reglage.deleteMany({ where: { cle: 'messagerie' } });
    // Premier enregistrement (par exemple réglages repris de MAIL_SMTP_URL) sans saisir le mot de passe.
    await expect(enregistrerMessagerie(db, acteur, base, undefined)).rejects.toThrow(
      /Mot de passe obligatoire/,
    );
    expect(await db.reglage.findUnique({ where: { cle: 'messagerie' } })).toBeNull();
    // Mot de passe effacé par un changement de connexion : refusé aussi, l'ancien reste en place.
    await enregistrerMessagerie(db, acteur, base, mdp);
    const avant = await db.reglage.findUnique({ where: { cle: 'messagerie' } });
    await expect(
      enregistrerMessagerie(db, acteur, { ...base, hote: 'autre.exemple.fr' }, ''),
    ).rejects.toThrow(/Mot de passe obligatoire/);
    const apres = await db.reglage.findUnique({ where: { cle: 'messagerie' } });
    expect(apres?.secretChiffre).toBe(avant?.secretChiffre);
    expect(apres?.valeur).toMatchObject({ hote: base.hote });
  });

  it('secret indéchiffrable : enregistrer avec identifiant exige de le ressaisir', async () => {
    await enregistrerMessagerie(db, acteur, base, mdp);
    await db.reglage.update({ where: { cle: 'messagerie' }, data: { secretChiffre: 'abimé' } });
    await expect(enregistrerMessagerie(db, acteur, base, undefined)).rejects.toThrow(
      /Mot de passe obligatoire/,
    );
    await enregistrerMessagerie(db, acteur, base, 'nouveau-mdp');
    expect(await lireEtatMessagerie(db)).toMatchObject({
      motDePasseDefini: true,
      aRedefinir: false,
    });
  });

  it('secret indéchiffrable sans identifiant ni nouveau mot de passe : le secret est effacé', async () => {
    await enregistrerMessagerie(db, acteur, { ...base, identifiant: '' }, mdp);
    await db.reglage.update({ where: { cle: 'messagerie' }, data: { secretChiffre: 'abimé' } });
    expect(await lireEtatMessagerie(db)).toMatchObject({ aRedefinir: true });
    await enregistrerMessagerie(db, acteur, { ...base, identifiant: '' }, undefined);
    const ligne = await db.reglage.findUnique({ where: { cle: 'messagerie' } });
    expect(ligne?.secretChiffre).toBeNull();
    expect(await lireEtatMessagerie(db)).toMatchObject({
      motDePasseDefini: false,
      aRedefinir: false,
    });
  });

  it('changer le chiffrement exige de ressaisir le mot de passe', async () => {
    await enregistrerMessagerie(db, acteur, base, mdp);
    const r = await envoyerTest(db, acteur, { ...base, chiffrement: 'TLS' }, undefined, () => {
      throw new Error('ne doit pas être appelée');
    });
    expect(r).toMatchObject({ ok: false });
    expect(r.ok === false && r.erreur).toMatch(/Saisissez le mot de passe/);
  });

  it('enregistrer avec un autre chiffrement sans mot de passe efface le mot de passe', async () => {
    await enregistrerMessagerie(db, acteur, { ...base, identifiant: '' }, mdp);
    await enregistrerMessagerie(
      db,
      acteur,
      { ...base, identifiant: '', chiffrement: 'TLS' },
      undefined,
    );
    const ligne = await db.reglage.findUnique({ where: { cle: 'messagerie' } });
    expect(ligne?.secretChiffre).toBeNull();
  });

  it('revenir au serveur : la ligne disparaît et instance.env reprend la main', async () => {
    process.env.MAIL_SMTP_URL = 'smtps://u:pw-env@serveur-env.fr';
    process.env.MAIL_EXPEDITEUR = 'Env <env@exemple.fr>';
    await revenirMessagerieServeur(db, acteur);
    const etat = await lireEtatMessagerie(db);
    expect(etat.source).toBe('serveur');
    expect(etat.reglages).toMatchObject({ hote: 'serveur-env.fr', chiffrement: 'TLS' });
    expect(JSON.stringify(etat)).not.toContain('pw-env');
    expect(etat.motDePasseDefini).toBe(true);
  });

  it('refuse un acteur sans droit', async () => {
    const lecteur: Acteur = { id: randomUUID(), actif: true, affectations: [] };
    await expect(enregistrerMessagerie(db, lecteur, base, mdp)).rejects.toThrow(/droit/);
  });
});
