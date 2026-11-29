import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CourrierMemoire } from '../courrier/memoire';
import { getDb } from '../db';
import type { Acteur } from '../droits';
import { inviterGerants, listerInvitationsGerants, renvoyerInvitationGerant } from './gerants';
import { accepterInvitation } from './invitations';

// Nécessite une base PostgreSQL migrée (pnpm test:integration).
describe('invitation des gérants par le siège', () => {
  const db = getDb();
  const s = Date.now();
  const mail = (n: string) => `test-ger-${n}-${s}@exemple.fr`;
  const courrier = new CourrierMemoire();
  const deps = { db, courrier, urlApp: 'https://cockpit.exemple' };
  let siege: Acteur;
  let gerant: Acteur;
  let regionId = '';
  let societeId = '';
  const motDePasse = 'un-mot-de-passe-solide-1';

  beforeAll(async () => {
    regionId = (await db.region.create({ data: { nom: `Test-${s}-r` } })).id;
    societeId = (await db.societe.create({ data: { nom: `Test-${s}-s`, type: 'FRANCHISEE' } })).id;
    for (const nom of ['Roanne', 'Firminy', 'Brest']) {
      await db.centre.create({
        data: {
          nom: `Test-${s}-${nom}`,
          ville: 'X',
          departement: '42',
          type: 'FRANCHISE',
          societeId,
          regionId,
        },
      });
    }
    const u = await db.utilisateur.create({
      data: {
        email: mail('siege'),
        nom: 'S',
        prenom: 'S',
        motDePasseHash: 'x',
        roleGlobal: 'SIEGE_QUALITE',
      },
    });
    siege = { id: u.id, actif: true, roleGlobal: 'SIEGE_QUALITE', affectations: [] };
    const g = await db.utilisateur.create({
      data: { email: mail('gerant'), nom: 'G', prenom: 'G', motDePasseHash: 'x' },
    });
    gerant = { id: g.id, actif: true, affectations: [] };
  });

  afterAll(async () => {
    const users = await db.utilisateur.findMany({
      where: { email: { startsWith: 'test-ger-', endsWith: `-${s}@exemple.fr` } },
    });
    const ids = users.map((u) => u.id);
    await db.notification.deleteMany({ where: { utilisateurId: { in: ids } } });
    await db.invitation.deleteMany({ where: { email: { endsWith: `-${s}@exemple.fr` } } });
    await db.journalActivite.deleteMany({ where: { utilisateurId: { in: ids } } });
    await db.affectation.deleteMany({ where: { utilisateurId: { in: ids } } });
    await db.utilisateur.deleteMany({ where: { id: { in: ids } } });
    await db.centre.deleteMany({ where: { nom: { startsWith: `Test-${s}` } } });
    await db.societe.deleteMany({ where: { id: societeId } });
    await db.region.deleteMany({ where: { id: regionId } });
    await db.$disconnect();
  });

  const nom = (c: string) => `Test-${s}-${c}`;

  it('refuse à un gérant d’inviter par liste', async () => {
    await expect(
      inviterGerants(deps, gerant, [{ centre: nom('Roanne'), email: mail('x') }]),
    ).rejects.toMatchObject({ code: 'DROIT_REFUSE' });
  });

  it('traite chaque ligne seule : centre inconnu, e-mail invalide et doublon n’arrêtent pas le reste', async () => {
    const r = await inviterGerants(deps, siege, [
      { centre: nom('Roanne'), email: mail('r') },
      { centre: nom('Firminy').toUpperCase(), email: mail('f') },
      { centre: 'Centre qui n’existe pas', email: mail('z') },
      { centre: nom('Brest'), email: 'pas-une-adresse' },
      { centre: nom('Roanne'), email: mail('r') },
    ]);
    expect(r.map((x) => x.etat)).toEqual(['ENVOYEE', 'ENVOYEE', 'ERREUR', 'ERREUR', 'ERREUR']);
    expect(r[2]!.message).toMatch(/inconnu/);
    expect(courrier.envoyes).toHaveLength(2);
    expect(courrier.envoyes[0]!.texte).toContain('https://cockpit.exemple/invitation/');
    expect(courrier.envoyes[0]!.texte).toMatch(/gérant/);
  });

  it('refuse une seconde invitation en cours pour la même adresse', async () => {
    const r = await inviterGerants(deps, siege, [{ centre: nom('Roanne'), email: mail('r') }]);
    expect(r[0]!.etat).toBe('ERREUR');
    expect(r[0]!.message).toMatch(/déjà en cours/);
  });

  it('suit les invitations : en attente, puis expirée (déduite de la date) et renvoyée', async () => {
    const attendues = (await listerInvitationsGerants(db, siege)).filter((i) =>
      i.email.endsWith(`-${s}@exemple.fr`),
    );
    expect(attendues).toHaveLength(2);
    expect(attendues.every((i) => i.statut === 'ENVOYEE')).toBe(true);
    await expect(listerInvitationsGerants(db, gerant)).rejects.toMatchObject({
      code: 'DROIT_REFUSE',
    });

    const cible = attendues.find((i) => i.email === mail('r'))!;
    await db.invitation.update({
      where: { id: cible.id },
      data: { expireLe: new Date(Date.now() - 1000) },
    });
    const liste = await listerInvitationsGerants(db, siege);
    expect(liste.find((i) => i.id === cible.id)!.statut).toBe('EXPIREE');

    const avant = courrier.envoyes.length;
    await renvoyerInvitationGerant(deps, siege, cible.id);
    expect(courrier.envoyes).toHaveLength(avant + 1);
    expect((await listerInvitationsGerants(db, siege)).find((i) => i.id === cible.id)!.statut).toBe(
      'ENVOYEE',
    );
  });

  it('le gérant invité crée son compte avec son centre', async () => {
    const dernier = courrier.envoyes.filter((c) => c.a === mail('r')).at(-1)!;
    const jeton = decodeURIComponent(/\/invitation\/([^\s"]+)/.exec(dernier.texte)![1]!);
    const r = await accepterInvitation(db, { jeton, nom: 'Roux', prenom: 'Régis', motDePasse });
    expect(r.compteCree).toBe(true);
    const aff = await db.affectation.findMany({ where: { utilisateurId: r.utilisateurId } });
    expect(aff).toHaveLength(1);
    expect(aff[0]!.role).toBe('GERANT');
  });
});
