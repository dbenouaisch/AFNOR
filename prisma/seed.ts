import {
  CRITERE_COMPLEMENTAIRE,
  EXIGENCES_COMPLEMENTAIRES,
} from '../src/lib/referentiel/exigences-complementaires';
import type { PrismaClient, RoleCentre, RoleGlobal } from '../src/generated/prisma/client';
import { hacherMotDePasse } from '../src/lib/auth/mot-de-passe';
import { getDb } from '../src/lib/db';
import { PARAMETRES_PAR_DEFAUT } from '../src/lib/referentiel/bareme';
import { REFERENTIEL_NF518_R6 } from '../src/lib/referentiel/nf518-r6';
import { REGLES_PROTOTYPE } from '../src/lib/referentiel/regles-prototype';
import { evaluerJours } from '../src/lib/scores/evaluation';
import { genererMesuresSimulees } from '../src/lib/scores/simulation';
import { JOUR_MS, jourUtc } from '../src/lib/scores/calcul';

// Données de démonstration, idempotentes (rejouables sans doublon). Réservées au développement :
// le mot de passe ci-dessous est public, le seed refuse donc de tourner en production.
const MOT_DE_PASSE_DEMO = 'Demo-Cockpit-2026';

async function societe(db: PrismaClient, nom: string, type: 'FRANCHISEE' | 'INTEGREE') {
  return db.societe.upsert({ where: { nom }, update: {}, create: { nom, type } });
}
async function region(db: PrismaClient, nom: string) {
  return db.region.upsert({ where: { nom }, update: {}, create: { nom } });
}
async function centre(
  db: PrismaClient,
  nom: string,
  ville: string,
  departement: string,
  type: 'FRANCHISE' | 'SUCCURSALE',
  societeId: string,
  regionId: string,
) {
  return db.centre.upsert({
    where: { societeId_nom: { societeId, nom } },
    update: {},
    create: { nom, ville, departement, type, societeId, regionId },
  });
}

async function utilisateur(
  db: PrismaClient,
  email: string,
  prenom: string,
  nom: string,
  motDePasseHash: string,
  options: {
    roleGlobal?: RoleGlobal;
    regionId?: string;
    affectations?: { centreId: string; role: RoleCentre }[];
  } = {},
) {
  const u = await db.utilisateur.upsert({
    where: { email },
    update: {},
    create: {
      email,
      prenom,
      nom,
      motDePasseHash,
      roleGlobal: options.roleGlobal,
      regionId: options.regionId,
    },
  });
  for (const a of options.affectations ?? []) {
    await db.affectation.upsert({
      where: { utilisateurId_centreId: { utilisateurId: u.id, centreId: a.centreId } },
      update: {},
      create: { utilisateurId: u.id, centreId: a.centreId, role: a.role },
    });
  }
}

// Référentiel officiel NF 518 r6 et paramètres : données réelles (le seed lui-même refuse la production : une commande dédiée la réutilisera au déploiement).
export async function semerReferentiel(db: PrismaClient) {
  const r = REFERENTIEL_NF518_R6;
  const referentiel = await db.referentiel.upsert({
    where: { code_revision: { code: r.code, revision: r.revision } },
    update: {},
    create: {
      code: r.code,
      revision: r.revision,
      miseAJourLe: new Date(r.miseAJourLe),
      applicableDepuis: new Date(r.applicableDepuis),
    },
  });
  for (const [i, c] of r.criteres.entries()) {
    const critere = await db.critere.upsert({
      where: { referentielId_code: { referentielId: referentiel.id, code: c.code } },
      update: { libelle: c.libelle, ordre: i + 1 },
      create: { referentielId: referentiel.id, code: c.code, libelle: c.libelle, ordre: i + 1 },
    });
    for (const [j, e] of c.engagements.entries()) {
      await db.engagement.upsert({
        where: { critereId_libelle: { critereId: critere.id, libelle: e.libelle } },
        update: { pagePdf: e.page, ordre: j + 1 },
        create: { critereId: critere.id, libelle: e.libelle, pagePdf: e.page, ordre: j + 1 },
      });
    }
  }
  // Exigences complémentaires (organisation et suivi), après les critères du tableau officiel.
  const complementaire = await db.critere.upsert({
    where: {
      referentielId_code: { referentielId: referentiel.id, code: CRITERE_COMPLEMENTAIRE.code },
    },
    update: { libelle: CRITERE_COMPLEMENTAIRE.libelle, ordre: r.criteres.length + 1 },
    create: {
      referentielId: referentiel.id,
      code: CRITERE_COMPLEMENTAIRE.code,
      libelle: CRITERE_COMPLEMENTAIRE.libelle,
      ordre: r.criteres.length + 1,
    },
  });
  for (const [j, e] of EXIGENCES_COMPLEMENTAIRES.entries()) {
    await db.engagement.upsert({
      where: { critereId_libelle: { critereId: complementaire.id, libelle: e.libelle } },
      update: { ordre: j + 1 },
      create: { critereId: complementaire.id, libelle: e.libelle, ordre: j + 1 },
    });
  }
  for (const [cle, p] of Object.entries(PARAMETRES_PAR_DEFAUT)) {
    await db.parametre.upsert({ where: { cle }, update: {}, create: { cle, ...p } });
  }
  await db.parametre.upsert({
    where: { cle: 'verification.seuilJours' },
    update: {},
    create: {
      cle: 'verification.seuilJours',
      valeur: '30',
      description: 'Jours avant échéance où une vérification passe en « bientôt échu »',
    },
  });
}

// Règles du prototype reliées aux engagements officiels (rapprochement à valider, voir regles-prototype.ts).
export async function semerRegles(db: PrismaClient) {
  for (const r of REGLES_PROTOTYPE) {
    const engagement = await db.engagement.findFirstOrThrow({
      where: { libelle: { startsWith: r.engagement } },
    });
    const existe = await db.regle.findFirst({
      where: { engagementId: engagement.id, libelle: r.libelle },
    });
    if (existe) {
      if (!existe.code) await db.regle.update({ where: { id: existe.id }, data: { code: r.code } });
      continue;
    }
    await db.regle.create({
      data: {
        code: r.code,
        engagementId: engagement.id,
        libelle: r.libelle,
        source: r.source,
        donneeUtilisee: r.donneeUtilisee,
        seuil: r.seuil,
        unite: r.unite,
      },
    });
  }
}

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Le seed de démonstration ne doit jamais tourner en production.');
  }
  const db = getDb();
  try {
    const franchisee = await societe(db, 'Société franchisée de démonstration', 'FRANCHISEE');
    const autre = await societe(db, 'Autre franchisée de démonstration', 'FRANCHISEE');
    const integree = await societe(db, 'Idéal Audition (succursales)', 'INTEGREE');
    const ara = await region(db, 'Auvergne-Rhône-Alpes');
    const bretagne = await region(db, 'Bretagne');

    const stEtienne = await centre(
      db,
      'Saint-Étienne Centre',
      'Saint-Étienne',
      '42',
      'FRANCHISE',
      franchisee.id,
      ara.id,
    );
    const firminy = await centre(
      db,
      'Firminy',
      'Firminy',
      '42',
      'FRANCHISE',
      franchisee.id,
      ara.id,
    );
    const roanne = await centre(db, 'Roanne', 'Roanne', '42', 'FRANCHISE', franchisee.id, ara.id);
    await centre(db, 'Rennes Centre', 'Rennes', '35', 'FRANCHISE', autre.id, bretagne.id);
    await centre(db, 'Lyon Part-Dieu', 'Lyon', '69', 'SUCCURSALE', integree.id, ara.id);
    await centre(db, 'Brest', 'Brest', '29', 'SUCCURSALE', integree.id, bretagne.id);

    const hash = await hacherMotDePasse(MOT_DE_PASSE_DEMO);
    await utilisateur(db, 'gerant@demo.test', 'Gabrielle', 'Gérant', hash, {
      affectations: [stEtienne, firminy, roanne].map((c) => ({
        centreId: c.id,
        role: 'GERANT' as const,
      })),
    });
    await utilisateur(db, 'responsable@demo.test', 'Rémi', 'Responsable', hash, {
      affectations: [{ centreId: stEtienne.id, role: 'RESPONSABLE' }],
    });
    await utilisateur(db, 'collaborateur@demo.test', 'Camille', 'Collaboratrice', hash, {
      affectations: [{ centreId: firminy.id, role: 'COLLABORATEUR' }],
    });
    await utilisateur(db, 'siege@demo.test', 'Sophie', 'Siège', hash, {
      roleGlobal: 'SIEGE_QUALITE',
    });
    await utilisateur(db, 'controleur@demo.test', 'Cédric', 'Contrôleur', hash, {
      roleGlobal: 'CONTROLEUR',
    });
    await utilisateur(db, 'referent@demo.test', 'Rita', 'Référente', hash, {
      roleGlobal: 'REFERENT_QUALITE',
    });
    await utilisateur(db, 'directeur@demo.test', 'Denis', 'Directeur', hash, {
      roleGlobal: 'DIRECTEUR_REGIONAL',
      regionId: ara.id,
    });
    await utilisateur(db, 'admin@demo.test', 'Adam', 'Admin', hash, { roleGlobal: 'ADMIN' });
    await semerReferentiel(db);
    await semerRegles(db);
    // Données SIMULÉES (développement seulement) : 120 jours de mesures, Brest sans données récentes.
    const mesures = await genererMesuresSimulees(db, {
      jours: 120,
      sansDonneesRecentes: ['Brest'],
    });
    const aujourdhui = jourUtc(new Date());
    const jours = Array.from(
      { length: 120 },
      (_, k) => new Date(aujourdhui.getTime() - (119 - k) * JOUR_MS),
    );
    const bilan = await evaluerJours(db, jours);
    console.log(
      `Mesures simulées : ${mesures} ; évaluations : ${bilan.evaluations} ; scores : ${bilan.scores}.`,
    );
    console.log(
      'Seed terminé : 6 centres, 8 comptes, référentiel NF 518 r6 (8 critères, 29 engagements). Voir prisma/seed.ts.',
    );
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
