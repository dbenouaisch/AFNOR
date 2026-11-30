import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CourrierMemoire } from '../courrier/memoire';
import { getDb } from '../db';
import type { Acteur } from '../droits';
import { accepterInvitation, creerInvitation } from '../equipe/invitations';
import {
  changerEtatFranchise,
  creerFranchise,
  detacherCentre,
  ficheFranchise,
  listerFranchises,
  modifierCentre,
  modifierEmail,
  modifierIdentite,
  rattacherCentre,
  transfererCentre,
} from './service';

// Nécessite une base PostgreSQL migrée (pnpm test:integration).
describe('référentiel des franchisés en base', () => {
  const db = getDb();
  const s = Date.now();
  const mail = (n: string) => `test-fr-${n}-${s}@exemple.fr`;
  const courrier = new CourrierMemoire();
  const deps = { db, courrier, urlApp: 'https://cockpit.exemple.fr' };
  const motDePasse = 'un-mot-de-passe-solide-1';
  let admin: Acteur;
  let referent: Acteur;
  let gerantActeur: Acteur;
  let regionId = '';
  let societeId = '';
  const c: Record<string, string> = {};

  const jetonDuDernierMail = () => {
    const texte = courrier.envoyes.at(-1)!.texte;
    return decodeURIComponent(/invitation\/(\S+)/.exec(texte)![1]!);
  };
  /** Un franchisé dont le compte existe (invitation acceptée), propriétaire des centres donnés. */
  async function franchiseAvecCompte(nom: string, centres: string[]) {
    const { id } = await creerFranchise(deps, admin, {
      nom,
      prenom: 'P',
      email: mail(nom),
      telephone: '06 12 34 56 78',
      centreIds: centres,
    });
    const r = await accepterInvitation(db, {
      jeton: jetonDuDernierMail(),
      nom,
      prenom: 'P',
      motDePasse,
    });
    return { id, utilisateurId: r.utilisateurId };
  }
  const gerantDe = async (centreId: string) =>
    (await db.affectation.findMany({ where: { centreId, role: 'GERANT' } })).map(
      (a) => a.utilisateurId,
    );

  beforeAll(async () => {
    regionId = (await db.region.create({ data: { nom: `Test-${s}-r` } })).id;
    societeId = (await db.societe.create({ data: { nom: `Test-${s}-s`, type: 'FRANCHISEE' } })).id;
    for (const [k, type] of [
      ['a', 'FRANCHISE'],
      ['b', 'FRANCHISE'],
      ['c', 'FRANCHISE'],
      ['d', 'FRANCHISE'],
      ['e', 'FRANCHISE'],
      ['f', 'FRANCHISE'],
      ['g', 'FRANCHISE'],
      ['h', 'FRANCHISE'],
      ['i', 'FRANCHISE'],
      ['j', 'FRANCHISE'],
      ['k', 'FRANCHISE'],
      ['l', 'FRANCHISE'],
      ['m', 'FRANCHISE'],
      ['n', 'FRANCHISE'],
      ['suc', 'SUCCURSALE'],
    ] as const) {
      c[k] = (
        await db.centre.create({
          data: {
            nom: `Test-${s}-${k}`,
            ville: 'Lyon',
            departement: '69',
            type,
            societeId,
            regionId,
          },
        })
      ).id;
    }
    const mk = async (n: string, roleGlobal?: 'ADMIN' | 'REFERENT_QUALITE') =>
      db.utilisateur.create({
        data: { email: mail(n), nom: n, prenom: n, motDePasseHash: 'x', roleGlobal },
      });
    admin = {
      id: (await mk('admin', 'ADMIN')).id,
      actif: true,
      roleGlobal: 'ADMIN',
      affectations: [],
    };
    referent = {
      id: (await mk('ref', 'REFERENT_QUALITE')).id,
      actif: true,
      roleGlobal: 'REFERENT_QUALITE',
      affectations: [],
    };
    gerantActeur = {
      id: (await mk('g0')).id,
      actif: true,
      affectations: [{ centreId: c.h!, role: 'GERANT' }],
    };
  });

  afterAll(async () => {
    const users = await db.utilisateur.findMany({
      where: { email: { startsWith: 'test-fr-', endsWith: `-${s}@exemple.fr` } },
    });
    const ids = users.map((u) => u.id);
    const centreIds = Object.values(c);
    await db.franchise.deleteMany({
      where: {
        OR: [{ utilisateurId: { in: ids } }, { emailInvite: { endsWith: `-${s}@exemple.fr` } }],
      },
    });
    await db.invitation.deleteMany({ where: { email: { endsWith: `-${s}@exemple.fr` } } });
    await db.notification.deleteMany({ where: { utilisateurId: { in: ids } } });
    await db.journalActivite.deleteMany({ where: { utilisateurId: { in: ids } } });
    await db.affectation.deleteMany({ where: { centreId: { in: centreIds } } });
    await db.utilisateur.deleteMany({ where: { id: { in: ids } } });
    await db.centre.deleteMany({ where: { id: { in: centreIds } } });
    await db.societe.deleteMany({ where: { id: societeId } });
    await db.region.deleteMany({ where: { id: regionId } });
    await db.$disconnect();
  });

  it('refuse le référent en écriture et le gérant en lecture', async () => {
    await expect(
      creerFranchise(deps, referent, {
        nom: 'x',
        prenom: 'y',
        email: mail('x'),
        telephone: '0612345678',
        centreIds: [c.a!],
      }),
    ).rejects.toMatchObject({ code: 'DROIT_REFUSE' });
    await expect(listerFranchises(db, gerantActeur)).rejects.toMatchObject({
      code: 'DROIT_REFUSE',
    });
    await expect(listerFranchises(db, referent)).resolves.toBeInstanceOf(Array);
  });

  it('crée un franchisé : fiche, possessions ouvertes, invitation GERANT sur ses centres', async () => {
    const { id } = await creerFranchise(deps, admin, {
      nom: 'Dupont',
      prenom: 'Marie',
      email: mail('dupont'),
      telephone: '06 12 34 56 78',
      centreIds: [c.a!, c.b!],
    });
    const fiche = await db.franchise.findUniqueOrThrow({ where: { id } });
    expect(fiche.telephone).toBe('+33612345678');
    const ouvertes = await db.possession.findMany({ where: { franchiseId: id, fin: null } });
    expect(ouvertes.map((p) => p.centreId).sort()).toEqual([c.a!, c.b!].sort());
    const inv = await db.invitation.findFirstOrThrow({
      where: { email: mail('dupont'), statut: 'ENVOYEE' },
    });
    expect(inv.role).toBe('GERANT');
    expect([...inv.centreIds].sort()).toEqual([c.a!, c.b!].sort());
  });

  it('refuse une succursale et un centre déjà possédé', async () => {
    const base = { nom: 'x', prenom: 'y', telephone: '0612345678' };
    await expect(
      creerFranchise(deps, admin, { ...base, email: mail('n1'), centreIds: [c.suc!] }),
    ).rejects.toMatchObject({ code: 'DONNEES_INVALIDES' });
    await expect(
      creerFranchise(deps, admin, { ...base, email: mail('n2'), centreIds: [c.a!] }),
    ).rejects.toMatchObject({ code: 'CONFLIT' });
  });

  it('refuse un e-mail déjà utilisé, et un téléphone invalide', async () => {
    const base = { nom: 'x', prenom: 'y', telephone: '0612345678', centreIds: [c.c!] };
    await expect(
      creerFranchise(deps, admin, { ...base, email: mail('dupont') }),
    ).rejects.toMatchObject({
      code: 'DOUBLON',
    });
    await expect(
      creerFranchise(deps, admin, { ...base, email: mail('admin') }),
    ).rejects.toMatchObject({
      code: 'DOUBLON',
    });
    await expect(
      creerFranchise(deps, admin, { ...base, email: mail('tel'), telephone: '123' }),
    ).rejects.toMatchObject({ code: 'DONNEES_INVALIDES' });
  });

  it('à l’acceptation, la fiche est liée au compte et l’e-mail provisoire disparaît', async () => {
    const { id, utilisateurId } = await franchiseAvecCompte('martin', [c.c!]);
    const fiche = await db.franchise.findUniqueOrThrow({ where: { id } });
    expect(fiche).toMatchObject({
      utilisateurId,
      emailInvite: null,
      nomProvisoire: null,
      prenomProvisoire: null,
    });
    expect(await gerantDe(c.c!)).toEqual([utilisateurId]);
  });

  it('rattacher ouvre l’accès GERANT ; détacher le ferme et date la fin', async () => {
    const { id, utilisateurId } = await franchiseAvecCompte('durand', [c.d!]);
    await rattacherCentre(db, admin, id, c.e!);
    expect(await gerantDe(c.e!)).toEqual([utilisateurId]);
    const le = new Date('2026-12-01T00:00:00Z');
    await detacherCentre(db, admin, id, c.e!, le);
    expect(await gerantDe(c.e!)).toEqual([]);
    const p = await db.possession.findFirstOrThrow({ where: { franchiseId: id, centreId: c.e! } });
    expect(p.fin?.toISOString().slice(0, 10)).toBe('2026-12-01');
  });

  it('rattacher avant acceptation : l’invitation est étendue, l’accès s’ouvre à l’acceptation', async () => {
    const { id } = await creerFranchise(deps, admin, {
      nom: 'Petit',
      prenom: 'L',
      email: mail('petit'),
      telephone: '0612345678',
      centreIds: [c.f!],
    });
    await rattacherCentre(db, admin, id, c.g!);
    const r = await accepterInvitation(db, {
      jeton: jetonDuDernierMail(),
      nom: 'Petit',
      prenom: 'L',
      motDePasse,
    });
    expect(await gerantDe(c.f!)).toEqual([r.utilisateurId]);
    expect(await gerantDe(c.g!)).toEqual([r.utilisateurId]);
  });

  it('refuse de détacher le dernier centre', async () => {
    const fiche = await db.franchise.findFirstOrThrow({
      where: { possessions: { some: { centreId: c.c! } } },
    });
    await expect(detacherCentre(db, admin, fiche.id, c.c!)).rejects.toMatchObject({
      code: 'DONNEES_INVALIDES',
    });
  });

  it('deux rattachements concurrents du même centre : un seul réussit', async () => {
    const f1 = await db.franchise.findFirstOrThrow({
      where: { possessions: { some: { centreId: c.c! } } },
    });
    const f2 = await db.franchise.findFirstOrThrow({
      where: { possessions: { some: { centreId: c.d! } } },
    });
    const r = await Promise.allSettled([
      rattacherCentre(db, admin, f1.id, c.e!),
      rattacherCentre(db, admin, f2.id, c.e!),
    ]);
    expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    const echec = r.find((x) => x.status === 'rejected') as PromiseRejectedResult;
    expect(echec.reason).toMatchObject({ code: 'CONFLIT' });
    expect(await db.possession.count({ where: { centreId: c.e!, fin: null } })).toBe(1);
  });

  it('transférer garde l’équipe et change le gérant', async () => {
    const proprio = await db.possession.findFirstOrThrow({ where: { centreId: c.e!, fin: null } });
    const ancien = await db.franchise.findUniqueOrThrow({ where: { id: proprio.franchiseId } });
    const nouveau = await db.franchise.findFirstOrThrow({
      where: {
        id: { not: ancien.id },
        utilisateurId: { not: null },
        possessions: { some: { fin: null } },
      },
    });
    const resp = await db.utilisateur.create({
      data: {
        email: mail('resp'),
        nom: 'R',
        prenom: 'R',
        motDePasseHash: 'x',
        affectations: { create: [{ centreId: c.e!, role: 'RESPONSABLE' }] },
      },
    });
    await transfererCentre(db, admin, c.e!, nouveau.id);
    expect(await gerantDe(c.e!)).toEqual([nouveau.utilisateurId]);
    expect(await db.affectation.count({ where: { utilisateurId: resp.id, centreId: c.e! } })).toBe(
      1,
    );
    expect(await db.possession.count({ where: { centreId: c.e! } })).toBeGreaterThanOrEqual(2);
  });

  it('modifier l’e-mail : refusé si pris, sinon sessions révoquées et deux e-mails envoyés', async () => {
    const f = await db.franchise.findFirstOrThrow({
      where: { utilisateur: { email: mail('martin') } },
      include: { utilisateur: true },
    });
    await expect(modifierEmail(deps, admin, f.id, mail('admin'))).rejects.toMatchObject({
      code: 'DOUBLON',
    });
    expect(
      (await db.utilisateur.findUniqueOrThrow({ where: { id: f.utilisateurId! } })).email,
    ).toBe(mail('martin'));
    const avant = courrier.envoyes.length;
    await modifierEmail(deps, admin, f.id, mail('martin2').toUpperCase());
    const u = await db.utilisateur.findUniqueOrThrow({ where: { id: f.utilisateurId! } });
    expect(u.email).toBe(mail('martin2'));
    expect(u.versionJeton).toBe(f.utilisateur!.versionJeton + 1);
    expect(
      courrier.envoyes
        .slice(avant)
        .map((m) => m.a)
        .sort(),
    ).toEqual([mail('martin'), mail('martin2')].sort());
  });

  it('désactiver ne retire que les accès liés aux possessions', async () => {
    const f = await db.franchise.findFirstOrThrow({
      where: { utilisateur: { email: mail('durand') } },
    });
    await db.affectation.create({
      data: { utilisateurId: f.utilisateurId!, centreId: c.h!, role: 'GERANT' },
    });
    await changerEtatFranchise(db, admin, f.id, false);
    expect(await db.possession.count({ where: { franchiseId: f.id, fin: null } })).toBe(0);
    expect(
      await db.affectation.count({ where: { utilisateurId: f.utilisateurId!, centreId: c.d! } }),
    ).toBe(0);
    expect(
      await db.affectation.count({ where: { utilisateurId: f.utilisateurId!, centreId: c.h! } }),
    ).toBe(1);
    expect(
      (await db.utilisateur.findUniqueOrThrow({ where: { id: f.utilisateurId! } })).actif,
    ).toBe(false);
    expect((await db.franchise.findUniqueOrThrow({ where: { id: f.id } })).actif).toBe(false);
  });

  it('modifier un centre : code unique en majuscules, téléphone normalisé', async () => {
    await modifierCentre(db, admin, c.a!, { code: 'rn-01', telephone: '04 77 00 00 00' });
    expect(await db.centre.findUniqueOrThrow({ where: { id: c.a! } })).toMatchObject({
      code: 'RN-01',
      telephone: '+33477000000',
    });
    await expect(modifierCentre(db, admin, c.b!, { code: 'RN-01' })).rejects.toMatchObject({
      code: 'DOUBLON',
    });
    await db.centre.update({ where: { id: c.a! }, data: { code: null } });
  });

  it('liste et fiche : e-mail lu depuis le compte, jamais de jeton', async () => {
    const liste = await listerFranchises(db, admin);
    const martin = liste.find((l) => l.email === mail('martin2'));
    expect(martin).toMatchObject({ compte: 'ACTIF', telephone: '+33612345678' });
    const dupont = liste.find((l) => l.email === mail('dupont'));
    expect(dupont).toMatchObject({ compte: 'INVITE', nom: 'Dupont', prenom: 'Marie' });
    const fiche = await ficheFranchise(db, admin, martin!.id);
    expect(fiche?.historique.length).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify({ liste, fiche })).not.toContain('jetonHash');
  });

  const depsEnPanne = {
    ...deps,
    courrier: {
      envoyer: async () => {
        throw new Error('SMTP indisponible');
      },
    },
  };
  const invite = (n: string, centreId: string) =>
    creerFranchise(deps, admin, {
      nom: n,
      prenom: 'P',
      email: mail(n),
      telephone: '0612345678',
      centreIds: [centreId],
    });

  it('un e-mail d’invitation qui échoue ne bloque pas un nouvel essai', async () => {
    const e = {
      nom: 'Echec',
      prenom: 'P',
      email: mail('echec'),
      telephone: '0612345678',
      centreIds: [c.i!],
    };
    await expect(creerFranchise(depsEnPanne, admin, e)).rejects.toThrow();
    await expect(creerFranchise(deps, admin, e)).resolves.toHaveProperty('id');
  });

  it('changer l’adresse d’un invité : un échec d’envoi garde l’ancienne et permet de réessayer', async () => {
    const { id } = await invite('chg', c.j!);
    await expect(modifierEmail(depsEnPanne, admin, id, mail('chg2'))).rejects.toThrow();
    expect((await db.franchise.findUniqueOrThrow({ where: { id } })).emailInvite).toBe(mail('chg'));
    const avant = courrier.envoyes.length;
    await modifierEmail(deps, admin, id, mail('chg2'));
    expect((await db.franchise.findUniqueOrThrow({ where: { id } })).emailInvite).toBe(
      mail('chg2'),
    );
    expect(courrier.envoyes.length).toBe(avant + 1);
  });

  it('un invité désactivé puis réactivé reçoit une nouvelle invitation au rattachement', async () => {
    const { id } = await invite('react', c.k!);
    await changerEtatFranchise(db, admin, id, false);
    await changerEtatFranchise(db, admin, id, true);
    await rattacherCentre(db, admin, id, c.l!, undefined, deps);
    const inv = await db.invitation.findFirst({
      where: { email: mail('react'), statut: 'ENVOYEE' },
    });
    expect(inv?.centreIds).toContain(c.l!);
  });

  it('l’acceptation ne retire pas un accès de gérant à un centre jamais possédé', async () => {
    await invite('zz', c.m!);
    await db.invitation.updateMany({ where: { email: mail('zz') }, data: { statut: 'ANNULEE' } });
    const inv = await creerInvitation(db, admin, {
      email: mail('zz'),
      role: 'GERANT',
      centreIds: [c.m!, c.h!],
    });
    const r = await accepterInvitation(db, { jeton: inv.jeton, nom: 'Z', prenom: 'Z', motDePasse });
    expect(await gerantDe(c.h!)).toContain(r.utilisateurId);
  });

  it('changer l’adresse d’un invité dont un centre est désactivé ne plante pas', async () => {
    const { id } = await invite('inact', c.n!);
    await rattacherCentre(db, admin, id, c.i!).catch(() => undefined);
    await db.centre.update({ where: { id: c.n! }, data: { actif: false } });
    await expect(modifierEmail(deps, admin, id, mail('inact2'))).resolves.toBeUndefined();
    await db.centre.update({ where: { id: c.n! }, data: { actif: true } });
  });

  it('changer l’e-mail invalide les liens de réinitialisation en cours', async () => {
    const f = await db.franchise.findFirstOrThrow({
      where: { utilisateur: { email: mail('martin2') } },
    });
    const lien = await db.reinitialisationMotDePasse.create({
      data: {
        utilisateurId: f.utilisateurId!,
        jetonHash: `test-${s}-reinit`,
        expireLe: new Date(Date.now() + 3_600_000),
      },
    });
    await modifierEmail(deps, admin, f.id, mail('martin3'));
    expect(
      (await db.reinitialisationMotDePasse.findUniqueOrThrow({ where: { id: lien.id } })).utiliseLe,
    ).not.toBeNull();
  });

  it('modifier le nom et le prénom : sur le compte s’il existe, sinon sur la fiche ; refusé au référent', async () => {
    const f = await db.franchise.findFirstOrThrow({
      where: { utilisateur: { email: mail('martin3') } },
    });
    await expect(
      modifierIdentite(db, referent, f.id, { nom: 'X', prenom: 'Y' }),
    ).rejects.toMatchObject({ code: 'DROIT_REFUSE' });
    await expect(
      modifierIdentite(db, admin, f.id, { nom: ' ', prenom: 'Y' }),
    ).rejects.toMatchObject({
      code: 'DONNEES_INVALIDES',
    });
    await modifierIdentite(db, admin, f.id, { nom: ' Martin-Roux ', prenom: 'Léa' });
    expect(
      await db.utilisateur.findUniqueOrThrow({ where: { id: f.utilisateurId! } }),
    ).toMatchObject({
      nom: 'Martin-Roux',
      prenom: 'Léa',
    });
    // Fiche encore invitée (pas de compte) : le nom provisoire est modifié.
    const { id } = await db.franchise.findFirstOrThrow({ where: { emailInvite: mail('react') } });
    await modifierIdentite(db, admin, id, { nom: 'Provisoire', prenom: 'Nom' });
    const fiche = await ficheFranchise(db, admin, id);
    expect(fiche).toMatchObject({ nom: 'Provisoire', prenom: 'Nom' });
  });
});
