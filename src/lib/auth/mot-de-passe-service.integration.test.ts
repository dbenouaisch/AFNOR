import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CourrierMemoire } from '../courrier/memoire';
import { getDb } from '../db';
import type { Acteur } from '../droits';
import { LimiteurTentatives } from './limitation';
import { hacherMotDePasse, verifierMotDePasse } from './mot-de-passe';
import {
  apercuReinitialisation,
  changerMotDePasse,
  demanderReinitialisation,
  envoyerLienReinitialisation,
  exigerChangementMotDePasse,
  reinitialiserMotDePasse,
} from './mot-de-passe-service';
import { chargerActeur } from './service';

// Nécessite une base PostgreSQL migrée (pnpm test:integration).
describe('mots de passe en base', () => {
  const db = getDb();
  const s = Date.now();
  const mail = (n: string) => `test-mdp-${n}-${s}@exemple.fr`;
  const courrier = new CourrierMemoire();
  const deps = { db, courrier, urlApp: 'https://cockpit.exemple' };
  const ancien = 'ancien-mot-de-passe-12';
  const nouveau = 'nouveau-mot-de-passe-34';
  const ids: Record<string, string> = {};
  let regionId = '';
  let societeId = '';
  let centreA = '';
  let centreB = '';
  const acteurs: Record<string, Acteur> = {};

  async function user(
    cle: string,
    opts: {
      roleGlobal?: 'SIEGE_QUALITE' | 'ADMIN';
      roles?: [string, 'GERANT' | 'RESPONSABLE' | 'COLLABORATEUR'][];
    } = {},
  ) {
    const roles = opts.roles ?? [];
    const u = await db.utilisateur.create({
      data: {
        email: mail(cle),
        nom: 'N',
        prenom: cle,
        motDePasseHash: await hacherMotDePasse(ancien),
        roleGlobal: opts.roleGlobal,
        affectations: { create: roles.map(([centreId, role]) => ({ centreId, role })) },
      },
    });
    ids[cle] = u.id;
    acteurs[cle] = {
      id: u.id,
      actif: true,
      roleGlobal: opts.roleGlobal ?? null,
      affectations: roles.map(([centreId, role]) => ({ centreId, role })),
    };
  }
  const lien = (c: { texte: string }) =>
    decodeURIComponent(/\/reinitialisation\/([^\s"]+)/.exec(c.texte)![1]!);
  const dernierLien = (a: string) => lien(courrier.envoyes.filter((c) => c.a === a).at(-1)!);

  beforeAll(async () => {
    regionId = (await db.region.create({ data: { nom: `Test-${s}-r` } })).id;
    societeId = (await db.societe.create({ data: { nom: `Test-${s}-s`, type: 'FRANCHISEE' } })).id;
    const mk = (nom: string) =>
      db.centre.create({
        data: {
          nom: `Test-${s}-${nom}`,
          ville: 'X',
          departement: '42',
          type: 'FRANCHISE',
          societeId,
          regionId,
        },
      });
    centreA = (await mk('a')).id;
    centreB = (await mk('b')).id;
    await user('gerant', { roles: [[centreA, 'GERANT']] });
    await user('gerant2', { roles: [[centreA, 'GERANT']] });
    await user('resp', { roles: [[centreA, 'RESPONSABLE']] });
    await user('collab', { roles: [[centreA, 'COLLABORATEUR']] });
    await user('multi', {
      roles: [
        [centreA, 'COLLABORATEUR'],
        [centreB, 'COLLABORATEUR'],
      ],
    });
    await user('siege', { roleGlobal: 'SIEGE_QUALITE' });
    await user('siege2', { roleGlobal: 'SIEGE_QUALITE' });
    await user('admin', { roleGlobal: 'ADMIN' });
    await user('inconnu-actif', { roles: [[centreA, 'COLLABORATEUR']] });
  });

  afterAll(async () => {
    const users = await db.utilisateur.findMany({
      where: { email: { startsWith: 'test-mdp-', endsWith: `-${s}@exemple.fr` } },
    });
    const u = users.map((x) => x.id);
    await db.reinitialisationMotDePasse.deleteMany({ where: { utilisateurId: { in: u } } });
    await db.journalActivite.deleteMany({ where: { utilisateurId: { in: u } } });
    await db.notification.deleteMany({ where: { utilisateurId: { in: u } } });
    await db.affectation.deleteMany({ where: { utilisateurId: { in: u } } });
    await db.utilisateur.deleteMany({ where: { id: { in: u } } });
    await db.centre.deleteMany({ where: { nom: { startsWith: `Test-${s}` } } });
    await db.societe.deleteMany({ where: { id: societeId } });
    await db.region.deleteMany({ where: { id: regionId } });
    await db.$disconnect();
  });

  describe('changer son mot de passe', () => {
    it('refuse un mot de passe actuel faux, le compte, puis bloque après 5 essais', async () => {
      const l = new LimiteurTentatives(5, 60_000);
      for (let i = 0; i < 5; i++) {
        await expect(
          changerMotDePasse(deps, l, ids.collab!, { actuel: 'faux-faux-faux-1', nouveau }),
        ).rejects.toMatchObject({ code: 'MOT_DE_PASSE_ACTUEL' });
      }
      await expect(
        changerMotDePasse(deps, l, ids.collab!, { actuel: ancien, nouveau }),
      ).rejects.toMatchObject({ code: 'TROP_DE_TENTATIVES' });
    });

    it('applique la politique et refuse de reprendre l’ancien', async () => {
      const l = new LimiteurTentatives();
      await expect(
        changerMotDePasse(deps, l, ids.collab!, { actuel: ancien, nouveau: 'court' }),
      ).rejects.toMatchObject({ code: 'DONNEES_INVALIDES' });
      await expect(
        changerMotDePasse(deps, l, ids.collab!, { actuel: ancien, nouveau: ancien }),
      ).rejects.toMatchObject({ code: 'DONNEES_INVALIDES' });
    });

    it('change le mot de passe, révoque les sessions, prévient par e-mail et annule les liens en attente', async () => {
      await demanderReinitialisation(deps, new LimiteurTentatives(), { email: mail('resp') });
      const lienAvant = dernierLien(mail('resp'));
      const avant = await db.utilisateur.findUniqueOrThrow({ where: { id: ids.resp! } });
      const nb = courrier.envoyes.length;
      const r = await changerMotDePasse(deps, new LimiteurTentatives(), ids.resp!, {
        actuel: ancien,
        nouveau,
      });
      expect(r.versionJeton).toBe(avant.versionJeton + 1);
      const apres = await db.utilisateur.findUniqueOrThrow({ where: { id: ids.resp! } });
      expect(await verifierMotDePasse(apres.motDePasseHash, nouveau)).toBe(true);
      expect(await verifierMotDePasse(apres.motDePasseHash, ancien)).toBe(false);
      expect(await chargerActeur(db, ids.resp!, avant.versionJeton)).toBeNull();
      expect(courrier.envoyes).toHaveLength(nb + 1);
      expect(courrier.envoyes.at(-1)!.objet).toMatch(/modifié/);
      expect(await apercuReinitialisation(db, lienAvant)).toBeNull();
    });
  });

  describe('mot de passe oublié', () => {
    it('répond sans rien envoyer pour une adresse inconnue ou un compte désactivé', async () => {
      const nb = courrier.envoyes.length;
      await demanderReinitialisation(deps, new LimiteurTentatives(), {
        email: 'personne@exemple.fr',
      });
      await demanderReinitialisation(deps, new LimiteurTentatives(), { email: 'pas-une-adresse' });
      await db.utilisateur.update({ where: { id: ids['inconnu-actif']! }, data: { actif: false } });
      await demanderReinitialisation(deps, new LimiteurTentatives(), {
        email: mail('inconnu-actif'),
      });
      expect(courrier.envoyes).toHaveLength(nb);
    });

    it('envoie un lien, stocke seulement son empreinte, et un nouveau lien annule le précédent', async () => {
      const l = new LimiteurTentatives();
      await demanderReinitialisation(deps, l, { email: mail('collab').toUpperCase() });
      const un = dernierLien(mail('collab'));
      const ligne = await db.reinitialisationMotDePasse.findFirstOrThrow({
        where: { utilisateurId: ids.collab!, utiliseLe: null },
      });
      expect(JSON.stringify(ligne)).not.toContain(un);
      expect(ligne.demandePar).toBeNull();
      await demanderReinitialisation(deps, l, { email: mail('collab') });
      const deux = dernierLien(mail('collab'));
      expect(await apercuReinitialisation(db, un)).toBeNull();
      expect(await apercuReinitialisation(db, deux)).toEqual({ email: mail('collab') });
    });

    it('limite les demandes par adresse, sans le dire', async () => {
      const l = new LimiteurTentatives(5, 60_000);
      const nb = courrier.envoyes.filter((c) => c.a === mail('multi')).length;
      for (let i = 0; i < 8; i++) await demanderReinitialisation(deps, l, { email: mail('multi') });
      expect(courrier.envoyes.filter((c) => c.a === mail('multi'))).toHaveLength(nb + 5);
    });

    it('choisit un nouveau mot de passe une seule fois, et révoque les sessions', async () => {
      const jeton = dernierLien(mail('collab'));
      const avant = await db.utilisateur.findUniqueOrThrow({ where: { id: ids.collab! } });
      await expect(
        reinitialiserMotDePasse(deps, { jeton, motDePasse: 'court' }),
      ).rejects.toMatchObject({ code: 'DONNEES_INVALIDES' });
      await reinitialiserMotDePasse(deps, { jeton, motDePasse: nouveau });
      const apres = await db.utilisateur.findUniqueOrThrow({ where: { id: ids.collab! } });
      expect(await verifierMotDePasse(apres.motDePasseHash, nouveau)).toBe(true);
      expect(apres.versionJeton).toBe(avant.versionJeton + 1);
      await expect(
        reinitialiserMotDePasse(deps, { jeton, motDePasse: 'autre-mot-de-passe-56' }),
      ).rejects.toMatchObject({ code: 'LIEN_INVALIDE' });
    });

    it('refuse un lien expiré ou inventé', async () => {
      await demanderReinitialisation(deps, new LimiteurTentatives(), { email: mail('gerant2') });
      const jeton = dernierLien(mail('gerant2'));
      const plusTard = new Date(Date.now() + 2 * 3600_000);
      expect(await apercuReinitialisation(db, jeton, plusTard)).toBeNull();
      await expect(
        reinitialiserMotDePasse(deps, { jeton, motDePasse: nouveau }, plusTard),
      ).rejects.toMatchObject({ code: 'LIEN_INVALIDE' });
      await expect(
        reinitialiserMotDePasse(deps, { jeton: 'x'.repeat(43), motDePasse: nouveau }),
      ).rejects.toMatchObject({ code: 'LIEN_INVALIDE' });
    });
  });

  describe('demander à quelqu’un de changer son mot de passe', () => {
    const lienPour = (acteur: string, cible: string) =>
      envoyerLienReinitialisation(
        deps,
        { ...acteurs[acteur]!, prenom: 'Pat', nom: 'Gérant' },
        ids[cible]!,
      );

    it('le gérant agit sur son équipe, pas sur un autre gérant, ni sur lui-même, ni sur qui travaille ailleurs', async () => {
      const nb = courrier.envoyes.length;
      await lienPour('gerant', 'resp');
      expect(courrier.envoyes).toHaveLength(nb + 1);
      const m = courrier.envoyes.at(-1)!;
      expect(m.a).toBe(mail('resp'));
      expect(m.texte).toContain('Pat Gérant vous demande');
      const ligne = await db.reinitialisationMotDePasse.findFirstOrThrow({
        where: { utilisateurId: ids.resp!, utiliseLe: null },
      });
      expect(ligne.demandePar).toBe(ids.gerant);
      for (const cible of ['gerant2', 'gerant', 'multi', 'siege', 'admin']) {
        await expect(lienPour('gerant', cible), cible).rejects.toMatchObject({
          code: expect.stringMatching(/INTROUVABLE|DROIT_REFUSE/),
        });
      }
    });

    it('un responsable ou un collaborateur n’a pas ce droit', async () => {
      await expect(lienPour('resp', 'collab')).rejects.toMatchObject({ code: 'DROIT_REFUSE' });
      await expect(lienPour('collab', 'resp')).rejects.toMatchObject({ code: 'DROIT_REFUSE' });
    });

    it('le siège agit sur les comptes des centres (gérants compris), jamais sur un compte du siège', async () => {
      await lienPour('siege', 'gerant2');
      await lienPour('siege', 'multi');
      await expect(lienPour('siege', 'siege2')).rejects.toMatchObject({ code: 'INTROUVABLE' });
      await expect(lienPour('siege', 'admin')).rejects.toMatchObject({ code: 'INTROUVABLE' });
    });

    it('l’administrateur agit sur tous les comptes sauf le sien', async () => {
      await lienPour('admin', 'siege2');
      await lienPour('admin', 'gerant');
      await expect(lienPour('admin', 'admin')).rejects.toMatchObject({ code: 'DROIT_REFUSE' });
    });

    it('exiger un changement ferme les sessions et impose le changement à la reconnexion', async () => {
      const avant = await db.utilisateur.findUniqueOrThrow({ where: { id: ids.multi! } });
      const nb = courrier.envoyes.length;
      await exigerChangementMotDePasse(
        deps,
        { ...acteurs.siege!, prenom: 'Sam', nom: 'Siège' },
        ids.multi!,
      );
      expect(await chargerActeur(db, ids.multi!, avant.versionJeton)).toBeNull();
      const acteur = await chargerActeur(db, ids.multi!, avant.versionJeton + 1);
      expect(acteur?.changerMotDePasseRequis).toBe(true);
      expect(courrier.envoyes).toHaveLength(nb + 1);
      await expect(
        exigerChangementMotDePasse(deps, acteurs.gerant!, ids.multi!),
      ).rejects.toMatchObject({ code: 'INTROUVABLE' });
      // La personne choisit son mot de passe : l'exigence tombe.
      const r = await changerMotDePasse(deps, new LimiteurTentatives(), ids.multi!, {
        actuel: ancien,
        nouveau,
      });
      const apres = await chargerActeur(db, ids.multi!, r.versionJeton);
      expect(apres?.changerMotDePasseRequis).toBe(false);
    });

    it('journalise sans jamais écrire de mot de passe ni de jeton', async () => {
      const lignes = await db.journalActivite.findMany({
        where: {
          utilisateurId: { in: Object.values(ids) },
          action: { startsWith: 'MOT_DE_PASSE' },
        },
      });
      expect(lignes.length).toBeGreaterThan(5);
      const texte = JSON.stringify(lignes);
      expect(texte).not.toContain(ancien);
      expect(texte).not.toContain(nouveau);
      for (const c of courrier.envoyes) {
        const m = /\/reinitialisation\/([^\s"]+)/.exec(c.texte);
        if (m) expect(texte).not.toContain(decodeURIComponent(m[1]!));
      }
    });
  });
});
