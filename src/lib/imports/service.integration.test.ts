import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AntivirusSimule, CHAINE_EICAR } from '../documents/antivirus';
import { getDb } from '../db';
import type { Acteur } from '../droits';
import { InMemoryStorageService } from '../stockage/memoire';
import { ajouterJours, jourUtc } from '../scores/calcul';
import { deposerImport, ErreurImport, type DepsImports } from './service';
import { surveillerImports } from './surveillance';

// Nécessite une base PostgreSQL migrée (pnpm test:integration).
describe('imports en base', () => {
  const db = getDb();
  const s = Date.now();
  const stockage = new InMemoryStorageService();
  const deps: DepsImports = {
    db,
    stockage,
    antivirus: new AntivirusSimule(),
    espace: 'ideal/test',
    clePseudonymisation: 'cle-de-test-pour-la-pseudonymisation-32+',
  };
  const debut = new Date();
  const periode = jourUtc(new Date()).toISOString().slice(0, 10);
  const veille = ajouterJours(jourUtc(new Date()), -1).toISOString().slice(0, 10);
  const CODE_C = `TC${s}`;
  const CODE_W = `TW${s}`;
  const EN_TETE = 'ref_dossier;date;regle;resultat';
  let refId = '';
  let regionId = '';
  let societeId = '';
  let centre = '';
  let centre2 = '';
  let userIds: string[] = [];
  let siege: Acteur;
  let gerant: Acteur;

  const csv = (...l: string[]) => Buffer.from([EN_TETE, ...l, ''].join('\n'));
  const deposer = (
    source: string,
    contenu: Buffer,
    options: { acteur?: Acteur; centreId?: string; nom?: string } = {},
  ) =>
    deposerImport(deps, options.acteur ?? siege, {
      source,
      centreId: options.centreId ?? centre,
      periode,
      nomFichier: options.nom ?? 'export.csv',
      contenu,
    });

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
            engagements: { create: [{ libelle: 'Eng A', ordre: 1 }] },
          },
        },
      },
      include: { criteres: { include: { engagements: true } } },
    });
    refId = ref.id;
    const engagementId = ref.criteres[0]!.engagements[0]!.id;
    for (const [code, source] of [
      [CODE_C, 'COSIUM'],
      [CODE_W, 'WIZZVILLE'],
    ] as const) {
      await db.regle.create({
        data: {
          engagementId,
          code,
          libelle: `R-${code}`,
          source,
          donneeUtilisee: 'x',
          unite: 'POURCENT',
          seuil: 90,
        },
      });
    }
    regionId = (await db.region.create({ data: { nom: `Test-${s}-r` } })).id;
    societeId = (await db.societe.create({ data: { nom: `Test-${s}-s`, type: 'FRANCHISEE' } })).id;
    const mk = async (nom: string) =>
      (
        await db.centre.create({
          data: {
            nom: `Test-${s}-${nom}`,
            ville: 'Metz',
            departement: '57',
            type: 'FRANCHISE',
            societeId,
            regionId,
          },
        })
      ).id;
    centre = await mk('a');
    centre2 = await mk('b');
    const mkUser = async (n: string, extra: object) =>
      (
        await db.utilisateur.create({
          data: {
            email: `test-imp-${n}-${s}@exemple.fr`,
            nom: n,
            prenom: n,
            motDePasseHash: 'x',
            ...extra,
          },
        })
      ).id;
    const si = await mkUser('s', { roleGlobal: 'SIEGE_QUALITE' });
    const g = await mkUser('g', {
      affectations: { create: [{ centreId: centre, role: 'GERANT' }] },
    });
    userIds = [si, g];
    siege = { id: si, actif: true, roleGlobal: 'SIEGE_QUALITE', affectations: [] };
    gerant = { id: g, actif: true, affectations: [{ centreId: centre, role: 'GERANT' }] };
  });

  afterAll(async () => {
    await db.mesure.deleteMany({ where: { centreId: { in: [centre, centre2] } } });
    await db.import.deleteMany({ where: { centreId: { in: [centre, centre2] } } });
    await db.dossier.deleteMany({ where: { centreId: { in: [centre, centre2] } } });
    await db.notification.deleteMany({
      where: { type: 'IMPORT_MANQUANT', createdAt: { gte: debut } },
    });
    await db.referentiel.deleteMany({ where: { id: refId } });
    await db.utilisateur.deleteMany({ where: { id: { in: userIds } } });
    await db.centre.deleteMany({ where: { nom: { startsWith: `Test-${s}` } } });
    await db.societe.deleteMany({ where: { id: societeId } });
    await db.region.deleteMany({ where: { id: regionId } });
    await db.$disconnect();
  });

  it('refuse le dépôt à un gérant, qui n’a pas le droit', async () => {
    await expect(
      deposer('COSIUM', csv(`D100;${veille};${CODE_C};1`), { acteur: gerant }),
    ).rejects.toMatchObject({
      code: 'INTROUVABLE',
    });
  });

  it('refuse un format non CSV et un virus, sans rien enregistrer', async () => {
    await expect(deposer('COSIUM', csv(), { nom: 'export.pdf' })).rejects.toMatchObject({
      code: 'FORMAT_REFUSE',
    });
    await expect(deposer('COSIUM', Buffer.from(CHAINE_EICAR))).rejects.toBeInstanceOf(ErreurImport);
    expect(await db.import.count({ where: { centreId: centre } })).toBe(0);
  });

  it('rejette un fichier avec une colonne de nom, sans stocker le fichier ni créer de dossier', async () => {
    const r = await deposer(
      'COSIUM',
      Buffer.from(`${EN_TETE};nom\nD100;${veille};${CODE_C};1;Martin\n`),
    );
    expect(r.statut).toBe('REJETE');
    expect(await db.mesure.count({ where: { centreId: centre } })).toBe(0);
    expect(await db.dossier.count({ where: { centreId: centre } })).toBe(0);
    const imp = await db.import.findUniqueOrThrow({ where: { id: r.id } });
    expect(imp.cleStockage).toBeNull();
    expect(imp.message).not.toContain('Martin');
  });

  it('importe un export valide : mesures agrégées, dossiers pseudonymisés, copie sans référence d’origine', async () => {
    const r = await deposer(
      'COSIUM',
      csv(`D100;${veille};${CODE_C};1`, `D101;${veille};${CODE_C};0`, `D102;${veille};${CODE_C};1`),
    );
    expect(r.statut).toBe('CONTROLE');
    expect(r.nbLignes).toBe(3);
    const m = await db.mesure.findMany({ where: { centreId: centre } });
    expect(m).toHaveLength(1);
    expect([m[0]!.numerateur, m[0]!.denominateur, m[0]!.importId]).toEqual([2, 3, r.id]);

    const dossiers = await db.dossier.findMany({ where: { centreId: centre } });
    expect(dossiers).toHaveLength(3);
    for (const d of dossiers) {
      expect(d.code).toMatch(/^P-/);
      expect(d.refHash).not.toMatch(/D10\d/);
    }
    const imp = await db.import.findUniqueOrThrow({ where: { id: r.id } });
    expect(imp.cleStockage).toMatch(/^\/cockpit-nf518\/ideal\/test\/imports\/cosium\//);
    const copie = await (async () => {
      const o = await stockage.get(imp.cleStockage!);
      const morceaux: Buffer[] = [];
      for await (const c of o.stream) morceaux.push(Buffer.from(c));
      return Buffer.concat(morceaux).toString('utf-8');
    })();
    expect(copie).not.toMatch(/D10\d/);
    expect(copie).toContain(dossiers[0]!.code);
    expect(r.apercu.join('\n')).not.toMatch(/D10\d/);
  });

  it('est idempotent : le même fichier rejoué ne double rien', async () => {
    const contenu = csv(
      `D100;${veille};${CODE_C};1`,
      `D101;${veille};${CODE_C};0`,
      `D102;${veille};${CODE_C};1`,
    );
    const r = await deposer('COSIUM', contenu);
    expect(r.dejaImporte).toBe(true);
    // Une seule ligne par logiciel, centre et période : le rejeté a été remplacé par l'import valide.
    expect(await db.import.count({ where: { centreId: centre } })).toBe(1);
    expect(await db.mesure.count({ where: { centreId: centre } })).toBe(1);
    expect(await db.dossier.count({ where: { centreId: centre } })).toBe(3);
  });

  it('rapproche Cosium et Wizzville : écart → à surveiller, corrigé → terminé', async () => {
    const w = await deposer(
      'WIZZVILLE',
      csv(`D100;${veille};${CODE_W};1`, `D101;${veille};${CODE_W};1`, `D999;${veille};${CODE_W};1`),
    );
    expect(w.statut).toBe('A_SURVEILLER');
    expect(w.nbSansEquivalent).toBe(2); // D102 côté Cosium, D999 côté Wizzville
    const cos = await db.import.findFirstOrThrow({
      where: { centreId: centre, source: 'COSIUM', statut: { not: 'REJETE' } },
    });
    expect(cos.statut).toBe('A_SURVEILLER');
    expect(cos.message).toContain('2 dossiers sans équivalent');

    const corrige = await deposer(
      'WIZZVILLE',
      csv(`D100;${veille};${CODE_W};1`, `D101;${veille};${CODE_W};1`, `D102;${veille};${CODE_W};0`),
    );
    expect(corrige.statut).toBe('CONTROLE');
    const cos2 = await db.import.findUniqueOrThrow({ where: { id: cos.id } });
    expect(cos2.statut).toBe('CONTROLE');
    expect(cos2.message).not.toContain('sans équivalent');
    // Le remplacement a retiré les mesures de l'ancien fichier Wizzville : une seule ligne par règle et jour.
    const mw = await db.mesure.findMany({ where: { centreId: centre, regle: { code: CODE_W } } });
    expect(mw).toHaveLength(1);
    expect([mw[0]!.numerateur, mw[0]!.denominateur]).toEqual([2, 3]);
  });

  it('donne le même code à un même dossier d’un logiciel à l’autre, et des codes différents d’un centre à l’autre', async () => {
    const a = await db.dossier.findMany({ where: { centreId: centre } });
    expect(new Set(a.map((d) => d.code)).size).toBe(a.length);
    await deposer('COSIUM', csv(`D100;${veille};${CODE_C};1`), { centreId: centre2 });
    const b = await db.dossier.findFirstOrThrow({ where: { centreId: centre2 } });
    expect(a.map((d) => d.code)).not.toContain(b.code);
  });

  it('rejette un export mal formé en conservant les mesures de l’ancien fichier', async () => {
    const r = await deposer('COSIUM', csv(`D100;${veille};INCONNUE;1`));
    expect(r.statut).toBe('REJETE');
    expect(r.erreurs[0]?.ligne).toBe(2);
    expect(
      await db.mesure.count({ where: { centreId: centre, regle: { code: CODE_C } } }),
    ).toBeGreaterThan(0);
  });

  it('signale « manquant » un centre sans export, une seule fois, et le résout à l’arrivée d’un export', async () => {
    const jour = ajouterJours(jourUtc(new Date()), 10);
    const b1 = await surveillerImports(db, jour, { centreIds: [centre, centre2] });
    expect(b1.manquants).toBe(4); // 2 centres × 2 logiciels, aucun récent à cette date
    const manq = await db.import.findMany({
      where: { centreId: { in: [centre, centre2] }, statut: 'MANQUANT' },
    });
    expect(manq).toHaveLength(4);
    const notif = await db.notification.findMany({
      where: { utilisateurId: siege.id, type: 'IMPORT_MANQUANT' },
    });
    expect(notif).toHaveLength(1);
    expect(notif[0]!.message).not.toMatch(/D\d{3}/);

    await surveillerImports(db, jour, { centreIds: [centre, centre2] });
    expect(
      await db.import.count({ where: { centreId: { in: [centre, centre2] }, statut: 'MANQUANT' } }),
    ).toBe(4);
    expect(
      await db.notification.count({ where: { utilisateurId: siege.id, type: 'IMPORT_MANQUANT' } }),
    ).toBe(1);

    // Un export tardif résout le manquant de ce centre et de ce logiciel.
    await deposer('COSIUM', csv(`D200;${veille};${CODE_C};1`), { centreId: centre2 });
    expect(
      await db.import.count({ where: { centreId: centre2, source: 'COSIUM', statut: 'MANQUANT' } }),
    ).toBe(0);
    expect(
      await db.import.count({
        where: { centreId: centre2, source: 'WIZZVILLE', statut: 'MANQUANT' },
      }),
    ).toBe(1);
  });
});
