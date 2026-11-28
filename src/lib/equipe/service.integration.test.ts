import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../db';
import type { Acteur } from '../droits';
import { changerRole, invitationsEnCours, matriceEquipe, retirerAcces } from './service';
import { creerInvitation } from './invitations';

// Nécessite une base PostgreSQL migrée (pnpm test:integration).
describe('matrice d’équipe en base', () => {
  const db = getDb();
  const s = Date.now();
  const mail = (n: string) => `test-eq-${n}-${s}@exemple.fr`;
  let gerant: Acteur;
  let responsable: Acteur;
  let siege: Acteur;
  let c1 = '';
  let c2 = '';
  let cAutre = '';
  let regionId = '';
  let collabId = '';
  const societeIds: string[] = [];

  beforeAll(async () => {
    regionId = (await db.region.create({ data: { nom: `Test-${s}-r` } })).id;
    const s1 = await db.societe.create({ data: { nom: `Test-${s}-s1`, type: 'FRANCHISEE' } });
    const s2 = await db.societe.create({ data: { nom: `Test-${s}-s2`, type: 'FRANCHISEE' } });
    societeIds.push(s1.id, s2.id);
    const mk = (societeId: string, nom: string) =>
      db.centre.create({
        data: {
          nom: `Test-${s}-${nom}`,
          ville: 'Nice',
          departement: '06',
          type: 'FRANCHISE',
          societeId,
          regionId,
        },
      });
    c1 = (await mk(s1.id, 'a')).id;
    c2 = (await mk(s1.id, 'b')).id;
    cAutre = (await mk(s2.id, 'x')).id;
    const user = (
      n: string,
      aff: { centreId: string; role: 'GERANT' | 'RESPONSABLE' | 'COLLABORATEUR' }[],
      roleGlobal?: 'SIEGE_QUALITE',
    ) =>
      db.utilisateur.create({
        data: {
          email: mail(n),
          nom: n,
          prenom: n,
          motDePasseHash: 'x',
          roleGlobal,
          affectations: { create: aff },
        },
      });
    const g = await user('gerant', [
      { centreId: c1, role: 'GERANT' },
      { centreId: c2, role: 'GERANT' },
    ]);
    const r = await user('resp', [{ centreId: c1, role: 'RESPONSABLE' }]);
    // Un collaborateur présent dans deux sociétés : le gérant ne doit voir que ses centres.
    const co = await user('collab', [
      { centreId: c1, role: 'COLLABORATEUR' },
      { centreId: cAutre, role: 'COLLABORATEUR' },
    ]);
    const si = await user('siege', [], 'SIEGE_QUALITE');
    collabId = co.id;
    gerant = {
      id: g.id,
      actif: true,
      affectations: [
        { centreId: c1, role: 'GERANT' },
        { centreId: c2, role: 'GERANT' },
      ],
    };
    responsable = { id: r.id, actif: true, affectations: [{ centreId: c1, role: 'RESPONSABLE' }] };
    siege = { id: si.id, actif: true, roleGlobal: 'SIEGE_QUALITE', affectations: [] };
  });

  afterAll(async () => {
    const users = await db.utilisateur.findMany({
      where: { email: { startsWith: 'test-eq-', endsWith: `-${s}@exemple.fr` } },
    });
    const ids = users.map((u) => u.id);
    await db.invitation.deleteMany({ where: { inviteParId: { in: ids } } });
    await db.journalActivite.deleteMany({ where: { utilisateurId: { in: ids } } });
    await db.utilisateur.deleteMany({ where: { id: { in: ids } } });
    await db.centre.deleteMany({ where: { nom: { startsWith: `Test-${s}` } } });
    await db.societe.deleteMany({ where: { id: { in: societeIds } } });
    await db.region.deleteMany({ where: { id: regionId } });
    await db.$disconnect();
  });

  it('le gérant ne voit que les centres de sa société, et seulement les rôles qui s’y trouvent', async () => {
    const m = await matriceEquipe(db, gerant);
    expect(m.centres.map((c) => c.id).sort()).toEqual([c1, c2].sort());
    expect(m.peutEcrire).toBe(true);
    const collab = m.personnes.find((p) => p.id === collabId)!;
    expect(Object.keys(collab.roles)).toEqual([c1]);
  });

  it('le responsable voit son centre en lecture seule', async () => {
    const m = await matriceEquipe(db, responsable);
    expect(m.centres.map((c) => c.id)).toEqual([c1]);
    expect(m.peutEcrire).toBe(false);
    await expect(
      changerRole(db, responsable, { utilisateurId: collabId, centreId: c1, role: 'RESPONSABLE' }),
    ).rejects.toMatchObject({ code: 'DROIT_REFUSE' });
    expect(await invitationsEnCours(db, responsable)).toEqual([]);
  });

  it('le siège n’a pas accès à l’équipe', async () => {
    await expect(matriceEquipe(db, siege)).rejects.toMatchObject({ code: 'DROIT_REFUSE' });
  });

  it('le gérant change un rôle mais jamais dans le centre d’une autre société', async () => {
    await changerRole(db, gerant, { utilisateurId: collabId, centreId: c1, role: 'RESPONSABLE' });
    const a = await db.affectation.findUniqueOrThrow({
      where: { utilisateurId_centreId: { utilisateurId: collabId, centreId: c1 } },
    });
    expect(a.role).toBe('RESPONSABLE');
    await expect(
      changerRole(db, gerant, { utilisateurId: collabId, centreId: cAutre, role: 'GERANT' }),
    ).rejects.toMatchObject({ code: 'DROIT_REFUSE' });
    await expect(
      changerRole(db, gerant, { utilisateurId: collabId, centreId: c1, role: 'ADMIN' }),
    ).rejects.toMatchObject({ code: 'DONNEES_INVALIDES' });
  });

  it('refuse de modifier son propre accès', async () => {
    await expect(
      retirerAcces(db, gerant, { utilisateurId: gerant.id, centreId: c1 }),
    ).rejects.toMatchObject({ code: 'DONNEES_INVALIDES' });
  });

  it('retirer le dernier accès coupe la session ; les autres sociétés ne sont pas touchées', async () => {
    const co = await db.utilisateur.create({
      data: {
        email: mail('seul'),
        nom: 'S',
        prenom: 'S',
        motDePasseHash: 'x',
        affectations: { create: [{ centreId: c2, role: 'COLLABORATEUR' }] },
      },
    });
    await retirerAcces(db, gerant, { utilisateurId: co.id, centreId: c2 });
    expect((await db.utilisateur.findUniqueOrThrow({ where: { id: co.id } })).versionJeton).toBe(1);
    await retirerAcces(db, gerant, { utilisateurId: collabId, centreId: c1 });
    const reste = await db.affectation.findMany({ where: { utilisateurId: collabId } });
    expect(reste.map((a) => a.centreId)).toEqual([cAutre]);
    expect((await db.utilisateur.findUniqueOrThrow({ where: { id: collabId } })).versionJeton).toBe(
      0,
    );
  });

  it('liste les invitations en cours du périmètre du gérant', async () => {
    await creerInvitation(db, gerant, {
      email: mail('inv'),
      role: 'COLLABORATEUR',
      centreIds: [c1],
    });
    const l = await invitationsEnCours(db, gerant);
    expect(l.some((i) => i.email === mail('inv') && i.statut === 'ENVOYEE')).toBe(true);
  });
});
