import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { getDb } from '@/lib/db';
import type { Acteur } from '@/lib/droits';
import { ecrireReglage } from '@/lib/reglages/depot';

// La page est rendue côté serveur comme Next le fait : l'acteur (normalement lu dans le cookie de session)
// est fourni par une doublure de la garde ; tout le reste (base, chiffrement des secrets) est réel.
const garde = vi.hoisted(() => ({ acteur: null as unknown }));
vi.mock('@/lib/acces/garde', () => ({ exigerDroit: async () => garde.acteur }));

const { default: PageAdministration } = await import('./page');

const rendre = async (params: Record<string, string> = {}) =>
  renderToStaticMarkup(await PageAdministration({ searchParams: Promise.resolve(params) }));

// Nécessite une base PostgreSQL migrée (pnpm test:integration). Les lignes de réglage sont sauvegardées puis restaurées.
describe('page Administration', () => {
  const db = getDb();
  const s = Date.now();
  const MDP = `mdp-smtp-connu-${s}`;
  const JETON = `jeton-dropbox-connu-${s}`;
  const MDP_URL = `mdp-url-serveur-${s}`;
  const JETON_ENV = `jeton-env-serveur-${s}`;
  let acteur: Acteur;
  let sauvegardes: Awaited<ReturnType<typeof db.reglage.findMany>> = [];
  const env = {
    MAIL_SMTP_URL: process.env.MAIL_SMTP_URL,
    MAIL_EXPEDITEUR: process.env.MAIL_EXPEDITEUR,
    DROPBOX_APP_KEY: process.env.DROPBOX_APP_KEY,
    DROPBOX_APP_SECRET: process.env.DROPBOX_APP_SECRET,
    DROPBOX_REFRESH_TOKEN: process.env.DROPBOX_REFRESH_TOKEN,
  };

  beforeAll(async () => {
    sauvegardes = await db.reglage.findMany({ where: { cle: { in: ['messagerie', 'dropbox'] } } });
    await db.reglage.deleteMany({ where: { cle: { in: ['messagerie', 'dropbox'] } } });
    const u = await db.utilisateur.create({
      data: {
        email: `test-page-admin-${s}@exemple.fr`,
        nom: 'A',
        prenom: 'A',
        motDePasseHash: 'x',
        roleGlobal: 'ADMIN',
      },
    });
    acteur = { id: u.id, actif: true, roleGlobal: 'ADMIN', affectations: [] };
    garde.acteur = acteur;
  });

  afterEach(async () => {
    for (const [k, v] of Object.entries(env)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    await db.reglage.deleteMany({ where: { cle: { in: ['messagerie', 'dropbox'] } } });
  });

  afterAll(async () => {
    for (const { valeur, ...reste } of sauvegardes) {
      await db.reglage.create({ data: { ...reste, valeur: valeur ?? {} } });
    }
    await db.utilisateur.delete({ where: { id: acteur.id } });
  });

  it('les six cartes dans l’ordre (titres h2)', async () => {
    const html = await rendre();
    const titres = [...html.matchAll(/<h2[^>]*>([^<]*)<\/h2>/g)].map((m) => m[1]);
    expect(titres).toEqual([
      'Réseau',
      'Référentiel et évaluation',
      'E-mails et notifications',
      'Intégrations et stockage',
      'Identité et accès',
      'Conformité et journal',
    ]);
  });

  it('aucun secret dans le HTML rendu (réglages en base)', async () => {
    await ecrireReglage(
      db,
      'messagerie',
      {
        hote: 'smtp.exemple.fr',
        port: 587,
        chiffrement: 'STARTTLS',
        identifiant: 'cockpit',
        adresseExpediteur: 'no-reply@exemple.fr',
        nomExpediteur: 'Cockpit NF518',
        adresseReponse: null,
      },
      MDP,
      acteur.id,
    );
    await ecrireReglage(
      db,
      'dropbox',
      {
        accountId: 'dbid:page',
        compteEmail: 'compte-page@exemple.fr',
        sousDossier: '',
        actif: true,
        dernierTest: null,
      },
      JETON,
      acteur.id,
    );
    const html = await rendre({ dropbox: 'ok' });
    // Le rendu porte bien les réglages (le test n'est pas vide de sens)…
    expect(html).toContain('smtp.exemple.fr');
    expect(html).toContain('compte-page@exemple.fr');
    expect(html).toContain('Dropbox est connecté.');
    // …mais ni le mot de passe ni le jeton, ni en clair ni chiffrés.
    expect(html).not.toContain(MDP);
    expect(html).not.toContain(JETON);
    const chiffres = await db.reglage.findMany({ select: { secretChiffre: true } });
    for (const { secretChiffre } of chiffres) {
      if (secretChiffre) expect(html).not.toContain(secretChiffre);
    }
  });

  it('aucun secret dans le HTML rendu (configuration du serveur)', async () => {
    process.env.MAIL_SMTP_URL = `smtp://cockpit:${MDP_URL}@smtp.serveur.fr:587`;
    process.env.MAIL_EXPEDITEUR = 'Cockpit <no-reply@serveur.fr>';
    process.env.DROPBOX_APP_KEY = 'cle-app';
    process.env.DROPBOX_APP_SECRET = `secret-app-${s}`;
    process.env.DROPBOX_REFRESH_TOKEN = JETON_ENV;
    const html = await rendre();
    expect(html).toContain('smtp.serveur.fr');
    expect(html).not.toContain(MDP_URL);
    expect(html).not.toContain(JETON_ENV);
    expect(html).not.toContain(`secret-app-${s}`);
  });
});
