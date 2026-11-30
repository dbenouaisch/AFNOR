import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import type { PrismaClient } from '@/generated/prisma/client';
import { normaliserEmail } from '../auth/email';
import { hacherMotDePasse, verifierPolitique } from '../auth/mot-de-passe';
import type { ServiceCourrier } from '../courrier';
import { peut, type Acteur } from '../droits';
import { getIdentite } from '../instance';
import { journaliser } from '../journal';
import { envoyerCourrierInvitationSiege } from './courrier-invitation';
import { dateExpiration, empreinteJeton, genererJeton, statutEffectif } from './jeton-invitation';
import { ErreurEquipe } from './invitations';

import { ROLES_SIEGE } from './roles-siege';

export { LIBELLES_ROLE_SIEGE, ROLES_SIEGE } from './roles-siege';

export interface DepsComptesSiege {
  db: PrismaClient;
  courrier: ServiceCourrier;
  urlApp: string;
}

const InvitationSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  roleGlobal: z.enum(ROLES_SIEGE),
  regionId: z.uuid().optional(),
});

function exiger(acteur: Acteur) {
  if (!peut(acteur, 'COMPTE_SIEGE_GERER')) {
    throw new ErreurEquipe('DROIT_REFUSE', 'Action réservée à l’administrateur.');
  }
}

async function nomActeur(db: PrismaClient, id: string): Promise<string> {
  const u = await db.utilisateur.findUnique({ where: { id } });
  return u ? `${u.prenom} ${u.nom}`.trim() : 'Un administrateur';
}

/** Invite un compte du siège. Seul l'administrateur le peut ; le jeton n'est stocké que haché. */
export async function inviterCompteSiege(
  deps: DepsComptesSiege,
  acteur: Acteur,
  entree: unknown,
): Promise<{ id: string; email: string; expireLe: Date }> {
  exiger(acteur);
  const r = InvitationSchema.safeParse(entree);
  if (!r.success) throw new ErreurEquipe('DONNEES_INVALIDES', 'Invitation invalide.');
  const { roleGlobal, regionId } = r.data;
  if (roleGlobal === 'DIRECTEUR_REGIONAL' && !regionId) {
    throw new ErreurEquipe('DONNEES_INVALIDES', 'Un directeur régional doit avoir une région.');
  }
  if (roleGlobal !== 'DIRECTEUR_REGIONAL' && regionId) {
    throw new ErreurEquipe('DONNEES_INVALIDES', 'Seul un directeur régional a une région.');
  }
  const { db } = deps;
  if (regionId && !(await db.region.findUnique({ where: { id: regionId } }))) {
    throw new ErreurEquipe('INTROUVABLE', 'Région introuvable.');
  }
  const email = normaliserEmail(r.data.email);
  if (await db.utilisateur.findUnique({ where: { email } })) {
    throw new ErreurEquipe('DOUBLON', 'Cette adresse correspond déjà à un compte.');
  }
  const enCours = await db.invitationSiege.findFirst({
    where: { email, statut: 'ENVOYEE', expireLe: { gt: new Date() } },
  });
  if (enCours) {
    throw new ErreurEquipe('DOUBLON', 'Une invitation est déjà en cours pour cette adresse.');
  }
  const jeton = genererJeton();
  const expireLe = dateExpiration();
  const inv = await db.invitationSiege.create({
    data: {
      email,
      roleGlobal,
      regionId: regionId ?? null,
      inviteParId: acteur.id,
      jetonHash: empreinteJeton(jeton),
      expireLe,
    },
  });
  await journaliser(db, {
    utilisateurId: acteur.id,
    action: 'INVITATION_SIEGE_ENVOYEE',
    entite: 'InvitationSiege',
    entiteId: inv.id,
    apres: { roleGlobal, regionId: regionId ?? null },
  });
  await envoyerCourrierInvitationSiege(deps.courrier, {
    a: email,
    jeton,
    urlApp: deps.urlApp,
    role: roleGlobal,
    inviteParNom: await nomActeur(db, acteur.id),
    nomClient: getIdentite().clientNom,
    expireLe,
  });
  return { id: inv.id, email, expireLe };
}

async function charger(db: PrismaClient, acteur: Acteur, id: string) {
  exiger(acteur);
  const inv = await db.invitationSiege.findUnique({ where: { id } });
  if (!inv) throw new ErreurEquipe('INTROUVABLE', 'Invitation introuvable.');
  if (inv.statut !== 'ENVOYEE') {
    throw new ErreurEquipe('DONNEES_INVALIDES', 'Cette invitation n’est plus en cours.');
  }
  return inv;
}

/** Renvoi : nouveau jeton et nouveau délai ; l'ancien lien cesse de fonctionner. */
export async function renvoyerInvitationSiege(
  deps: DepsComptesSiege,
  acteur: Acteur,
  id: string,
): Promise<void> {
  const inv = await charger(deps.db, acteur, id);
  const jeton = genererJeton();
  const expireLe = dateExpiration();
  await deps.db.invitationSiege.update({
    where: { id },
    data: { jetonHash: empreinteJeton(jeton), expireLe },
  });
  await journaliser(deps.db, {
    utilisateurId: acteur.id,
    action: 'INVITATION_SIEGE_RENVOYEE',
    entite: 'InvitationSiege',
    entiteId: id,
  });
  await envoyerCourrierInvitationSiege(deps.courrier, {
    a: inv.email,
    jeton,
    urlApp: deps.urlApp,
    role: inv.roleGlobal,
    inviteParNom: await nomActeur(deps.db, acteur.id),
    nomClient: getIdentite().clientNom,
    expireLe,
  });
}

export async function annulerInvitationSiege(
  db: PrismaClient,
  acteur: Acteur,
  id: string,
): Promise<void> {
  await charger(db, acteur, id);
  await db.invitationSiege.update({ where: { id }, data: { statut: 'ANNULEE' } });
  await journaliser(db, {
    utilisateurId: acteur.id,
    action: 'INVITATION_SIEGE_ANNULEE',
    entite: 'InvitationSiege',
    entiteId: id,
  });
}

export interface CompteSiege {
  id: string;
  email: string;
  nom: string;
  prenom: string;
  roleGlobal: (typeof ROLES_SIEGE)[number];
  region: string | null;
  actif: boolean;
  derniereConnexion: Date | null;
  mfaActif: boolean;
}

export interface InvitationSiegeLigne {
  id: string;
  email: string;
  roleGlobal: (typeof ROLES_SIEGE)[number];
  region: string | null;
  statut: ReturnType<typeof statutEffectif>;
  expireLe: Date;
}

/** Les comptes du siège et leurs invitations. Jamais de jeton ni d'empreinte. */
export async function listerComptesSiege(
  db: PrismaClient,
  acteur: Acteur,
): Promise<{ comptes: CompteSiege[]; invitations: InvitationSiegeLigne[] }> {
  exiger(acteur);
  const [users, invs, regions] = await Promise.all([
    db.utilisateur.findMany({
      where: { roleGlobal: { not: null } },
      include: { region: true },
      orderBy: [{ nom: 'asc' }, { prenom: 'asc' }],
    }),
    db.invitationSiege.findMany({
      where: { statut: { not: 'ACCEPTEE' } },
      orderBy: { createdAt: 'desc' },
      take: 200,
    }),
    db.region.findMany(),
  ]);
  const nomRegion = new Map(regions.map((r) => [r.id, r.nom]));
  return {
    comptes: users.map((u) => ({
      id: u.id,
      email: u.email,
      nom: u.nom,
      prenom: u.prenom,
      roleGlobal: u.roleGlobal!,
      region: u.region?.nom ?? null,
      actif: u.actif,
      derniereConnexion: u.derniereConnexion,
      mfaActif: u.mfaActifLe !== null,
    })),
    invitations: invs.map((i) => ({
      id: i.id,
      email: i.email,
      roleGlobal: i.roleGlobal,
      region: i.regionId ? (nomRegion.get(i.regionId) ?? null) : null,
      statut: statutEffectif(i),
      expireLe: i.expireLe,
    })),
  };
}

/** Désactive ou réactive un compte du siège. Désactiver révoque toutes ses sessions. */
export async function changerEtatCompteSiege(
  db: PrismaClient,
  acteur: Acteur,
  utilisateurId: string,
  actif: boolean,
): Promise<void> {
  exiger(acteur);
  if (utilisateurId === acteur.id) {
    throw new ErreurEquipe('DONNEES_INVALIDES', 'Vous ne pouvez pas modifier votre propre compte.');
  }
  const cible = await db.utilisateur.findUnique({ where: { id: utilisateurId } });
  if (!cible?.roleGlobal) throw new ErreurEquipe('INTROUVABLE', 'Compte du siège introuvable.');
  await db.utilisateur.update({
    where: { id: utilisateurId },
    data: actif ? { actif: true } : { actif: false, versionJeton: { increment: 1 } },
  });
  await journaliser(db, {
    utilisateurId: acteur.id,
    action: actif ? 'COMPTE_SIEGE_REACTIVE' : 'COMPTE_SIEGE_DESACTIVE',
    entite: 'Utilisateur',
    entiteId: utilisateurId,
  });
}

/** Aperçu public d'un lien : null si invalide, expiré, annulé ou déjà utilisé. */
export async function apercuInvitationSiege(
  db: PrismaClient,
  jeton: string,
): Promise<{ email: string; compteExistant: boolean } | null> {
  if (jeton.length < 20 || jeton.length > 100) return null;
  const inv = await db.invitationSiege.findUnique({ where: { jetonHash: empreinteJeton(jeton) } });
  if (!inv || statutEffectif(inv) !== 'ENVOYEE') return null;
  return { email: inv.email, compteExistant: false };
}

const AcceptationSchema = z.object({
  jeton: z.string().min(20).max(100),
  nom: z.string().trim().min(1).max(100).optional(),
  prenom: z.string().trim().min(1).max(100).optional(),
  motDePasse: z.string().max(200).optional(),
});

export async function accepterInvitationSiege(
  db: PrismaClient,
  entree: unknown,
): Promise<{ utilisateurId: string; compteCree: boolean }> {
  const r = AcceptationSchema.safeParse(entree);
  if (!r.success) throw new ErreurEquipe('DONNEES_INVALIDES', 'Données invalides.');
  const lienInvalide = () => new ErreurEquipe('LIEN_INVALIDE', 'Ce lien est invalide ou a expiré.');
  const inv = await db.invitationSiege.findUnique({
    where: { jetonHash: empreinteJeton(r.data.jeton) },
  });
  if (!inv || statutEffectif(inv) !== 'ENVOYEE') throw lienInvalide();
  const { nom, prenom, motDePasse } = r.data;
  if (!nom || !prenom || !motDePasse) {
    throw new ErreurEquipe('DONNEES_INVALIDES', 'Nom, prénom et mot de passe sont requis.');
  }
  const erreur = verifierPolitique(motDePasse);
  if (erreur) throw new ErreurEquipe('DONNEES_INVALIDES', erreur);
  const motDePasseHash = await hacherMotDePasse(motDePasse);

  const utilisateur = await db.$transaction(async (tx) => {
    // Réservation du lien : un seul des acceptations concurrentes passe.
    const pris = await tx.invitationSiege.updateMany({
      where: { id: inv.id, statut: 'ENVOYEE' },
      data: { statut: 'ACCEPTEE', accepteeLe: new Date() },
    });
    if (pris.count !== 1) throw lienInvalide();
    if (await tx.utilisateur.findUnique({ where: { email: inv.email } })) {
      throw new ErreurEquipe('DOUBLON', 'Cette adresse correspond déjà à un compte.');
    }
    return tx.utilisateur.create({
      data: {
        email: inv.email,
        nom,
        prenom,
        motDePasseHash,
        roleGlobal: inv.roleGlobal,
        regionId: inv.regionId,
      },
    });
  });
  await journaliser(db, {
    utilisateurId: utilisateur.id,
    action: 'INVITATION_SIEGE_ACCEPTEE',
    entite: 'InvitationSiege',
    entiteId: inv.id,
    apres: { roleGlobal: inv.roleGlobal },
  });
  return { utilisateurId: utilisateur.id, compteCree: true };
}

/**
 * Premier administrateur d'une installation (commande d'exploitation). Mot de passe provisoire aléatoire,
 * affiché une seule fois à l'opérateur ; la personne doit le changer à sa première connexion.
 */
export async function creerAdminInitial(
  db: PrismaClient,
  e: { email: string; nom: string; prenom: string },
): Promise<{ id: string; motDePasseProvisoire: string }> {
  const email = normaliserEmail(e.email);
  if (!z.string().email().safeParse(email).success || !e.nom.trim() || !e.prenom.trim()) {
    throw new ErreurEquipe('DONNEES_INVALIDES', 'Adresse, nom et prénom sont requis.');
  }
  if (await db.utilisateur.findUnique({ where: { email } })) {
    throw new ErreurEquipe('DOUBLON', 'Cette adresse correspond déjà à un compte.');
  }
  const motDePasseProvisoire = randomBytes(18).toString('base64url');
  const u = await db.utilisateur.create({
    data: {
      email,
      nom: e.nom.trim(),
      prenom: e.prenom.trim(),
      motDePasseHash: await hacherMotDePasse(motDePasseProvisoire),
      roleGlobal: 'ADMIN',
      changerMotDePasseRequis: true,
    },
  });
  await journaliser(db, {
    utilisateurId: u.id,
    action: 'ADMIN_INITIAL_CREE',
    entite: 'Utilisateur',
    entiteId: u.id,
  });
  return { id: u.id, motDePasseProvisoire };
}
