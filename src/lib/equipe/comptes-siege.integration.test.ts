import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CourrierMemoire } from '../courrier/memoire';
import { getDb } from '../db';
import type { Acteur } from '../droits';
import { empreinteJeton } from './jeton-invitation';
import {
  accepterInvitationSiege,
  annulerInvitationSiege,
  apercuInvitationSiege,
  changerEtatCompteSiege,
  creerAdminInitial,
  inviterCompteSiege,
  listerComptesSiege,
  renvoyerInvitationSiege,
} from './comptes-siege';

// Nécessite une base PostgreSQL migrée (pnpm test:integration).
describe('comptes du siège en base', () => {
  const db = getDb();
  const s = Date.now();
  const mail = (n: string) => `test-siege-${n}-${s}@exemple.fr`;
  const courrier = new CourrierMemoire();
  const deps = { db, courrier, urlApp: 'https://cockpit.exemple.fr' };
  let admin: Acteur;
  let siege: Acteur;
  let regionId = '';
  const motDePasse = 'un-mot-de-passe-solide-1';

  beforeAll(async () => {
    const region = await db.region.create({ data: { nom: `Test-${s}-r` } });
    regionId = region.id;
    const a = await db.utilisateur.create({
      data: {
        email: mail('admin'),
        nom: 'A',
        prenom: 'A',
        motDePasseHash: 'x',
        roleGlobal: 'ADMIN',
      },
    });
    const q = await db.utilisateur.create({
      data: {
        email: mail('qualite'),
        nom: 'Q',
        prenom: 'Q',
        motDePasseHash: 'x',
        roleGlobal: 'SIEGE_QUALITE',
      },
    });
    admin = { id: a.id, actif: true, roleGlobal: 'ADMIN', affectations: [] };
    siege = { id: q.id, actif: true, roleGlobal: 'SIEGE_QUALITE', affectations: [] };
  });

  afterAll(async () => {
    const users = await db.utilisateur.findMany({
      where: { email: { startsWith: 'test-siege-', endsWith: `-${s}@exemple.fr` } },
    });
    const ids = users.map((u) => u.id);
    await db.invitationSiege.deleteMany({ where: { email: { endsWith: `-${s}@exemple.fr` } } });
    await db.journalActivite.deleteMany({ where: { utilisateurId: { in: ids } } });
    await db.utilisateur.deleteMany({ where: { id: { in: ids } } });
    await db.region.deleteMany({ where: { id: regionId } });
    await db.$disconnect();
  });

  const jetonDuDernierMail = () => {
    const texte = courrier.envoyes.at(-1)!.texte;
    return decodeURIComponent(/invitation\/([^\s]+)/.exec(texte)![1]!);
  };

  it('refuse le siège qualité : seul l’administrateur invite un compte du siège', async () => {
    await expect(
      inviterCompteSiege(deps, siege, { email: mail('n1'), roleGlobal: 'CONTROLEUR' }),
    ).rejects.toMatchObject({ code: 'DROIT_REFUSE' });
  });

  it('exige une région pour un directeur régional, et refuse une région pour un autre rôle', async () => {
    await expect(
      inviterCompteSiege(deps, admin, { email: mail('n2'), roleGlobal: 'DIRECTEUR_REGIONAL' }),
    ).rejects.toMatchObject({ code: 'DONNEES_INVALIDES' });
    await expect(
      inviterCompteSiege(deps, admin, { email: mail('n3'), roleGlobal: 'CONTROLEUR', regionId }),
    ).rejects.toMatchObject({ code: 'DONNEES_INVALIDES' });
  });

  it('invite, envoie un lien sans stocker le jeton, puis crée le compte à l’acceptation', async () => {
    const avant = courrier.envoyes.length;
    const inv = await inviterCompteSiege(deps, admin, {
      email: mail('ctrl'),
      roleGlobal: 'CONTROLEUR',
    });
    expect(courrier.envoyes).toHaveLength(avant + 1);
    const stocke = await db.invitationSiege.findUniqueOrThrow({ where: { id: inv.id } });
    expect(stocke.jetonHash).toBe(empreinteJeton(jetonDuDernierMail()));
    expect(JSON.stringify(stocke)).not.toContain(jetonDuDernierMail());

    expect(await apercuInvitationSiege(db, jetonDuDernierMail())).toMatchObject({
      email: mail('ctrl'),
      compteExistant: false,
    });
    const r = await accepterInvitationSiege(db, {
      jeton: jetonDuDernierMail(),
      nom: 'Martin',
      prenom: 'Léa',
      motDePasse,
    });
    const u = await db.utilisateur.findUniqueOrThrow({ where: { id: r.utilisateurId } });
    expect(u).toMatchObject({ roleGlobal: 'CONTROLEUR', actif: true });
    // Le lien est à usage unique.
    await expect(
      accepterInvitationSiege(db, {
        jeton: jetonDuDernierMail(),
        nom: 'x',
        prenom: 'y',
        motDePasse,
      }),
    ).rejects.toMatchObject({ code: 'LIEN_INVALIDE' });
  });

  it('rattache un directeur régional à sa région', async () => {
    await inviterCompteSiege(deps, admin, {
      email: mail('dr'),
      roleGlobal: 'DIRECTEUR_REGIONAL',
      regionId,
    });
    const r = await accepterInvitationSiege(db, {
      jeton: jetonDuDernierMail(),
      nom: 'Durand',
      prenom: 'Paul',
      motDePasse,
    });
    const u = await db.utilisateur.findUniqueOrThrow({ where: { id: r.utilisateurId } });
    expect(u).toMatchObject({ roleGlobal: 'DIRECTEUR_REGIONAL', regionId });
  });

  it('refuse une adresse déjà utilisée par un compte ou par une invitation en cours', async () => {
    await expect(
      inviterCompteSiege(deps, admin, { email: mail('ctrl'), roleGlobal: 'SIEGE_QUALITE' }),
    ).rejects.toMatchObject({ code: 'DOUBLON' });
    await inviterCompteSiege(deps, admin, { email: mail('dbl'), roleGlobal: 'REFERENT_QUALITE' });
    await expect(
      inviterCompteSiege(deps, admin, { email: mail('dbl'), roleGlobal: 'REFERENT_QUALITE' }),
    ).rejects.toMatchObject({ code: 'DOUBLON' });
  });

  it('renvoie un lien neuf (l’ancien meurt) et annule', async () => {
    const inv = await inviterCompteSiege(deps, admin, {
      email: mail('re'),
      roleGlobal: 'SIEGE_QUALITE',
    });
    const ancien = jetonDuDernierMail();
    await renvoyerInvitationSiege(deps, admin, inv.id);
    expect(await apercuInvitationSiege(db, ancien)).toBeNull();
    expect(await apercuInvitationSiege(db, jetonDuDernierMail())).not.toBeNull();
    await annulerInvitationSiege(db, admin, inv.id);
    expect(await apercuInvitationSiege(db, jetonDuDernierMail())).toBeNull();
    await expect(renvoyerInvitationSiege(deps, admin, inv.id)).rejects.toMatchObject({
      code: 'DONNEES_INVALIDES',
    });
  });

  it('liste les comptes et invitations du siège, sans jamais exposer de jeton', async () => {
    const l = await listerComptesSiege(db, admin);
    expect(l.comptes.some((c) => c.email === mail('ctrl'))).toBe(true);
    expect(l.invitations.some((i) => i.email === mail('dbl') && i.statut === 'ENVOYEE')).toBe(true);
    expect(JSON.stringify(l)).not.toContain('jetonHash');
    await expect(listerComptesSiege(db, siege)).rejects.toMatchObject({ code: 'DROIT_REFUSE' });
  });

  it('désactive un compte (sessions révoquées), le réactive, et refuse de se désactiver soi-même', async () => {
    const c = await db.utilisateur.findUniqueOrThrow({ where: { email: mail('ctrl') } });
    await changerEtatCompteSiege(db, admin, c.id, false);
    const off = await db.utilisateur.findUniqueOrThrow({ where: { id: c.id } });
    expect(off.actif).toBe(false);
    expect(off.versionJeton).toBe(c.versionJeton + 1);
    await changerEtatCompteSiege(db, admin, c.id, true);
    expect((await db.utilisateur.findUniqueOrThrow({ where: { id: c.id } })).actif).toBe(true);
    await expect(changerEtatCompteSiege(db, admin, admin.id, false)).rejects.toMatchObject({
      code: 'DONNEES_INVALIDES',
    });
    const centre = await db.utilisateur.create({
      data: { email: mail('centre'), nom: 'C', prenom: 'C', motDePasseHash: 'x' },
    });
    await expect(changerEtatCompteSiege(db, admin, centre.id, false)).rejects.toMatchObject({
      code: 'INTROUVABLE',
    });
  });

  it('crée l’administrateur initial avec un mot de passe provisoire à changer', async () => {
    const r = await creerAdminInitial(db, { email: mail('init'), nom: 'Init', prenom: 'Premier' });
    expect(r.motDePasseProvisoire.length).toBeGreaterThanOrEqual(16);
    const u = await db.utilisateur.findUniqueOrThrow({ where: { email: mail('init') } });
    expect(u).toMatchObject({ roleGlobal: 'ADMIN', changerMotDePasseRequis: true });
    expect(u.motDePasseHash).not.toContain(r.motDePasseProvisoire);
    await expect(
      creerAdminInitial(db, { email: mail('init'), nom: 'Init', prenom: 'Premier' }),
    ).rejects.toMatchObject({ code: 'DOUBLON' });
  });
});
