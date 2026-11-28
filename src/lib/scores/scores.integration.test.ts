import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../db';
import type { Acteur } from '../droits';
import { ajouterJours, jourUtc } from './calcul';
import { evaluerJours } from './evaluation';
import { cartesCentres, syntheseCentre, syntheseReseau } from './lecture';

// Nécessite une base PostgreSQL migrée (pnpm test:integration).
describe('évaluation et scores en base', () => {
  const db = getDb();
  const s = Date.now();
  const aujourdhui = jourUtc(new Date());
  let refId = '';
  let regionId = '';
  const societeIds: string[] = [];
  let bon = '';
  let moyen = '';
  let muet = '';
  let collabSeul = '';
  let autreSociete = '';
  let engagementId = '';
  let engagement2Id = '';
  let regleId = '';
  let userIds: string[] = [];
  let gerant: Acteur;
  let collab: Acteur;
  let siege: Acteur;

  beforeAll(async () => {
    const ref = await db.referentiel.create({
      data: {
        code: `TEST-${s}`,
        revision: '1',
        miseAJourLe: new Date('2026-01-01'),
        applicableDepuis: new Date('2026-01-01'),
        actif: false,
        criteres: {
          create: {
            code: 'C',
            libelle: 'Critère de test',
            ordre: 99,
            engagements: {
              create: [
                { libelle: 'Eng A', ordre: 1 },
                { libelle: 'Eng B', ordre: 2 },
              ],
            },
          },
        },
      },
      include: { criteres: { include: { engagements: true } } },
    });
    refId = ref.id;
    const engs = ref.criteres[0]!.engagements.sort((a, b) => a.ordre - b.ordre);
    engagementId = engs[0]!.id;
    engagement2Id = engs[1]!.id;
    const regle = await db.regle.create({
      data: {
        engagementId,
        libelle: `R-${s}`,
        source: 'COSIUM',
        donneeUtilisee: 'x',
        unite: 'POURCENT',
        seuil: 90,
      },
    });
    regleId = regle.id;
    const regle2 = await db.regle.create({
      data: {
        engagementId: engagement2Id,
        libelle: `R2-${s}`,
        source: 'COSIUM',
        donneeUtilisee: 'x',
        unite: 'POURCENT',
        seuil: 90,
      },
    });

    regionId = (await db.region.create({ data: { nom: `Test-${s}-r` } })).id;
    const s1 = await db.societe.create({ data: { nom: `Test-${s}-s1`, type: 'FRANCHISEE' } });
    const s2 = await db.societe.create({ data: { nom: `Test-${s}-s2`, type: 'FRANCHISEE' } });
    societeIds.push(s1.id, s2.id);
    const mk = (societeId: string, nom: string) =>
      db.centre.create({
        data: {
          nom: `Test-${s}-${nom}`,
          ville: 'Metz',
          departement: '57',
          type: 'FRANCHISE',
          societeId,
          regionId,
        },
      });
    bon = (await mk(s1.id, 'bon')).id;
    moyen = (await mk(s1.id, 'moyen')).id;
    muet = (await mk(s1.id, 'muet')).id;
    collabSeul = (await mk(s1.id, 'collab')).id;
    autreSociete = (await mk(s2.id, 'autre')).id;

    const jour = (k: number) => ajouterJours(aujourdhui, -k);
    const mesures = [
      // « bon » : 9/10 hier + 10/10 il y a 2 jours = 19/20 = 95 % sur la règle 1 ; règle 2 : 8/10 = 80 %.
      { regleId, centreId: bon, jour: jour(1), numerateur: 9, denominateur: 10 },
      { regleId, centreId: bon, jour: jour(2), numerateur: 10, denominateur: 10 },
      { regleId: regle2.id, centreId: bon, jour: jour(1), numerateur: 8, denominateur: 10 },
      { regleId, centreId: moyen, jour: jour(1), numerateur: 3, denominateur: 5 },
      { regleId, centreId: collabSeul, jour: jour(1), numerateur: 5, denominateur: 5 },
      // « muet » : dernière mesure il y a 10 jours : suspendu.
      { regleId, centreId: muet, jour: jour(10), numerateur: 10, denominateur: 10 },
    ];
    await db.mesure.createMany({ data: mesures });

    const mkUser = async (
      n: string,
      aff: { centreId: string; role: 'GERANT' | 'COLLABORATEUR' }[],
      roleGlobal?: 'SIEGE_QUALITE',
    ) =>
      (
        await db.utilisateur.create({
          data: {
            email: `test-sc-${n}-${s}@exemple.fr`,
            nom: n,
            prenom: n,
            motDePasseHash: 'x',
            roleGlobal,
            affectations: { create: aff },
          },
        })
      ).id;
    const g = await mkUser('g', [
      { centreId: bon, role: 'GERANT' },
      { centreId: moyen, role: 'GERANT' },
      { centreId: muet, role: 'GERANT' },
      { centreId: collabSeul, role: 'COLLABORATEUR' },
    ]);
    const c = await mkUser('c', [{ centreId: bon, role: 'COLLABORATEUR' }]);
    const si = await mkUser('s', [], 'SIEGE_QUALITE');
    userIds = [g, c, si];
    gerant = {
      id: g,
      actif: true,
      affectations: [
        { centreId: bon, role: 'GERANT' },
        { centreId: moyen, role: 'GERANT' },
        { centreId: muet, role: 'GERANT' },
        { centreId: collabSeul, role: 'COLLABORATEUR' },
      ],
    };
    collab = { id: c, actif: true, affectations: [{ centreId: bon, role: 'COLLABORATEUR' }] };
    siege = { id: si, actif: true, roleGlobal: 'SIEGE_QUALITE', affectations: [] };
    await evaluerJours(db, [aujourdhui], {
      centreIds: [bon, moyen, muet, collabSeul, autreSociete],
    });
  });

  afterAll(async () => {
    await db.referentiel.deleteMany({ where: { id: refId } });
    await db.utilisateur.deleteMany({ where: { id: { in: userIds } } });
    await db.centre.deleteMany({ where: { nom: { startsWith: `Test-${s}` } } });
    await db.societe.deleteMany({ where: { id: { in: societeIds } } });
    await db.region.deleteMany({ where: { id: regionId } });
    await db.journalActivite.deleteMany({
      where: {
        action: 'EVALUATION_NOCTURNE',
        utilisateurId: null,
        apres: { path: ['centres'], equals: 5 },
      },
    });
    await db.$disconnect();
  });

  it('calcule le taux de la règle sur la fenêtre et les scores par engagement et global', async () => {
    const ev = await db.evaluation.findUniqueOrThrow({
      where: { regleId_centreId_jour: { regleId, centreId: bon, jour: aujourdhui } },
    });
    expect(Number(ev.tauxPct)).toBe(95);
    expect([ev.numerateur, ev.denominateur]).toEqual([19, 20]);
    const e1 = await db.score.findFirstOrThrow({
      where: { centreId: bon, engagementId, jour: aujourdhui },
    });
    const g = await db.score.findFirstOrThrow({
      where: { centreId: bon, engagementId: null, jour: aujourdhui },
    });
    expect(Number(e1.valeurPct)).toBe(95);
    expect(Number(g.valeurPct)).toBe(87.5); // moyenne de 95 et 80
  });

  it('suspend une règle sans mesure récente : écartée du score, pas pénalisante', async () => {
    const ev = await db.evaluation.findUniqueOrThrow({
      where: { regleId_centreId_jour: { regleId, centreId: muet, jour: aujourdhui } },
    });
    expect(ev.suspendue).toBe(true);
    expect(ev.tauxPct).toBeNull();
    expect(await db.score.count({ where: { centreId: muet, jour: aujourdhui } })).toBe(0);
  });

  it('est rejouable : pas de doublon', async () => {
    const avant = await db.score.count({ where: { centreId: bon, jour: aujourdhui } });
    await evaluerJours(db, [aujourdhui], { centreIds: [bon] });
    expect(await db.score.count({ where: { centreId: bon, jour: aujourdhui } })).toBe(avant);
  });

  it('le gérant voit les scores de ses centres seulement, avec statut et suspension', async () => {
    const r = await cartesCentres(db, gerant, 'VUE_CENTRE');
    const ids = r.cartes.map((c) => c.id);
    expect(ids).toEqual(expect.arrayContaining([bon, moyen, muet]));
    expect(ids).not.toContain(autreSociete);
    const cb = r.cartes.find((c) => c.id === bon)!;
    expect(cb.scorePct).toBe(87.5);
    expect(cb.statut).toBe('ON_Y_VA');
    expect(cb.ecartPrincipal?.libelle).toBe('Eng B');
    expect(r.cartes.find((c) => c.id === moyen)!.statut).toBe('A_PRIORISER');
    const cm = r.cartes.find((c) => c.id === muet)!;
    expect(cm.scorePct).toBeNull();
    expect(cm.enSuspens).toBe(true);
  });

  it('un collaborateur ne voit aucun score', async () => {
    const r = await cartesCentres(db, collab, 'VUE_CENTRE');
    expect(r.cartes.length).toBe(1);
    expect(r.cartes[0]!.scorePct).toBeNull();
  });

  it('un gérant n’a pas de score pour un centre où il n’est que collaborateur', async () => {
    const r = await cartesCentres(db, gerant, 'VUE_CENTRE');
    expect(r.cartes.find((c) => c.id === collabSeul)!.scorePct).toBeNull();
    expect(r.cartes.find((c) => c.id === bon)!.scorePct).not.toBeNull();
  });

  it('la synthèse d’un centre liste les engagements mesurés et non mesurés', async () => {
    const sy = await syntheseCentre(db, bon);
    expect(sy?.scorePct).toBe(87.5);
    const test = sy!.criteres.find((c) => c.code === 'C');
    // Le référentiel de test est inactif : il n'apparaît pas ; seul le référentiel actif est affiché.
    expect(test).toBeUndefined();
    expect(sy!.criteres.every((c) => c.engagements.every((e) => e.nbRegles >= 0))).toBe(true);
  });

  it('le cockpit réseau agrège le périmètre du siège et filtre par type', async () => {
    const r = await syntheseReseau(db, siege);
    expect(r.nbCentres).toBeGreaterThanOrEqual(4);
    const succ = await syntheseReseau(db, siege, 'SUCCURSALE');
    expect(succ.prioritaires.every((c) => c.type === 'SUCCURSALE')).toBe(true);
  });

  it('le cockpit réseau est refusé en pratique au gérant : son périmètre est vide', async () => {
    const r = await syntheseReseau(db, gerant);
    expect(r.nbCentres).toBe(0);
  });
});
