import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../db';
import type { Acteur } from '../droits';
import { seuilsDepuisParametres } from '../referentiel/bareme';
import {
  changerActifCentre,
  creerCentre,
  creerRegion,
  creerSociete,
  ErreurAdministration,
  modifierSeuils,
} from './service';

// Nécessite une base PostgreSQL migrée (pnpm test:integration).
describe('administration en base', () => {
  const db = getDb();
  const suffixe = Date.now();
  let admin: Acteur = { id: '', actif: true, roleGlobal: 'ADMIN', affectations: [] };
  let siege: Acteur = admin;
  let seuilsInitiaux = { aPrioriser: 70, bienParti: 90 };

  beforeAll(async () => {
    const u = await db.utilisateur.create({
      data: {
        email: `test-admin-${suffixe}@exemple.fr`,
        nom: 'Test',
        prenom: 'Admin',
        motDePasseHash: 'x',
        roleGlobal: 'ADMIN',
      },
    });
    admin = { ...admin, id: u.id };
    siege = { ...admin, roleGlobal: 'SIEGE_QUALITE' };
    seuilsInitiaux = seuilsDepuisParametres(await db.parametre.findMany());
  });

  afterAll(async () => {
    await modifierSeuils(db, admin, seuilsInitiaux);
    await db.centre.deleteMany({ where: { nom: { startsWith: `Test-${suffixe}` } } });
    await db.societe.deleteMany({ where: { nom: { startsWith: `Test-${suffixe}` } } });
    await db.region.deleteMany({ where: { nom: { startsWith: `Test-${suffixe}` } } });
    await db.journalActivite.deleteMany({ where: { utilisateurId: admin.id } });
    await db.utilisateur.deleteMany({ where: { id: admin.id } });
    await db.$disconnect();
  });

  it('refuse toute écriture à un rôle autre que l’administrateur', async () => {
    await expect(
      creerSociete(db, siege, { nom: `Test-${suffixe}-x`, type: 'FRANCHISEE' }),
    ).rejects.toMatchObject({
      code: 'DROIT_REFUSE',
    });
    await expect(modifierSeuils(db, siege, seuilsInitiaux)).rejects.toMatchObject({
      code: 'DROIT_REFUSE',
    });
  });

  it('crée société, région et centre, journalisés, et refuse les doublons', async () => {
    const societe = await creerSociete(db, admin, {
      nom: `Test-${suffixe}-soc`,
      type: 'FRANCHISEE',
    });
    const region = await creerRegion(db, admin, { nom: `Test-${suffixe}-reg` });
    const centre = await creerCentre(db, admin, {
      nom: `Test-${suffixe}-c`,
      ville: 'Lyon',
      departement: '69',
      type: 'FRANCHISE',
      societeId: societe.id,
      regionId: region.id,
    });
    expect(centre.actif).toBe(true);
    const journal = await db.journalActivite.findMany({ where: { entiteId: centre.id } });
    expect(journal.map((j) => j.action)).toEqual(['CENTRE_CREE']);

    await expect(creerRegion(db, admin, { nom: `Test-${suffixe}-reg` })).rejects.toMatchObject({
      code: 'DOUBLON',
    });
  });

  it('valide les données et les références', async () => {
    await expect(creerSociete(db, admin, { nom: '  ', type: 'FRANCHISEE' })).rejects.toBeInstanceOf(
      ErreurAdministration,
    );
    await expect(
      creerCentre(db, admin, {
        nom: 'X',
        ville: 'Y',
        departement: '9',
        type: 'FRANCHISE',
        societeId: '00000000-0000-7000-8000-000000000002',
        regionId: '00000000-0000-7000-8000-000000000003',
      }),
    ).rejects.toMatchObject({ code: 'DONNEES_INVALIDES' });
  });

  it('désactive un centre sans le supprimer', async () => {
    const c = await db.centre.findFirstOrThrow({
      where: { nom: { startsWith: `Test-${suffixe}` } },
    });
    expect((await changerActifCentre(db, admin, c.id, false)).actif).toBe(false);
    expect(await db.centre.count({ where: { id: c.id } })).toBe(1);
  });

  it('modifie les seuils, refuse les seuils incohérents et journalise', async () => {
    await modifierSeuils(db, admin, { aPrioriser: 60, bienParti: 85 });
    expect(seuilsDepuisParametres(await db.parametre.findMany())).toEqual({
      aPrioriser: 60,
      bienParti: 85,
    });
    await expect(
      modifierSeuils(db, admin, { aPrioriser: 90, bienParti: 70 }),
    ).rejects.toMatchObject({
      code: 'DONNEES_INVALIDES',
    });
    expect(seuilsDepuisParametres(await db.parametre.findMany())).toEqual({
      aPrioriser: 60,
      bienParti: 85,
    });
  });
});
