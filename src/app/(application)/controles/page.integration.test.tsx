import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { getDb } from '@/lib/db';
import type { Acteur } from '@/lib/droits';

// La garde est doublée (l'acteur vient normalement du cookie de session) ; la base et le registre sont réels.
const garde = vi.hoisted(() => ({ acteur: null as unknown }));
vi.mock('@/lib/acces/garde', () => ({
  exigerDroit: async () => garde.acteur,
  exigerSession: async () => garde.acteur,
}));
vi.mock('next/cache', () => ({ revalidatePath: () => {} }));
// notFound() lève une erreur que Next intercepte ; ici on la laisse remonter.
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
}));

const { default: PageControles } = await import('./page');
const { default: PageVerification } = await import('./[centreId]/[engagementId]/page');
const { basculerApplicabilite } = await import('./actions');

const rendre = async (params: Record<string, string> = {}, acteur?: Acteur) => {
  if (acteur) garde.acteur = acteur;
  return renderToStaticMarkup(await PageControles({ searchParams: Promise.resolve(params) }));
};
const rendreCouple = async (centreId: string, engagementId: string, acteur: Acteur) => {
  garde.acteur = acteur;
  return renderToStaticMarkup(
    await PageVerification({ params: Promise.resolve({ centreId, engagementId }) }),
  );
};

// Nécessite une base PostgreSQL migrée avec le référentiel actif (pnpm test:integration).
describe('page Contrôles', () => {
  const db = getDb();
  const s = Date.now();
  let regionA = '';
  let regionB = '';
  let societeId = '';
  let c1 = '';
  let c2 = '';
  let c3 = '';
  let userId = '';
  let nbEngagements = 0;
  let engs: string[] = [];
  let referentielId = '';
  let docOk = '';
  let docRetire = '';
  let siege: Acteur;
  let collab: Acteur;
  let gerant: Acteur;
  let directeur: Acteur;

  beforeAll(async () => {
    regionA = (await db.region.create({ data: { nom: `Test-${s}-ra` } })).id;
    regionB = (await db.region.create({ data: { nom: `Test-${s}-rb` } })).id;
    societeId = (await db.societe.create({ data: { nom: `Test-${s}-s`, type: 'FRANCHISEE' } })).id;
    const mk = async (
      n: string,
      regionId: string,
      type: 'FRANCHISE' | 'SUCCURSALE' = 'SUCCURSALE',
    ) =>
      (
        await db.centre.create({
          data: {
            nom: `Test-${s}-${n}`,
            ville: 'Metz',
            departement: '57',
            type,
            societeId,
            regionId,
          },
        })
      ).id;
    c1 = await mk('c1', regionA);
    c2 = await mk('c2', regionA);
    c3 = await mk('c3', regionB);
    userId = (
      await db.utilisateur.create({
        data: { email: `test-ctl-${s}@exemple.fr`, nom: 'C', prenom: 'C', motDePasseHash: 'x' },
      })
    ).id;
    // Référentiel actif propre au test : la base de la CI n'est pas amorcée.
    referentielId = (
      await db.referentiel.create({
        data: {
          code: `TEST-CTL-${s}`,
          revision: '1',
          miseAJourLe: new Date(),
          applicableDepuis: new Date(),
          criteres: {
            create: {
              code: 'C1',
              libelle: `Test-${s}-critère`,
              ordre: 0,
              engagements: {
                create: [1, 2, 3, 4, 5, 6].map((i) => ({ libelle: `Test-${s}-e${i}`, ordre: i })),
              },
            },
          },
        },
      })
    ).id;
    nbEngagements = await db.engagement.count({
      where: { critere: { referentiel: { actif: true } } },
    });
    engs = (
      await db.engagement.findMany({
        where: { critere: { referentielId } },
        orderBy: [{ critere: { ordre: 'asc' } }, { ordre: 'asc' }],
        select: { id: true },
        take: 5,
      })
    ).map((e) => e.id);
    const jour = (d: number) => new Date(Date.UTC(2026, 10, 30) + d * 86_400_000);
    const maintenant = new Date();
    const auj = new Date(
      Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth(), maintenant.getUTCDate()),
    );
    const rel = (d: number) => new Date(auj.getTime() + d * 86_400_000);
    void jour;
    const doc = async (engagementId: string, supprime: boolean, prive = false) => {
      const d = await db.document.create({
        data: {
          centreId: c1,
          engagementId,
          titre: prive ? `Test-${s}-prive` : `Test-${s}-doc`,
          deposePar: userId,
          statut: 'VALIDE',
          supprimeLe: supprime ? new Date() : null,
          visibilite: prive ? 'PRIVE_QUALITE' : 'CENTRE',
        },
      });
      const v = await db.documentVersion.create({
        data: {
          documentId: d.id,
          numero: 3,
          nomFichier: 'a.pdf',
          typeMime: 'application/pdf',
          tailleOctets: 1,
          sha256: 'x',
          cleStockage: `test-${s}-${d.id}`,
          deposePar: userId,
        },
      });
      return { d: d.id, v: v.id };
    };
    const verif = (
      engagementId: string,
      extra: { documentVersionId?: string; echeance: Date; verifieLe?: Date; sansPreuve?: boolean },
    ) =>
      db.verification.create({
        data: {
          centreId: c1,
          engagementId,
          verifiePar: userId,
          verifieLe: rel(-2),
          origineEcheance: 'DUREE_ENGAGEMENT',
          sansPreuve: !extra.documentVersionId,
          ...extra,
        },
      });
    const ok = await doc(engs[0]!, false);
    docOk = ok.d;
    await verif(engs[0]!, { documentVersionId: ok.v, echeance: rel(300) });
    // Historique de engs[0] : une preuve que le collaborateur ne peut pas lire, une version disparue.
    const prive = await doc(engs[0]!, false, true);
    await verif(engs[0]!, { documentVersionId: prive.v, echeance: rel(200), verifieLe: rel(-10) });
    await verif(engs[0]!, { echeance: rel(100), verifieLe: rel(-20), sansPreuve: false });
    const retire = await doc(engs[1]!, true);
    docRetire = retire.d;
    await verif(engs[1]!, { documentVersionId: retire.v, echeance: rel(300) });
    await verif(engs[2]!, { echeance: rel(300) });
    await verif(engs[3]!, { echeance: rel(-5) });
    await db.applicabiliteEngagement.create({
      data: { centreId: c1, engagementId: engs[4]!, decidePar: userId, motif: 'test' },
    });
    siege = { id: userId, actif: true, roleGlobal: 'SIEGE_QUALITE', affectations: [] };
    collab = { id: userId, actif: true, affectations: [{ centreId: c1, role: 'COLLABORATEUR' }] };
    gerant = { id: userId, actif: true, affectations: [{ centreId: c1, role: 'GERANT' }] };
    directeur = {
      id: userId,
      actif: true,
      roleGlobal: 'DIRECTEUR_REGIONAL',
      regionId: regionA,
      affectations: [],
    };
  });

  afterAll(async () => {
    const where = { centreId: { in: [c1, c2, c3] } };
    await db.verification.deleteMany({ where });
    await db.applicabiliteEngagement.deleteMany({ where });
    await db.documentVersion.deleteMany({ where: { document: where } });
    await db.document.deleteMany({ where });
    await db.centre.deleteMany({ where: { id: { in: [c1, c2, c3] } } });
    await db.societe.delete({ where: { id: societeId } });
    await db.region.deleteMany({ where: { id: { in: [regionA, regionB] } } });
    await db.utilisateur.delete({ where: { id: userId } });
    await db.referentiel.delete({ where: { id: referentielId } });
  });

  it('le référentiel actif contient des engagements', () => {
    expect(nbEngagements).toBeGreaterThan(0);
  });

  it('siège : matrice avec compteurs par statut', async () => {
    const html = await rendre({}, siege);
    expect(html).toContain('Matrice des contrôles');
    expect(html).toContain('Nombre de contrôles par statut');
    for (const c of [c1, c2, c3]) expect(html).toContain(`centre=${c}`);
    // Hors des 5 couples de c1 amorcés plus haut, chaque couple de test est « Jamais vérifié ».
    const jamais = /data-statut="JAMAIS">(\d+)</.exec(html);
    expect(Number(jamais?.[1])).toBeGreaterThanOrEqual(3 * nbEngagements - 5);
  });

  it('collaborateur : vue de son centre seulement, une ligne par engagement, bouton Vérifier', async () => {
    const html = await rendre({}, collab);
    expect(html).not.toContain('Matrice des contrôles');
    expect(html).toContain(`Test-${s}-c1`);
    expect(html).not.toContain(`Test-${s}-c2`);
    // Une ligne par engagement ; la ligne « non applicable » n'a pas de bouton.
    expect(html.match(/>Vérifier</g)).toHaveLength(nbEngagements - 1);
    expect(html).toContain(`href="/controles/${c1}/`);
  });

  it('collaborateur : un autre centre est introuvable', async () => {
    await expect(rendre({ vue: 'centre', centre: c2 }, collab)).rejects.toThrow('NOT_FOUND');
  });

  it('siège : bouton Vérifier sur chaque engagement applicable ; directeur régional : aucun', async () => {
    const html = await rendre({ vue: 'centre', centre: c1 }, siege);
    expect(html).toContain(`Test-${s}-c1`);
    // Un engagement de c1 est non applicable : pas de bouton sur sa ligne.
    expect(html.match(/>Vérifier</g)).toHaveLength(nbEngagements - 1);
    const dir = await rendre({ vue: 'centre', centre: c1 }, directeur);
    expect(dir).not.toContain('>Vérifier<');
  });

  it('directeur régional : seulement les centres de sa région', async () => {
    const html = await rendre({}, directeur);
    expect(html).toContain('Matrice des contrôles');
    expect(html).toContain(`centre=${c1}`);
    expect(html).toContain(`centre=${c2}`);
    expect(html).not.toContain(`centre=${c3}`);
  });

  it('colonne Preuve : version vérifiée, preuve retirée, sans preuve', async () => {
    const html = await rendre({ vue: 'centre', centre: c1 }, collab);
    expect(html).toContain(`href="/api/documents/${docOk}/view?v=3"`);
    expect(html).not.toContain(`/api/documents/${docRetire}/`);
    expect(html).toContain('preuve retirée');
    expect(html).toMatch(/_doux_[a-z0-9]+">sans preuve</);
  });

  it('compteurs avec des statuts autres que « jamais vérifié »', async () => {
    const html = await rendre({ vue: 'centre', centre: c1 }, collab);
    const n = (statut: string) =>
      Number(new RegExp(`data-statut="${statut}">(\\d+)<`).exec(html)?.[1]);
    expect(n('A_JOUR')).toBe(2);
    expect(n('SANS_PREUVE')).toBe(1);
    expect(n('ECHU')).toBe(1);
    // « Non applicable » n'est pas un compteur : il reste visible dans la liste.
    expect(html).not.toContain('data-statut="NON_APPLICABLE"');
    expect(html).toContain('Non applicable');
    // Part à jour : 2 sur les engagements applicables du centre (tous sauf 1 non applicable).
    expect(html).toContain(`2 sur ${nbEngagements - 1} contrôles applicables`);
    expect(n('JAMAIS')).toBe(nbEngagements - 5);
  });

  it('NON_APPLICABLE : libellé affiché et pas de bouton Vérifier sur cette ligne', async () => {
    const html = await rendre({ vue: 'centre', centre: c1, statut: 'NON_APPLICABLE' }, collab);
    expect(html).toContain('Non applicable');
    expect(html).not.toContain('>Vérifier<');
    expect(html).not.toContain(`/controles/${c1}/${engs[4]}`);
  });

  it('filtre de statut : seules les lignes du statut restent', async () => {
    const html = await rendre({ vue: 'centre', centre: c1, statut: 'ECHU' }, collab);
    expect(html.match(/>Vérifier</g)).toHaveLength(1);
    expect(html).toContain(`href="/controles/${c1}/${engs[3]}"`);
  });

  it('vue engagement : une ligne par centre', async () => {
    const html = await rendre({ vue: 'engagement', engagement: engs[0]! }, siege);
    const corps = html.split('<tbody>')[1]!;
    for (const c of [c1, c2, c3]) expect(corps).toContain(`centre=${c}`);
    expect(corps.match(/<tr>/g)!.length).toBeGreaterThanOrEqual(3);
    expect(corps).toContain('À jour');
  });

  it('applicabilité : proposée au siège, pas au collaborateur', async () => {
    const siegeHtml = await rendre({ vue: 'centre', centre: c1 }, siege);
    expect(siegeHtml).toContain('<summary>Non applicable</summary>');
    expect(siegeHtml).toContain('Rendre applicable');
    const collabHtml = await rendre({ vue: 'centre', centre: c1 }, collab);
    expect(collabHtml).not.toContain('<summary>Non applicable</summary>');
    expect(collabHtml).not.toContain('Rendre applicable');
  });

  it('le siège marque un couple non applicable (motif requis) puis le rend applicable', async () => {
    garde.acteur = siege;
    const f = (o: Record<string, string>) => {
      const d = new FormData();
      for (const [k, v] of Object.entries({ centreId: c1, engagementId: engs[2]!, ...o })) {
        d.set(k, v);
      }
      return d;
    };
    const filtre = { vue: 'centre', centre: c1, statut: 'NON_APPLICABLE' };
    const avant = await rendre(filtre, siege);
    expect(await basculerApplicabilite({}, f({ applicable: '0' }))).toEqual({
      erreur: 'Indiquez un motif.',
    });
    expect(await basculerApplicabilite({}, f({ applicable: '0', motif: 'Pas de salle' }))).toEqual(
      {},
    );
    const apres = await rendre(filtre, siege);
    expect(apres.match(/>Rendre applicable</g)!.length).toBe(
      (avant.match(/>Rendre applicable</g) ?? []).length + 1,
    );
    expect(await basculerApplicabilite({}, f({ applicable: '1' }))).toEqual({});
    const fin = await rendre(filtre, siege);
    expect(fin.match(/>Rendre applicable</g)!.length).toBe(
      (avant.match(/>Rendre applicable</g) ?? []).length,
    );
  });

  it('filtre de région : matrice et vue engagement, régions du périmètre proposées', async () => {
    const tout = await rendre({}, siege);
    expect(tout).toContain(`<option value="${regionA}">Test-${s}-ra</option>`);
    expect(tout).toContain(`<option value="${regionB}">Test-${s}-rb</option>`);
    const b = await rendre({ region: regionB }, siege);
    expect(b).toContain('Matrice des contrôles');
    expect(b).toContain(`centre=${c3}`);
    expect(b).not.toContain(`centre=${c1}`);
    expect(b).not.toContain(`centre=${c2}`);
    const a = await rendre({ vue: 'engagement', engagement: engs[0]!, region: regionA }, siege);
    const corps = a.split('<tbody>')[1]!;
    expect(corps).toContain(`centre=${c1}`);
    expect(corps).toContain(`centre=${c2}`);
    expect(corps).not.toContain(`centre=${c3}`);
    // Le directeur régional ne se voit proposer que sa région.
    const dir = await rendre({}, directeur);
    expect(dir).toContain(`<option value="${regionA}">`);
    expect(dir).not.toContain(`<option value="${regionB}">`);
  });

  it('matrice : une cellule ouvre la page du couple et signale « sans preuve » même échue', async () => {
    const html = await rendre({ region: regionA }, siege);
    expect(html).toContain(`href="/controles?vue=centre&amp;centre=${c1}"`);
    const cellule = (e: string) =>
      new RegExp(`href="/controles/${c1}/${e}"[^>]*>(.*?)</a>`).exec(html)?.[1] ?? '';
    // engs[3] : dernière vérification sans preuve, échue.
    expect(cellule(engs[3]!)).toContain('Échu, sans preuve');
    expect(cellule(engs[3]!)).toMatch(/_marqueSansPreuve_/);
    // engs[0] : avec preuve ; engs[2] : « Validé sans preuve » suffit.
    expect(cellule(engs[0]!)).not.toContain('_marqueSansPreuve_');
    expect(cellule(engs[2]!)).toContain('Validé sans preuve');
    expect(cellule(engs[2]!)).not.toContain('_marqueSansPreuve_');
    // Les vrais noms des engagements sont en en-tête, et c1 (qui a un échu) passe avant c2.
    expect(html).toContain(`<span>Test-${s}-e1</span>`);
    expect(html.indexOf(`centre=${c1}"`)).toBeLessThan(html.indexOf(`centre=${c2}"`));
    expect(html).toContain('2 à traiter');
  });

  it('compteurs : un clic filtre sur le statut, un second clic retire le filtre', async () => {
    const html = await rendre({ region: regionA }, siege);
    expect(html).toContain(`href="/controles?region=${regionA}&amp;statut=ECHU"`);
    const filtre = await rendre({ region: regionA, statut: 'ECHU' }, siege);
    expect(filtre).toMatch(
      /aria-current="true"[^>]*href="\/controles\?region=[^"&]+"|href="\/controles\?region=[^"&]+"[^>]*aria-current="true"/,
    );
    // Seul le carré échu de c1 reste affiché.
    expect(filtre.match(/_carreEchu_[a-zA-Z0-9]+"/g)?.length).toBeGreaterThanOrEqual(1);
    expect(filtre).not.toMatch(/_cellule_[^"]*"><a[^>]*><span class="[^"]*_carreAJour_/);
  });

  it('page du couple : preuves lisibles en lien, illisibles « preuve jointe », version absente « preuve retirée »', async () => {
    const html = await rendreCouple(c1, engs[0]!, collab);
    const historique = html.split('aria-label="Historique"')[1]!;
    expect(historique).toContain(`href="/api/documents/${docOk}/view?v=3"`);
    expect(historique).toContain('preuve jointe');
    expect(historique).toContain('preuve retirée');
    // Ni le sélecteur ni l'historique ne citent le document que le collaborateur ne peut pas lire.
    expect(html).not.toContain(`Test-${s}-prive`);
    const parSiege = await rendreCouple(c1, engs[0]!, siege);
    expect(parSiege).toContain(`Test-${s}-prive (v3)`);
    const retire = await rendreCouple(c1, engs[1]!, collab);
    expect(retire).toContain('preuve retirée');
    expect(retire).not.toContain(`/api/documents/${docRetire}/`);
  });

  it('lien « Déposer une preuve » : au gérant, pas au collaborateur', async () => {
    expect(await rendreCouple(c1, engs[0]!, gerant)).toContain('Déposer une preuve');
    expect(await rendreCouple(c1, engs[0]!, collab)).not.toContain('Déposer une preuve');
  });
});
