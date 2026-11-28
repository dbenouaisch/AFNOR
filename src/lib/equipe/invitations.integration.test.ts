import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../db';
import type { Acteur } from '../droits';
import {
  accepterInvitation,
  annulerInvitation,
  apercuInvitation,
  creerInvitation,
  renvoyerInvitation,
} from './invitations';

// Nécessite une base PostgreSQL migrée (pnpm test:integration).
describe('invitations en base', () => {
  const db = getDb();
  const s = Date.now();
  const mail = (n: string) => `test-inv-${n}-${s}@exemple.fr`;
  let gerant: Acteur;
  let responsable: Acteur;
  let centreA = '';
  let centreB = '';
  let centreAutre = '';
  let regionId = '';
  const societeIds: string[] = [];
  const motDePasse = 'un-mot-de-passe-solide-1';

  beforeAll(async () => {
    const region = await db.region.create({ data: { nom: `Test-${s}-r` } });
    regionId = region.id;
    const soc1 = await db.societe.create({ data: { nom: `Test-${s}-s1`, type: 'FRANCHISEE' } });
    const soc2 = await db.societe.create({ data: { nom: `Test-${s}-s2`, type: 'FRANCHISEE' } });
    societeIds.push(soc1.id, soc2.id);
    const mk = (societeId: string, nom: string) =>
      db.centre.create({
        data: {
          nom: `Test-${s}-${nom}`,
          ville: 'Lyon',
          departement: '69',
          type: 'FRANCHISE',
          societeId,
          regionId,
        },
      });
    centreA = (await mk(soc1.id, 'a')).id;
    centreB = (await mk(soc1.id, 'b')).id;
    centreAutre = (await mk(soc2.id, 'x')).id;
    const g = await db.utilisateur.create({
      data: {
        email: mail('gerant'),
        nom: 'G',
        prenom: 'G',
        motDePasseHash: 'x',
        affectations: {
          create: [
            { centreId: centreA, role: 'GERANT' },
            { centreId: centreB, role: 'GERANT' },
          ],
        },
      },
    });
    const r = await db.utilisateur.create({
      data: {
        email: mail('resp'),
        nom: 'R',
        prenom: 'R',
        motDePasseHash: 'x',
        affectations: { create: [{ centreId: centreA, role: 'RESPONSABLE' }] },
      },
    });
    gerant = {
      id: g.id,
      actif: true,
      affectations: [
        { centreId: centreA, role: 'GERANT' },
        { centreId: centreB, role: 'GERANT' },
      ],
    };
    responsable = {
      id: r.id,
      actif: true,
      affectations: [{ centreId: centreA, role: 'RESPONSABLE' }],
    };
  });

  afterAll(async () => {
    const users = await db.utilisateur.findMany({
      where: { email: { startsWith: 'test-inv-', endsWith: `-${s}@exemple.fr` } },
    });
    const ids = users.map((u) => u.id);
    await db.invitation.deleteMany({ where: { email: { endsWith: `-${s}@exemple.fr` } } });
    await db.journalActivite.deleteMany({ where: { utilisateurId: { in: ids } } });
    await db.utilisateur.deleteMany({ where: { id: { in: ids } } });
    await db.centre.deleteMany({ where: { nom: { startsWith: `Test-${s}` } } });
    await db.societe.deleteMany({ where: { id: { in: societeIds } } });
    await db.region.deleteMany({ where: { id: regionId } });
    await db.$disconnect();
  });

  it('refuse l’invitation à un responsable (lecture seule) ', async () => {
    await expect(
      creerInvitation(db, responsable, {
        email: mail('n1'),
        role: 'COLLABORATEUR',
        centreIds: [centreA],
      }),
    ).rejects.toMatchObject({ code: 'DROIT_REFUSE' });
  });

  it('refuse un centre hors du périmètre du gérant', async () => {
    await expect(
      creerInvitation(db, gerant, {
        email: mail('n2'),
        role: 'COLLABORATEUR',
        centreIds: [centreA, centreAutre],
      }),
    ).rejects.toMatchObject({ code: 'DROIT_REFUSE' });
  });

  it('stocke l’empreinte du jeton, pas le jeton', async () => {
    const inv = await creerInvitation(db, gerant, {
      email: mail('n3'),
      role: 'COLLABORATEUR',
      centreIds: [centreA],
    });
    const ligne = await db.invitation.findUniqueOrThrow({ where: { id: inv.id } });
    expect(ligne.jetonHash).not.toBe(inv.jeton);
    expect(JSON.stringify(ligne)).not.toContain(inv.jeton);
  });

  it('refuse une seconde invitation en cours pour la même adresse', async () => {
    await creerInvitation(db, gerant, {
      email: mail('n4'),
      role: 'COLLABORATEUR',
      centreIds: [centreA],
    });
    await expect(
      creerInvitation(db, gerant, {
        email: mail('N4'),
        role: 'COLLABORATEUR',
        centreIds: [centreB],
      }),
    ).rejects.toMatchObject({ code: 'DOUBLON' });
  });

  it('cycle complet : acceptation, compte et affectations, lien à usage unique', async () => {
    const inv = await creerInvitation(db, gerant, {
      email: mail('n5'),
      role: 'RESPONSABLE',
      centreIds: [centreA, centreB],
    });
    expect(await apercuInvitation(db, inv.jeton)).toEqual({
      email: mail('n5'),
      compteExistant: false,
    });
    const r = await accepterInvitation(db, {
      jeton: inv.jeton,
      nom: 'Durand',
      prenom: 'Léa',
      motDePasse,
    });
    expect(r.compteCree).toBe(true);
    const aff = await db.affectation.findMany({ where: { utilisateurId: r.utilisateurId } });
    expect(aff.map((a) => a.centreId).sort()).toEqual([centreA, centreB].sort());
    expect(aff.every((a) => a.role === 'RESPONSABLE')).toBe(true);
    await expect(
      accepterInvitation(db, { jeton: inv.jeton, nom: 'X', prenom: 'Y', motDePasse }),
    ).rejects.toMatchObject({ code: 'LIEN_INVALIDE' });
    expect(await apercuInvitation(db, inv.jeton)).toBeNull();
  });

  it('notifie le gérant à l’acceptation', async () => {
    const inv = await creerInvitation(db, gerant, {
      email: mail('n5b'),
      role: 'COLLABORATEUR',
      centreIds: [centreA],
    });
    await accepterInvitation(db, { jeton: inv.jeton, nom: 'Petit', prenom: 'Zoé', motDePasse });
    const n = await db.notification.findMany({
      where: { utilisateurId: gerant.id, type: 'INVITATION_ACCEPTEE' },
    });
    expect(n.some((x) => x.message.includes('Zoé Petit'))).toBe(true);
  });

  it('exige un mot de passe conforme pour un nouveau compte', async () => {
    const inv = await creerInvitation(db, gerant, {
      email: mail('n6'),
      role: 'COLLABORATEUR',
      centreIds: [centreA],
    });
    await expect(
      accepterInvitation(db, { jeton: inv.jeton, nom: 'A', prenom: 'B', motDePasse: 'court' }),
    ).rejects.toMatchObject({ code: 'DONNEES_INVALIDES' });
    // Le lien reste utilisable après un refus.
    expect(await apercuInvitation(db, inv.jeton)).not.toBeNull();
  });

  it('compte existant : ajoute les centres sans toucher au mot de passe', async () => {
    const e = mail('n7');
    const u = await db.utilisateur.create({
      data: { email: e, nom: 'E', prenom: 'E', motDePasseHash: 'hash-intact' },
    });
    const inv = await creerInvitation(db, gerant, {
      email: e,
      role: 'COLLABORATEUR',
      centreIds: [centreB],
    });
    expect((await apercuInvitation(db, inv.jeton))?.compteExistant).toBe(true);
    const r = await accepterInvitation(db, { jeton: inv.jeton });
    expect(r).toEqual({ utilisateurId: u.id, compteCree: false });
    const apres = await db.utilisateur.findUniqueOrThrow({ where: { id: u.id } });
    expect(apres.motDePasseHash).toBe('hash-intact');
  });

  it('renvoi : l’ancien lien ne fonctionne plus, le nouveau oui', async () => {
    const inv = await creerInvitation(db, gerant, {
      email: mail('n8'),
      role: 'COLLABORATEUR',
      centreIds: [centreA],
    });
    const nouveau = await renvoyerInvitation(db, gerant, inv.id);
    expect(await apercuInvitation(db, inv.jeton)).toBeNull();
    expect(await apercuInvitation(db, nouveau.jeton)).not.toBeNull();
  });

  it('une invitation expirée est refusée, puis un renvoi la réactive', async () => {
    const inv = await creerInvitation(db, gerant, {
      email: mail('n9'),
      role: 'COLLABORATEUR',
      centreIds: [centreA],
    });
    await db.invitation.update({
      where: { id: inv.id },
      data: { expireLe: new Date(Date.now() - 1000) },
    });
    await expect(
      accepterInvitation(db, { jeton: inv.jeton, nom: 'A', prenom: 'B', motDePasse }),
    ).rejects.toMatchObject({ code: 'LIEN_INVALIDE' });
    const nouveau = await renvoyerInvitation(db, gerant, inv.id);
    expect(await apercuInvitation(db, nouveau.jeton)).not.toBeNull();
  });

  it('annulation : le lien est coupé, et un tiers ne peut pas annuler', async () => {
    const inv = await creerInvitation(db, gerant, {
      email: mail('n10'),
      role: 'COLLABORATEUR',
      centreIds: [centreA],
    });
    await expect(annulerInvitation(db, responsable, inv.id)).rejects.toMatchObject({
      code: 'DROIT_REFUSE',
    });
    await annulerInvitation(db, gerant, inv.id);
    expect(await apercuInvitation(db, inv.jeton)).toBeNull();
    await expect(renvoyerInvitation(db, gerant, inv.id)).rejects.toMatchObject({
      code: 'DONNEES_INVALIDES',
    });
  });

  it('refuse d’inviter un compte du siège', async () => {
    const e = mail('n11');
    await db.utilisateur.create({
      data: { email: e, nom: 'S', prenom: 'S', motDePasseHash: 'x', roleGlobal: 'SIEGE_QUALITE' },
    });
    await expect(
      creerInvitation(db, gerant, { email: e, role: 'COLLABORATEUR', centreIds: [centreA] }),
    ).rejects.toMatchObject({ code: 'DOUBLON' });
  });
});
