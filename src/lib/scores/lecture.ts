import type { CentreType, PrismaClient } from '@/generated/prisma/client';
import { type Acteur, type Action, peut, perimetre } from '../droits';
import { clauseCentres } from '../acces/perimetre';
import {
  type SeuilsBareme,
  type StatutScore,
  seuilsDepuisParametres,
  statutDuScore,
} from '../referentiel/bareme';
import { type Repartition, repartitionParStatut } from './accueil';
import { type Tendance, ajouterJours, moyenneScores, tendance } from './calcul';

const JOURS_TENDANCE = 30;
const JOURS_COURBE = 182;
const PAS_COURBE_JOURS = 7;

const num = (v: { toString(): string } | null | undefined): number | null =>
  v == null ? null : Number(v.toString());

export interface PointCourbe {
  jour: string;
  valeurPct: number;
}

export interface LigneEngagement {
  engagementId: string;
  libelle: string;
  scorePct: number | null;
  statut: StatutScore | null;
  /** Règles actives rattachées à l'engagement ; zéro = engagement pas encore mesuré. */
  nbRegles: number;
  nbSuspendues: number;
  sources: string[];
}

export interface SyntheseCentre {
  centre: { id: string; nom: string; ville: string; type: CentreType };
  jour: string | null;
  scorePct: number | null;
  statut: StatutScore | null;
  tendance: Tendance | null;
  enBonneVoie: number;
  engagementsMesures: number;
  criteres: { code: string; libelle: string; engagements: LigneEngagement[] }[];
  courbe: PointCourbe[];
}

async function seuils(db: PrismaClient): Promise<SeuilsBareme> {
  return seuilsDepuisParametres(await db.parametre.findMany());
}

function jourIso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Dernier jour pour lequel des scores existent (pour ces centres). */
async function dernierJour(db: PrismaClient, centreIds: string[]): Promise<Date | null> {
  const r = await db.score.aggregate({
    where: { centreId: { in: centreIds } },
    _max: { jour: true },
  });
  return r._max.jour;
}

/**
 * Synthèse d'un centre. L'appelant a déjà contrôlé le droit sur ce centre (`exigerCentre`) ; ce service
 * ne lit que les données de ce centre.
 */
export async function syntheseCentre(
  db: PrismaClient,
  centreId: string,
): Promise<SyntheseCentre | null> {
  const centre = await db.centre.findUnique({ where: { id: centreId } });
  if (!centre) return null;
  const [bareme, jour] = await Promise.all([seuils(db), dernierJour(db, [centreId])]);
  const criteres = await db.critere.findMany({
    where: { referentiel: { actif: true } },
    orderBy: { ordre: 'asc' },
    include: {
      engagements: { orderBy: { ordre: 'asc' }, include: { regles: { where: { actif: true } } } },
    },
  });

  const scoresDuJour = jour ? await db.score.findMany({ where: { centreId, jour } }) : [];
  const evaluations = jour ? await db.evaluation.findMany({ where: { centreId, jour } }) : [];
  const parEngagement = new Map(
    scoresDuJour.filter((s) => s.engagementId).map((s) => [s.engagementId!, num(s.valeurPct)!]),
  );
  const global = num(scoresDuJour.find((s) => s.engagementId === null)?.valeurPct);

  const lignes = criteres.map((c) => ({
    code: c.code,
    libelle: c.libelle,
    engagements: c.engagements.map<LigneEngagement>((e) => {
      const score = parEngagement.get(e.id) ?? null;
      const ids = new Set(e.regles.map((r) => r.id));
      return {
        engagementId: e.id,
        libelle: e.libelleCentre ?? e.libelle,
        scorePct: score,
        statut: score === null ? null : statutDuScore(score, bareme),
        nbRegles: e.regles.length,
        nbSuspendues: evaluations.filter((v) => ids.has(v.regleId) && v.suspendue).length,
        sources: [...new Set(e.regles.map((r) => r.source))],
      };
    }),
  }));
  const mesures = lignes.flatMap((c) => c.engagements).filter((e) => e.scorePct !== null);

  let tend: Tendance | null = null;
  if (jour && global !== null) {
    const ancien = await db.score.findFirst({
      where: { centreId, engagementId: null, jour: { lte: ajouterJours(jour, -JOURS_TENDANCE) } },
      orderBy: { jour: 'desc' },
    });
    tend = tendance(global, num(ancien?.valeurPct));
  }
  const debutCourbe = jour ? ajouterJours(jour, -JOURS_COURBE) : null;
  const courbeBrute = debutCourbe
    ? await db.score.findMany({
        where: { centreId, engagementId: null, jour: { gte: debutCourbe } },
        orderBy: { jour: 'asc' },
        select: { jour: true, valeurPct: true },
      })
    : [];
  const courbe = courbeBrute
    .filter((_, i, a) => (a.length - 1 - i) % PAS_COURBE_JOURS === 0)
    .map((p) => ({ jour: jourIso(p.jour), valeurPct: num(p.valeurPct)! }));

  return {
    centre: { id: centre.id, nom: centre.nom, ville: centre.ville, type: centre.type },
    jour: jour ? jourIso(jour) : null,
    scorePct: global,
    statut: global === null ? null : statutDuScore(global, bareme),
    tendance: tend,
    enBonneVoie: mesures.filter((e) => e.statut === 'BIEN_PARTI').length,
    engagementsMesures: mesures.length,
    criteres: lignes,
    courbe,
  };
}

export interface CarteCentre {
  id: string;
  nom: string;
  ville: string;
  type: CentreType;
  scorePct: number | null;
  statut: StatutScore | null;
  tendance: Tendance | null;
  /** Engagement le plus faible : « écart principal ». */
  ecartPrincipal: { libelle: string; scorePct: number } | null;
  enSuspens: boolean;
}

/**
 * Cartes des centres du périmètre de l'acteur pour cette action (jamais un autre centre).
 * Les scores ne sont lus que si l'acteur a le droit de voir le score.
 */
export async function cartesCentres(
  db: PrismaClient,
  acteur: Acteur,
  action: Action,
  filtreType?: CentreType,
): Promise<{ jour: string | null; cartes: CarteCentre[]; seuils: SeuilsBareme }> {
  const bareme = await seuils(db);
  const centres = await db.centre.findMany({
    where: {
      AND: [
        clauseCentres(perimetre(acteur, action)),
        { actif: true },
        filtreType ? { type: filtreType } : {},
      ],
    },
    orderBy: { nom: 'asc' },
  });
  // Le score n'est lu que pour les centres où l'acteur a le droit de le voir (un collaborateur n'y a pas droit,
  // même s'il est gérant ailleurs).
  const visibles = centres.filter((c) =>
    peut(acteur, 'SCORE_CENTRE', { centre: { id: c.id, regionId: c.regionId, type: c.type } }),
  );
  const ids = visibles.map((c) => c.id);
  const jour = ids.length > 0 ? await dernierJour(db, ids) : null;
  if (!jour) {
    return {
      jour: null,
      seuils: bareme,
      cartes: centres.map((c) => ({
        id: c.id,
        nom: c.nom,
        ville: c.ville,
        type: c.type,
        scorePct: null,
        statut: null,
        tendance: null,
        ecartPrincipal: null,
        enSuspens: false,
      })),
    };
  }
  const [scores, anciens, engagements, suspendues] = await Promise.all([
    db.score.findMany({ where: { centreId: { in: ids }, jour } }),
    db.score.findMany({
      where: {
        centreId: { in: ids },
        engagementId: null,
        jour: ajouterJours(jour, -JOURS_TENDANCE),
      },
    }),
    db.engagement.findMany({ select: { id: true, libelle: true, libelleCentre: true } }),
    db.evaluation.groupBy({
      by: ['centreId'],
      where: { centreId: { in: ids }, jour, suspendue: true },
      _count: true,
    }),
  ]);
  const libelles = new Map(engagements.map((e) => [e.id, e.libelleCentre ?? e.libelle]));
  const cartes = centres.map<CarteCentre>((c) => {
    if (!ids.includes(c.id)) {
      return {
        id: c.id,
        nom: c.nom,
        ville: c.ville,
        type: c.type,
        scorePct: null,
        statut: null,
        tendance: null,
        ecartPrincipal: null,
        enSuspens: false,
      };
    }
    const siens = scores.filter((s) => s.centreId === c.id);
    const g = num(siens.find((s) => s.engagementId === null)?.valeurPct);
    const faible = siens
      .filter((s) => s.engagementId)
      .map((s) => ({ libelle: libelles.get(s.engagementId!) ?? '', scorePct: num(s.valeurPct)! }))
      .sort((a, b) => a.scorePct - b.scorePct)[0];
    return {
      id: c.id,
      nom: c.nom,
      ville: c.ville,
      type: c.type,
      scorePct: g,
      statut: g === null ? null : statutDuScore(g, bareme),
      tendance: tendance(g, num(anciens.find((a) => a.centreId === c.id)?.valeurPct)),
      ecartPrincipal: faible ?? null,
      enSuspens: suspendues.some((s) => s.centreId === c.id),
    };
  });
  return { jour: jourIso(jour), cartes, seuils: bareme };
}

export interface SyntheseReseau {
  jour: string | null;
  nbCentres: number;
  conformiteGlobalePct: number | null;
  enEcartMajeur: number;
  suspendus: number;
  /** Centres par statut, sur tout le périmètre (les « prioritaires » ne sont qu'un extrait). */
  repartition: Repartition;
  parEngagement: {
    engagementId: string;
    libelle: string;
    franchisesPct: number | null;
    succursalesPct: number | null;
  }[];
  courbe: PointCourbe[];
  prioritaires: CarteCentre[];
  seuils: SeuilsBareme;
}

/** Cockpit réseau (écran 1) : agrégats des centres du périmètre COCKPIT_RESEAU de l'acteur. */
export async function syntheseReseau(
  db: PrismaClient,
  acteur: Acteur,
  filtreType?: CentreType,
): Promise<SyntheseReseau> {
  const {
    jour,
    cartes,
    seuils: bareme,
  } = await cartesCentres(db, acteur, 'COCKPIT_RESEAU', filtreType);
  const ids = cartes.map((c) => c.id);
  const base: SyntheseReseau = {
    jour,
    nbCentres: cartes.length,
    conformiteGlobalePct: null,
    enEcartMajeur: 0,
    suspendus: 0,
    repartition: repartitionParStatut(cartes),
    parEngagement: [],
    courbe: [],
    prioritaires: [],
    seuils: bareme,
  };
  if (!jour) return base;
  const jourDate = new Date(`${jour}T00:00:00Z`);
  const types = new Map(cartes.map((c) => [c.id, c.type]));

  const [scoresEng, engagements, courbeBrute] = await Promise.all([
    db.score.findMany({
      where: { centreId: { in: ids }, jour: jourDate, engagementId: { not: null } },
    }),
    db.engagement.findMany({
      where: { regles: { some: { actif: true } } },
      orderBy: [{ critere: { ordre: 'asc' } }, { ordre: 'asc' }],
    }),
    db.score.findMany({
      where: {
        centreId: { in: ids },
        engagementId: null,
        jour: { gte: ajouterJours(jourDate, -JOURS_COURBE) },
      },
      select: { jour: true, valeurPct: true },
    }),
  ]);

  const moyenneType = (engagementId: string, type: CentreType) =>
    moyenneScores(
      scoresEng
        .filter((s) => s.engagementId === engagementId && types.get(s.centreId) === type)
        .map((s) => num(s.valeurPct)),
    );
  const parJour = new Map<string, number[]>();
  for (const p of courbeBrute) {
    const k = jourIso(p.jour);
    parJour.set(k, [...(parJour.get(k) ?? []), num(p.valeurPct)!]);
  }
  const jours = [...parJour.keys()].sort();
  const courbe = jours
    .filter((_, i, a) => (a.length - 1 - i) % PAS_COURBE_JOURS === 0)
    .map((k) => ({ jour: k, valeurPct: moyenneScores(parJour.get(k)!)! }));

  const evalues = cartes.filter((c) => c.scorePct !== null);
  return {
    ...base,
    conformiteGlobalePct: moyenneScores(cartes.map((c) => c.scorePct)),
    enEcartMajeur: evalues.filter((c) => c.statut === 'A_PRIORISER').length,
    suspendus: cartes.filter((c) => c.enSuspens).length,
    parEngagement: engagements.map((e) => ({
      engagementId: e.id,
      libelle: e.libelleCentre ?? e.libelle,
      franchisesPct: moyenneType(e.id, 'FRANCHISE'),
      succursalesPct: moyenneType(e.id, 'SUCCURSALE'),
    })),
    courbe,
    prioritaires: [...evalues].sort((a, b) => a.scorePct! - b.scorePct!).slice(0, 8),
  };
}
