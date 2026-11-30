import { createHash } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '../db';
import type { Acteur } from '../droits';
import {
  espaceStockage,
  getStockage,
  ObjetIntrouvable,
  invaliderStockage,
  remplacerFabriqueStockage,
  StockageInactif,
} from '../stockage';
import { racineEspace } from '../stockage/cles';
import { DropboxStorageService } from '../stockage/dropbox';
import { InMemoryStorageService } from '../stockage/memoire';
import type { StorageService } from '../stockage/types';
import { TACHES } from '../taches/service';
import { verifierStockage } from '../../../scripts/verifier-stockage';
import { viderInstallation } from '../../../scripts/vider-stockage';
import { ecrireReglage, lireReglage } from './depot';
import {
  deconnecterDropbox,
  enregistrerConnexionDropbox,
  espaceEffectif,
  lireEtatDropbox,
  modifierDropbox,
  type ReglagesDropbox,
  revenirDropboxServeur,
  stockageUtilise,
  testerDropbox,
} from './dropbox';

// Nécessite une base PostgreSQL migrée (pnpm test:integration). La ligne « dropbox » est sauvegardée puis restaurée.
describe('réglages Dropbox en base', () => {
  const db = getDb();
  const s = Date.now();
  const jeton = 'jeton-dropbox-tres-secret-a';
  let acteur: Acteur;
  let sauvegarde: Awaited<ReturnType<typeof db.reglage.findUnique>> = null;
  const ids = { societe: '', region: '', centre: '', import: '' };
  const env = {
    k: process.env.DROPBOX_APP_KEY,
    c: process.env.DROPBOX_APP_SECRET,
    r: process.env.DROPBOX_REFRESH_TOKEN,
  };
  const base: ReglagesDropbox = {
    accountId: 'dbid:compte-a',
    compteEmail: 'compte-a@exemple.fr',
    sousDossier: '',
    actif: true,
    dernierTest: null,
  };
  let memoire: InMemoryStorageService;
  let jetonsVus: (string | null)[];

  const contenu = Buffer.from('preuve');
  const meta = {
    size: contenu.length,
    contentType: 'text/plain',
    sha256: createHash('sha256').update(contenu).digest('hex'),
  };

  beforeAll(async () => {
    sauvegarde = await db.reglage.findUnique({ where: { cle: 'dropbox' } });
    await db.reglage.deleteMany({ where: { cle: 'dropbox' } });
    const u = await db.utilisateur.create({
      data: {
        email: `test-dbx-${s}@exemple.fr`,
        nom: 'A',
        prenom: 'A',
        motDePasseHash: 'x',
        roleGlobal: 'ADMIN',
      },
    });
    acteur = { id: u.id, actif: true, roleGlobal: 'ADMIN', affectations: [] };
    // Un import avec fichier : le stockage est « utilisé », les changements de compte sont verrouillés.
    ids.region = (await db.region.create({ data: { nom: `Test-${s}-r` } })).id;
    ids.societe = (
      await db.societe.create({ data: { nom: `Test-${s}-s`, type: 'FRANCHISEE' } })
    ).id;
    ids.centre = (
      await db.centre.create({
        data: {
          nom: `Test-${s}-c`,
          ville: 'Metz',
          departement: '57',
          type: 'FRANCHISE',
          societeId: ids.societe,
          regionId: ids.region,
        },
      })
    ).id;
    ids.import = (
      await db.import.create({
        data: {
          source: 'COSIUM',
          centreId: ids.centre,
          periode: new Date('2026-01-31'),
          statut: 'RECU',
          cleStockage: `${racineEspace(espaceStockage())}imports/cosium/2026/01/test-${s}`,
        },
      })
    ).id;
  });

  beforeEach(async () => {
    await db.reglage.deleteMany({ where: { cle: 'dropbox' } });
    memoire = new InMemoryStorageService();
    jetonsVus = [];
    remplacerFabriqueStockage((j) => {
      jetonsVus.push(j);
      return memoire;
    });
    process.env.DROPBOX_APP_KEY = 'cle-app';
    process.env.DROPBOX_APP_SECRET = 'secret-app';
    delete process.env.DROPBOX_REFRESH_TOKEN;
  });

  afterEach(() => {
    remplacerFabriqueStockage();
    for (const [nom, v] of [
      ['DROPBOX_APP_KEY', env.k],
      ['DROPBOX_APP_SECRET', env.c],
      ['DROPBOX_REFRESH_TOKEN', env.r],
    ] as const) {
      if (v === undefined) delete process.env[nom];
      else process.env[nom] = v;
    }
    invaliderStockage();
  });

  afterAll(async () => {
    await db.journalActivite.deleteMany({ where: { utilisateurId: acteur.id } });
    await db.import.deleteMany({ where: { id: ids.import } });
    await db.centre.deleteMany({ where: { id: ids.centre } });
    await db.societe.deleteMany({ where: { id: ids.societe } });
    await db.region.deleteMany({ where: { id: ids.region } });
    await db.reglage.deleteMany({ where: { cle: 'dropbox' } });
    if (sauvegarde) {
      const { valeur, ...reste } = sauvegarde;
      await db.reglage.create({ data: { ...reste, valeur: valeur ?? {} } });
    }
    await db.utilisateur.delete({ where: { id: acteur.id } });
  });

  it('le stockage est utilisé dès qu’un import a un fichier', async () => {
    expect(await stockageUtilise(db)).toBe(true);
  });

  it('changement de sous-dossier refusé quand un document existe', async () => {
    await ecrireReglage(db, 'dropbox', base, jeton, acteur.id);
    await expect(
      modifierDropbox(db, acteur, { sousDossier: 'preuves', actif: true }),
    ).rejects.toThrow(/sous-dossier/i);
    // Le seul interrupteur Actif reste modifiable.
    await modifierDropbox(db, acteur, { sousDossier: '', actif: false });
    const etat = await lireEtatDropbox(db);
    expect(etat).toMatchObject({ source: 'base', statut: 'inactif', verrouille: true });
    expect(etat.reglages).toMatchObject({ sousDossier: '', actif: false });
  });

  it('reconnexion du même compte permise quand verrouillé', async () => {
    await ecrireReglage(db, 'dropbox', { ...base, sousDossier: 'preuves' }, jeton, acteur.id);
    await enregistrerConnexionDropbox(db, acteur, {
      jeton: 'jeton-renouvele',
      accountId: base.accountId,
      compteEmail: base.compteEmail,
    });
    const l = await lireReglage<ReglagesDropbox>(db, 'dropbox');
    expect(l).toMatchObject({ etat: 'present', secret: 'jeton-renouvele' });
    // Le sous-dossier et l'interrupteur sont conservés.
    expect(l.etat === 'present' && l.valeur.sousDossier).toBe('preuves');
    const journal = await db.journalActivite.findMany({ where: { utilisateurId: acteur.id } });
    expect(JSON.stringify(journal)).not.toContain('jeton-renouvele');
    expect(JSON.stringify(journal)).not.toContain(jeton);
  });

  it('autre compte refusé quand verrouillé', async () => {
    await ecrireReglage(db, 'dropbox', base, jeton, acteur.id);
    await expect(
      enregistrerConnexionDropbox(db, acteur, {
        jeton: 'jeton-b',
        accountId: 'dbid:compte-b',
        compteEmail: 'b@exemple.fr',
      }),
    ).rejects.toThrow(/autre compte/i);
    const l = await lireReglage<ReglagesDropbox>(db, 'dropbox');
    expect(l).toMatchObject({ etat: 'present', secret: jeton });
  });

  it('compte du jeton du serveur inconnu : connexion d’un compte refusée quand verrouillé', async () => {
    await expect(
      enregistrerConnexionDropbox(db, acteur, {
        jeton: 'jeton-b',
        accountId: 'dbid:compte-b',
        compteEmail: 'b@exemple.fr',
      }),
    ).rejects.toThrow(/autre compte/i);
    expect((await lireReglage(db, 'dropbox')).etat).toBe('absent');
  });

  it('inactif refuse put mais permet get', async () => {
    await ecrireReglage(db, 'dropbox', base, jeton, acteur.id);
    const cle = `${racineEspace(espaceStockage())}documents/c/d/v1`;
    await getStockage().put(cle, contenu, meta);
    expect(jetonsVus).toEqual([jeton]);
    await modifierDropbox(db, acteur, { sousDossier: '', actif: false });
    await expect(getStockage().put(cle, contenu, meta)).rejects.toBeInstanceOf(StockageInactif);
    await expect(getStockage().put(cle, contenu, meta)).rejects.toThrow(/désactivé/);
    const lu = await getStockage().get(cle);
    const morceaux: Buffer[] = [];
    for await (const m of lu.stream) morceaux.push(Buffer.from(m));
    expect(Buffer.concat(morceaux).toString()).toBe('preuve');
  });

  it('aucune clé hors de l’espace de l’installation', async () => {
    await ecrireReglage(db, 'dropbox', base, jeton, acteur.id);
    await expect(getStockage().put('/cockpit-nf518/autre/prod/x', contenu, meta)).rejects.toThrow(
      /espace/,
    );
  });

  it('réglage illisible : échec visible, pas de repli sur instance.env', async () => {
    process.env.DROPBOX_REFRESH_TOKEN = 'jeton-serveur';
    await db.reglage.create({
      data: { cle: 'dropbox', valeur: { sousDossier: '../x' }, secretChiffre: 'abimé' },
    });
    await expect(getStockage().exists('/cockpit-nf518/x')).rejects.toThrow(/Dropbox/);
    expect(jetonsVus).toEqual([]);
    const etat = await lireEtatDropbox(db);
    expect(etat.statut).toBe('a_redefinir');
  });

  it('déconnexion refusée quand des documents existent sans jeton de secours', async () => {
    await ecrireReglage(db, 'dropbox', base, jeton, acteur.id);
    await expect(deconnecterDropbox(db, acteur)).rejects.toThrow(/documents/i);
    expect(await lireReglage(db, 'dropbox')).toMatchObject({ etat: 'present', secret: jeton });
  });

  it('espaceEffectif ajoute le sous-dossier', async () => {
    expect(await espaceEffectif(db)).toBe(espaceStockage());
    await ecrireReglage(db, 'dropbox', { ...base, sousDossier: 'preuves/2026' }, jeton, acteur.id);
    expect(await espaceEffectif(db)).toBe(`${espaceStockage()}/preuves/2026`);
  });

  it('testerDropbox mémorise dernierTest', async () => {
    await ecrireReglage(db, 'dropbox', { ...base, actif: false }, jeton, acteur.id);
    const r = await testerDropbox(db, acteur);
    // La sonde passe même quand les dépôts sont désactivés.
    expect(r.ok).toBe(true);
    const etat = await lireEtatDropbox(db);
    expect(etat.reglages?.dernierTest).toMatchObject({ ok: true, message: r.message });
    expect([...(await Array.fromAsync(memoire.list('/')))]).toHaveLength(0);

    // Échec : message conservé sans le jeton, carte « En erreur ».
    const enPanne: StorageService = Object.assign(new InMemoryStorageService(), {
      put: async () => {
        throw new Error(`refusé pour ${jeton}`);
      },
    });
    remplacerFabriqueStockage(() => enPanne);
    await modifierDropbox(db, acteur, { sousDossier: '', actif: true });
    const echec = await testerDropbox(db, acteur);
    expect(echec.ok).toBe(false);
    expect(echec.message).not.toContain(jeton);
    const apres = await lireEtatDropbox(db);
    expect(apres.statut).toBe('en_erreur');
    expect(apres.reglages?.dernierTest?.ok).toBe(false);
    expect(JSON.stringify(apres)).not.toContain(jeton);
  });

  it('le test mémorise le compte du jeton du serveur, puis refuse un jeton vers un autre compte', async () => {
    const fauxDropbox = (accountId: string, voitLesPreuves = true) =>
      Object.assign(Object.create(DropboxStorageService.prototype), {
        put: memoire.put.bind(memoire),
        get: memoire.get.bind(memoire),
        delete: memoire.delete.bind(memoire),
        exists: async () => voitLesPreuves,
        compteCourant: async () => ({ accountId, email: `${accountId}@exemple.fr` }),
      }) as DropboxStorageService;
    // Un jeton qui ne voit pas les fichiers existants n'est pas mémorisé comme compte des documents.
    remplacerFabriqueStockage(() => fauxDropbox('dbid:vide', false));
    const vide = await testerDropbox(db, acteur);
    expect(vide.ok).toBe(false);
    expect(vide.message).toMatch(/ne contient pas les documents/);
    expect(await lireReglage(db, 'dropbox')).toMatchObject({ valeur: { accountId: '' } });

    remplacerFabriqueStockage(() => fauxDropbox('dbid:serveur'));
    expect((await testerDropbox(db, acteur)).ok).toBe(true);
    let l = await lireReglage<ReglagesDropbox>(db, 'dropbox');
    expect(l).toMatchObject({
      etat: 'present',
      secret: null,
      valeur: { accountId: 'dbid:serveur' },
    });
    // Le compte connu, la reconnexion de ce même compte est permise malgré le verrouillage.
    remplacerFabriqueStockage(() => fauxDropbox('dbid:autre'));
    const r = await testerDropbox(db, acteur);
    expect(r).toMatchObject({ ok: false });
    expect(r.message).toMatch(/pas celui enregistré/);
    l = await lireReglage<ReglagesDropbox>(db, 'dropbox');
    expect(l.etat === 'present' && l.valeur.accountId).toBe('dbid:serveur');
    await enregistrerConnexionDropbox(db, acteur, {
      jeton,
      accountId: 'dbid:serveur',
      compteEmail: 'serveur@exemple.fr',
    });
    expect(await lireReglage(db, 'dropbox')).toMatchObject({ etat: 'present', secret: jeton });
  });

  it('le test n’écrase pas un réglage modifié pendant la sonde', async () => {
    await ecrireReglage(db, 'dropbox', base, jeton, acteur.id);
    const lent = Object.assign(new InMemoryStorageService(), {
      put: async (k: string, b: Buffer, m: typeof meta) => {
        // Un administrateur désactive les dépôts pendant que la sonde tourne.
        await modifierDropbox(db, acteur, { sousDossier: '', actif: false });
        return memoire.put(k, b, m);
      },
      get: memoire.get.bind(memoire),
      delete: memoire.delete.bind(memoire),
    });
    remplacerFabriqueStockage(() => lent);
    expect((await testerDropbox(db, acteur)).ok).toBe(true);
    const l = await lireReglage<ReglagesDropbox>(db, 'dropbox');
    expect(l).toMatchObject({ etat: 'present', secret: jeton, valeur: { actif: false } });
    expect(l.etat === 'present' && l.valeur.dernierTest?.ok).toBe(true);
  });

  it('expurge le jeton sous toutes ses formes et garde le type d’erreur', async () => {
    await ecrireReglage(db, 'dropbox', base, jeton, acteur.id);
    const b64 = Buffer.from(jeton).toString('base64');
    const fuyant = Object.assign(new InMemoryStorageService(), {
      exists: async () => {
        throw new Error(`Authorization: Basic ${b64}`);
      },
    });
    remplacerFabriqueStockage(() => fuyant);
    const e = await getStockage()
      .exists('/cockpit-nf518/x')
      .catch((x: Error) => x);
    expect(String((e as Error).message)).not.toContain(b64);
    expect((e as Error).message).toContain('***');
    await expect(getStockage().get('/cockpit-nf518/absent')).rejects.toBeInstanceOf(
      ObjetIntrouvable,
    );
  });

  it('revenir à la configuration du serveur : refusé pour un compte connu avec des documents', async () => {
    await ecrireReglage(db, 'dropbox', base, jeton, acteur.id);
    await expect(revenirDropboxServeur(db, acteur)).rejects.toThrow(/documents/);
    expect((await lireReglage(db, 'dropbox')).etat).toBe('present');
  });

  it('revenir à la configuration du serveur : permis pour une ligne illisible', async () => {
    await db.reglage.create({
      data: { cle: 'dropbox', valeur: { ...base }, secretChiffre: 'abimé' },
    });
    await revenirDropboxServeur(db, acteur);
    expect((await lireReglage(db, 'dropbox')).etat).toBe('absent');
    const j = await db.journalActivite.findFirst({
      where: { utilisateurId: acteur.id, action: 'DROPBOX_REVENU_SERVEUR' },
    });
    expect(j?.apres).toEqual({ champs: ['reglage'] });
  });

  it('sonde de nuit : compte du réglage en base, même désactivé, erreurs expurgées', async () => {
    const sonde = TACHES.find((t) => t.nom === 'stockage.sonde')!;
    await ecrireReglage(db, 'dropbox', { ...base, actif: false }, jeton, acteur.id);
    await expect(sonde.executer(db, new Date())).resolves.toMatchObject({ ok: true });
    expect(jetonsVus).toContain(jeton);
    const b64 = Buffer.from(jeton).toString('base64');
    remplacerFabriqueStockage(() =>
      Object.assign(new InMemoryStorageService(), {
        put: async () => {
          throw new Error(`refusé : Basic ${b64} / ${jeton}`);
        },
      }),
    );
    const e = (await sonde.executer(db, new Date()).catch((x: unknown) => x)) as Error;
    expect(e.message).toContain('***');
    expect(e.message).not.toContain(jeton);
    expect(e.message).not.toContain(b64);
  });

  it('stockage:vider et stockage:verifier utilisent le compte du réglage en base', async () => {
    await ecrireReglage(db, 'dropbox', { ...base, actif: false }, jeton, acteur.id);
    const racine = racineEspace(espaceStockage());
    await memoire.put(`${racine}documents/a`, contenu, meta);
    await memoire.put('/cockpit-nf518/autre/test/b', contenu, meta);
    expect(await verifierStockage()).toBe(0);
    expect(await viderInstallation(espaceStockage())).toBe(1);
    expect(jetonsVus.every((j) => j === jeton)).toBe(true);
    expect(await memoire.exists(`${racine}documents/a`)).toBe(false);
    expect(await memoire.exists('/cockpit-nf518/autre/test/b')).toBe(true);
    await expect(viderInstallation('autre/test')).rejects.toThrow(/ne correspond pas/);
  });
});
