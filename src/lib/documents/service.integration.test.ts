import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../db';
import type { Acteur } from '../droits';
import { InMemoryStorageService } from '../stockage/memoire';
import { AntivirusSimule, CHAINE_EICAR } from './antivirus';
import {
  type DepsDocuments,
  deposerDocument,
  envoyerAuSiege,
  ErreurDocument,
  journalOuvertures,
  listerDocuments,
  ouvrirDocument,
  refuserDocument,
  validerDocument,
} from './service';

// Nécessite une base PostgreSQL migrée (pnpm test:integration).
describe('documents en base', () => {
  const db = getDb();
  const p = `Doc-${Date.now()}`;
  const stockage = new InMemoryStorageService();
  const deps: DepsDocuments = {
    db,
    stockage,
    antivirus: new AntivirusSimule(),
    espace: 'ideal/dev',
  };
  const pdf = (t = 'a') => Buffer.from(`%PDF-1.7 ${t}`);

  let c1 = '';
  let c2 = '';
  let gerant: Acteur;
  let siege: Acteur;
  let gerantAilleurs: Acteur;
  let collab: Acteur;
  let referent: Acteur;
  const userIds: string[] = [];

  const creerUtilisateur = async (cle: string, extra: Partial<Acteur> = {}) => {
    const u = await db.utilisateur.create({
      data: { email: `${p}-${cle}@exemple.fr`, nom: cle, prenom: 'Test', motDePasseHash: 'x' },
    });
    userIds.push(u.id);
    return { id: u.id, actif: true, affectations: [], ...extra } as Acteur;
  };

  beforeAll(async () => {
    const societe = await db.societe.create({ data: { nom: `${p}-soc`, type: 'FRANCHISEE' } });
    const region = await db.region.create({ data: { nom: `${p}-reg` } });
    const mk = (nom: string) =>
      db.centre.create({
        data: {
          nom: `${p}-${nom}`,
          ville: 'V',
          departement: '42',
          type: 'FRANCHISE',
          societeId: societe.id,
          regionId: region.id,
        },
      });
    c1 = (await mk('c1')).id;
    c2 = (await mk('c2')).id;
    gerant = await creerUtilisateur('gerant', { affectations: [{ centreId: c1, role: 'GERANT' }] });
    collab = await creerUtilisateur('collab', {
      affectations: [{ centreId: c1, role: 'COLLABORATEUR' }],
    });
    gerantAilleurs = await creerUtilisateur('ailleurs', {
      affectations: [{ centreId: c2, role: 'GERANT' }],
    });
    siege = await creerUtilisateur('siege', { roleGlobal: 'SIEGE_QUALITE' });
    referent = await creerUtilisateur('referent', { roleGlobal: 'REFERENT_QUALITE' });
  });

  afterAll(async () => {
    const docs = await db.document.findMany({
      where: { centre: { nom: { startsWith: p } } },
      select: { id: true },
    });
    const ids = docs.map((d) => d.id);
    await db.accesDocument.deleteMany({ where: { documentId: { in: ids } } });
    await db.documentVersion.deleteMany({ where: { documentId: { in: ids } } });
    await db.document.deleteMany({ where: { id: { in: ids } } });
    await db.journalActivite.deleteMany({ where: { utilisateurId: { in: userIds } } });
    await db.centre.deleteMany({ where: { nom: { startsWith: p } } });
    await db.societe.deleteMany({ where: { nom: { startsWith: p } } });
    await db.region.deleteMany({ where: { nom: { startsWith: p } } });
    await db.utilisateur.deleteMany({ where: { id: { in: userIds } } });
    await db.$disconnect();
  });

  const lire = async (r: Awaited<ReturnType<typeof ouvrirDocument>>) => {
    const morceaux: Buffer[] = [];
    for await (const m of r!.stream) morceaux.push(Buffer.from(m));
    return Buffer.concat(morceaux).toString();
  };
  const code = (promesse: Promise<unknown>) =>
    promesse.then(
      () => 'OK',
      (e: unknown) => (e instanceof ErreurDocument ? e.code : 'AUTRE'),
    );

  let docId = '';
  let privateId = '';

  it('dépose un document : brouillon visible du centre, clé de stockage opaque, journal sans nom de fichier', async () => {
    const r = await deposerDocument(deps, gerant, {
      centreId: c1,
      nomFichier: 'Dupont-certificat.pdf',
      contenu: pdf('v1'),
      titre: 'Certificat',
    });
    docId = r.documentId;
    const d = await db.document.findUniqueOrThrow({
      where: { id: docId },
      include: { versions: true },
    });
    expect([d.statut, d.visibilite, d.versions.length]).toEqual(['BROUILLON', 'CENTRE', 1]);
    const v = d.versions[0]!;
    expect(v.cleStockage).toBe(`/cockpit-nf518/ideal/dev/documents/${c1}/${docId}/v1`);
    expect(v.cleStockage).not.toMatch(/Dupont|certificat/i);
    expect(await stockage.exists(v.cleStockage)).toBe(true);
    const journal = await db.journalActivite.findMany({ where: { entiteId: docId } });
    expect(JSON.stringify(journal)).not.toMatch(/Dupont/);
  });

  it('refuse un exécutable déguisé, un virus, un fichier vide, trop gros, et un dépôt hors périmètre', async () => {
    expect(
      await code(
        deposerDocument(deps, gerant, {
          centreId: c1,
          nomFichier: 'a.pdf',
          contenu: Buffer.from('MZ\x90 prog'),
          titre: 'x',
        }),
      ),
    ).toBe('FORMAT_REFUSE');
    expect(
      await code(
        deposerDocument(deps, gerant, {
          centreId: c1,
          nomFichier: 'a.pdf',
          contenu: Buffer.from(`%PDF-1.7 ${CHAINE_EICAR}`),
          titre: 'x',
        }),
      ),
    ).toBe('VIRUS');
    expect(
      await code(
        deposerDocument(deps, gerant, {
          centreId: c1,
          nomFichier: 'a.pdf',
          contenu: Buffer.alloc(0),
          titre: 'x',
        }),
      ),
    ).toBe('FORMAT_REFUSE');
    expect(
      await code(
        deposerDocument(deps, gerant, {
          centreId: c1,
          nomFichier: 'a.pdf',
          contenu: Buffer.concat([pdf(), Buffer.alloc(26 * 1024 * 1024)]),
          titre: 'x',
        }),
      ),
    ).toBe('TROP_VOLUMINEUX');
    expect(
      await code(
        deposerDocument(deps, gerant, {
          centreId: c2,
          nomFichier: 'a.pdf',
          contenu: pdf(),
          titre: 'x',
        }),
      ),
    ).toBe('INTROUVABLE');
    expect(
      await code(
        deposerDocument(deps, collab, {
          centreId: c1,
          nomFichier: 'a.pdf',
          contenu: pdf(),
          titre: 'x',
        }),
      ),
    ).toBe('INTROUVABLE');
  });

  it('nettoie le stockage si l’écriture en base échoue', async () => {
    const fantome: Acteur = { ...gerant, id: '00000000-0000-7000-8000-00000000dead' };
    const avant: string[] = [];
    for await (const o of stockage.list('/')) avant.push(o.key);
    await expect(
      deposerDocument(deps, fantome, {
        centreId: c1,
        nomFichier: 'a.pdf',
        contenu: pdf('orphelin'),
        titre: 'x',
      }),
    ).rejects.toBeDefined();
    const apres: string[] = [];
    for await (const o of stockage.list('/')) apres.push(o.key);
    expect(apres.sort()).toEqual(avant.sort());
  });

  it('le brouillon n’est visible ni du siège, ni d’un autre centre', async () => {
    expect(await ouvrirDocument(deps, siege, docId, 'VOIR')).toBeNull();
    expect(await ouvrirDocument(deps, gerantAilleurs, docId, 'VOIR')).toBeNull();
    expect(await ouvrirDocument(deps, collab, docId, 'VOIR')).toBeNull();
    expect(await lire(await ouvrirDocument(deps, gerant, docId, 'VOIR'))).toContain('v1');
  });

  it('envoyé au siège : le siège peut l’ouvrir, avec journal ENVOYE_SIEGE ; un autre centre non', async () => {
    await envoyerAuSiege(db, gerant, docId);
    expect(await code(envoyerAuSiege(db, gerant, docId))).toBe('TRANSITION_INTERDITE');
    expect(await code(envoyerAuSiege(db, gerantAilleurs, docId))).toBe('INTROUVABLE');
    expect(await lire(await ouvrirDocument(deps, siege, docId, 'TELECHARGER'))).toContain('v1');
    expect(await ouvrirDocument(deps, gerantAilleurs, docId, 'VOIR')).toBeNull();
    expect(await ouvrirDocument(deps, collab, docId, 'VOIR')).toBeNull();
    const acces = await db.accesDocument.findMany({
      where: { documentId: docId, utilisateurId: siege.id },
    });
    expect(acces.map((a) => [a.action, a.contexte])).toEqual([['TELECHARGER', 'ENVOYE_SIEGE']]);
  });

  it('refus motivé, puis nouvelle version : retour en brouillon, anciennes versions réservées', async () => {
    expect(await code(refuserDocument(db, siege, docId, ' '))).toBe('DONNEES_INVALIDES');
    expect(await code(refuserDocument(db, gerant, docId, 'Illisible'))).toBe('INTROUVABLE');
    await refuserDocument(db, siege, docId, 'Illisible');
    expect((await db.document.findUniqueOrThrow({ where: { id: docId } })).motifRefus).toBe(
      'Illisible',
    );

    const v2 = await deposerDocument(deps, gerant, {
      centreId: c1,
      nomFichier: 'b.pdf',
      contenu: pdf('v2'),
      documentId: docId,
    });
    expect(v2.numero).toBe(2);
    const d = await db.document.findUniqueOrThrow({ where: { id: docId } });
    expect([d.statut, d.visibilite, d.motifRefus]).toEqual(['BROUILLON', 'CENTRE', null]);
    expect(await lire(await ouvrirDocument(deps, gerant, docId, 'VOIR'))).toContain('v2');
    expect(await lire(await ouvrirDocument(deps, gerant, docId, 'VOIR', 1))).toContain('v1');
    expect(await ouvrirDocument(deps, collab, docId, 'VOIR', 1)).toBeNull();
  });

  it('valide un document envoyé ; une nouvelle version n’est pas permise pendant la validation', async () => {
    await envoyerAuSiege(db, gerant, docId);
    expect(
      await code(
        deposerDocument(deps, gerant, {
          centreId: c1,
          nomFichier: 'c.pdf',
          contenu: pdf('v3'),
          documentId: docId,
        }),
      ),
    ).toBe('TRANSITION_INTERDITE');
    await validerDocument(db, referent, docId);
    expect((await db.document.findUniqueOrThrow({ where: { id: docId } })).statut).toBe('VALIDE');
    expect(await code(validerDocument(db, referent, docId))).toBe('TRANSITION_INTERDITE');
  });

  it('un document d’un autre centre ne peut pas recevoir une version par le centre voisin', async () => {
    expect(
      await code(
        deposerDocument(deps, gerantAilleurs, {
          centreId: c2,
          nomFichier: 'x.pdf',
          contenu: pdf(),
          documentId: docId,
        }),
      ),
    ).toBe('INTROUVABLE');
  });

  it('un document privé de la qualité reste fermé au centre, et un centre ne peut pas choisir cette visibilité', async () => {
    expect(
      await code(
        deposerDocument(deps, gerant, {
          centreId: c1,
          nomFichier: 'p.pdf',
          contenu: pdf(),
          titre: 'x',
          visibilite: 'PRIVE_QUALITE',
        }),
      ),
    ).toBe('DROIT_REFUSE');
    const prive = await deposerDocument(deps, siege, {
      centreId: c1,
      nomFichier: 'p.pdf',
      contenu: pdf('prive'),
      titre: 'Note interne',
      visibilite: 'PRIVE_QUALITE',
    });
    privateId = prive.documentId;
    expect(await ouvrirDocument(deps, gerant, privateId, 'VOIR')).toBeNull();
    expect(await ouvrirDocument(deps, referent, privateId, 'VOIR')).not.toBeNull();
  });

  it('le gérant liste ses documents ; un autre centre n’en voit aucun ; le journal est filtré', async () => {
    const centre = {
      id: c1,
      regionId: (await db.centre.findUniqueOrThrow({ where: { id: c1 } })).regionId,
      type: 'FRANCHISE' as const,
    };
    expect((await listerDocuments(db, gerant, centre)).map((d) => d.id)).toEqual([docId]);
    expect(await listerDocuments(db, gerantAilleurs, centre)).toEqual([]);
    expect((await listerDocuments(db, siege, centre)).map((d) => d.id).sort()).toEqual(
      [docId, privateId].sort(),
    );
    const titres = (await journalOuvertures(db, gerant, c1)).map((l) => l.document.titre);
    expect(titres).not.toContain('Note interne');
    const j = await journalOuvertures(db, gerant, c1);
    expect(j.length).toBeGreaterThan(0);
    expect(await journalOuvertures(db, gerantAilleurs, c1)).toEqual([]);
    expect(await journalOuvertures(db, collab, c1)).toEqual([]);
  });

  it('preuve d’un engagement : le collaborateur du centre l’ouvre, pas un autre centre', async () => {
    const eng = await db.engagement.findFirst({ select: { id: true } });
    if (!eng) return; // base vide : aucun engagement à rattacher
    const r = await deposerDocument(deps, gerant, {
      centreId: c1,
      nomFichier: 'preuve.pdf',
      contenu: pdf('preuve'),
      titre: 'Preuve engagement',
      engagementId: eng.id,
    });
    expect(await lire(await ouvrirDocument(deps, collab, r.documentId, 'VOIR'))).toContain(
      'preuve',
    );
    expect(await ouvrirDocument(deps, collab, r.documentId, 'VOIR', 1)).not.toBeNull();
    expect(await ouvrirDocument(deps, gerantAilleurs, r.documentId, 'VOIR')).toBeNull();
    await db.accesDocument.deleteMany({ where: { documentId: r.documentId } });
    await db.documentVersion.deleteMany({ where: { documentId: r.documentId } });
    await db.document.delete({ where: { id: r.documentId } });
  });
});
