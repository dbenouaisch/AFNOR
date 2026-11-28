import type { PrismaClient, RoleCentre, RoleGlobal } from '../src/generated/prisma/client';
import { hacherMotDePasse } from '../src/lib/auth/mot-de-passe';
import { getDb } from '../src/lib/db';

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
    console.log('Seed terminé : 6 centres, 8 comptes de démonstration (voir prisma/seed.ts).');
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
