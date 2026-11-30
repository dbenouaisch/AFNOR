import { z } from 'zod';
import type { PrismaClient } from '@/generated/prisma/client';
import { hacherMotDePasse, verifierPolitique } from '../auth/mot-de-passe';
import { normaliserEmail } from '../auth/email';
import { peut, type Acteur } from '../droits';
import { lierFicheALaConnexion } from '../franchises/liaison';
import { journaliser } from '../journal';
import { notifier } from '../notifications/service';
import { dateExpiration, empreinteJeton, genererJeton, statutEffectif } from './jeton-invitation';

export class ErreurEquipe extends Error {
  constructor(
    readonly code:
      'DROIT_REFUSE' | 'DONNEES_INVALIDES' | 'DOUBLON' | 'INTROUVABLE' | 'LIEN_INVALIDE',
    message: string,
  ) {
    super(message);
  }
}

const InvitationSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  role: z.enum(['GERANT', 'RESPONSABLE', 'COLLABORATEUR']),
  centreIds: z.array(z.uuid()).min(1).max(100),
});

export interface InvitationCreee {
  id: string;
  email: string;
  /** Jeton en clair : à mettre dans l'e-mail, puis à oublier. Il n'est pas récupérable ensuite. */
  jeton: string;
  expireLe: Date;
}

/**
 * Vérifie que l'acteur peut gérer l'équipe de chacun de ces centres (droit EQUIPE_ECRIRE, côté serveur).
 * Le siège et l'administrateur (droit GERANT_INVITER) peuvent en plus inviter un gérant, partout.
 */
async function exigerDroitSurCentres(
  db: PrismaClient,
  acteur: Acteur,
  centreIds: string[],
  role?: 'GERANT' | 'RESPONSABLE' | 'COLLABORATEUR',
) {
  const centres = await db.centre.findMany({ where: { id: { in: centreIds }, actif: true } });
  if (centres.length !== new Set(centreIds).size) {
    throw new ErreurEquipe('INTROUVABLE', 'Un des centres est introuvable ou inactif.');
  }
  for (const c of centres) {
    const parGerant = peut(acteur, 'EQUIPE_ECRIRE', {
      centre: { id: c.id, regionId: c.regionId, type: c.type },
    });
    const parSiege = role === 'GERANT' && peut(acteur, 'GERANT_INVITER');
    if (!parGerant && !parSiege) {
      throw new ErreurEquipe('DROIT_REFUSE', 'Vous ne pouvez pas gérer l’équipe de ce centre.');
    }
  }
}

export async function creerInvitation(
  db: PrismaClient,
  acteur: Acteur,
  entree: unknown,
): Promise<InvitationCreee> {
  const r = InvitationSchema.safeParse(entree);
  if (!r.success) throw new ErreurEquipe('DONNEES_INVALIDES', 'Invitation invalide.');
  const { role, centreIds } = r.data;
  const email = normaliserEmail(r.data.email);
  const ids = [...new Set(centreIds)];
  await exigerDroitSurCentres(db, acteur, ids, role);

  const existant = await db.utilisateur.findUnique({ where: { email } });
  if (existant?.roleGlobal) {
    throw new ErreurEquipe('DOUBLON', 'Cette adresse correspond à un compte du siège.');
  }
  const enCours = await db.invitation.findFirst({
    where: { email, statut: 'ENVOYEE', expireLe: { gt: new Date() } },
  });
  if (enCours) {
    throw new ErreurEquipe('DOUBLON', 'Une invitation est déjà en cours pour cette adresse.');
  }

  const jeton = genererJeton();
  const expireLe = dateExpiration();
  const inv = await db.invitation.create({
    data: {
      email,
      role,
      centreIds: ids,
      inviteParId: acteur.id,
      jetonHash: empreinteJeton(jeton),
      expireLe,
    },
  });
  await journaliser(db, {
    utilisateurId: acteur.id,
    action: 'INVITATION_ENVOYEE',
    entite: 'Invitation',
    entiteId: inv.id,
    apres: { role, centreIds: ids },
  });
  if (existant) {
    await notifier(db, {
      utilisateurId: existant.id,
      type: 'INVITATION_RECUE',
      titre: 'Nouvelle invitation',
      message: 'Vous êtes invité à rejoindre d’autres centres. Utilisez le lien reçu par e-mail.',
    });
  }
  return { id: inv.id, email, jeton, expireLe };
}

async function chargerPourGestion(db: PrismaClient, acteur: Acteur, id: string) {
  const inv = await db.invitation.findUnique({ where: { id } });
  if (!inv) throw new ErreurEquipe('INTROUVABLE', 'Invitation introuvable.');
  await exigerDroitSurCentres(db, acteur, inv.centreIds, inv.role);
  return inv;
}

/** Renvoi : nouveau jeton et nouveau délai ; l'ancien lien cesse de fonctionner. */
export async function renvoyerInvitation(
  db: PrismaClient,
  acteur: Acteur,
  id: string,
): Promise<InvitationCreee> {
  const inv = await chargerPourGestion(db, acteur, id);
  if (inv.statut !== 'ENVOYEE') {
    throw new ErreurEquipe('DONNEES_INVALIDES', 'Cette invitation ne peut plus être renvoyée.');
  }
  const jeton = genererJeton();
  const expireLe = dateExpiration();
  await db.invitation.update({
    where: { id },
    data: { jetonHash: empreinteJeton(jeton), expireLe },
  });
  await journaliser(db, {
    utilisateurId: acteur.id,
    action: 'INVITATION_RENVOYEE',
    entite: 'Invitation',
    entiteId: id,
  });
  return { id, email: inv.email, jeton, expireLe };
}

export async function annulerInvitation(
  db: PrismaClient,
  acteur: Acteur,
  id: string,
): Promise<void> {
  const inv = await chargerPourGestion(db, acteur, id);
  if (inv.statut !== 'ENVOYEE') {
    throw new ErreurEquipe('DONNEES_INVALIDES', 'Seule une invitation envoyée peut être annulée.');
  }
  await db.invitation.update({ where: { id }, data: { statut: 'ANNULEE' } });
  await journaliser(db, {
    utilisateurId: acteur.id,
    action: 'INVITATION_ANNULEE',
    entite: 'Invitation',
    entiteId: id,
  });
}

/** Aperçu public d'un lien (page d'acceptation) : ne révèle rien si le lien est invalide. */
export async function apercuInvitation(
  db: PrismaClient,
  jeton: string,
): Promise<{ email: string; compteExistant: boolean } | null> {
  const inv = await db.invitation.findUnique({ where: { jetonHash: empreinteJeton(jeton) } });
  if (!inv || statutEffectif(inv) !== 'ENVOYEE') return null;
  const u = await db.utilisateur.findUnique({ where: { email: inv.email } });
  return { email: inv.email, compteExistant: !!u };
}

const AcceptationSchema = z.object({
  jeton: z.string().min(20).max(100),
  nom: z.string().trim().min(1).max(120).optional(),
  prenom: z.string().trim().min(1).max(120).optional(),
  motDePasse: z.string().optional(),
});

/**
 * Accepte une invitation. Détenir le lien prouve la maîtrise de l'adresse e-mail.
 * - Nouvelle adresse : crée le compte (nom, prénom et mot de passe exigés).
 * - Compte existant : ajoute seulement les affectations ; son mot de passe n'est jamais modifié ici.
 */
export async function accepterInvitation(
  db: PrismaClient,
  entree: unknown,
): Promise<{ utilisateurId: string; compteCree: boolean }> {
  const r = AcceptationSchema.safeParse(entree);
  if (!r.success) throw new ErreurEquipe('DONNEES_INVALIDES', 'Données invalides.');
  const inv = await db.invitation.findUnique({
    where: { jetonHash: empreinteJeton(r.data.jeton) },
  });
  if (!inv || statutEffectif(inv) !== 'ENVOYEE') {
    throw new ErreurEquipe('LIEN_INVALIDE', 'Ce lien est invalide ou a expiré.');
  }

  let existant = await db.utilisateur.findUnique({ where: { email: inv.email } });
  let motDePasseHash: string | undefined;
  if (!existant) {
    const { nom, prenom, motDePasse } = r.data;
    if (!nom || !prenom || !motDePasse) {
      throw new ErreurEquipe('DONNEES_INVALIDES', 'Nom, prénom et mot de passe sont requis.');
    }
    const erreur = verifierPolitique(motDePasse);
    if (erreur) throw new ErreurEquipe('DONNEES_INVALIDES', erreur);
    motDePasseHash = await hacherMotDePasse(motDePasse);
  }

  const resultat = await db.$transaction(async (tx) => {
    // Réservation du lien : un seul des acceptations concurrentes passe.
    const pris = await tx.invitation.updateMany({
      where: { id: inv.id, statut: 'ENVOYEE' },
      data: { statut: 'ACCEPTEE', accepteeLe: new Date() },
    });
    if (pris.count !== 1)
      throw new ErreurEquipe('LIEN_INVALIDE', 'Ce lien est invalide ou a expiré.');

    existant = existant ?? null;
    const utilisateur =
      existant ??
      (await tx.utilisateur.create({
        data: {
          email: inv.email,
          nom: r.data.nom!,
          prenom: r.data.prenom!,
          motDePasseHash: motDePasseHash!,
        },
      }));
    for (const centreId of inv.centreIds) {
      await tx.affectation.upsert({
        where: { utilisateurId_centreId: { utilisateurId: utilisateur.id, centreId } },
        update: { role: inv.role },
        create: { utilisateurId: utilisateur.id, centreId, role: inv.role },
      });
    }
    // Un franchisé invité : sa fiche est liée au compte, et ses accès alignés sur ses possessions actuelles.
    if (inv.role === 'GERANT') {
      await lierFicheALaConnexion(tx, utilisateur.id, inv.email, inv.centreIds);
    }
    return { utilisateurId: utilisateur.id, compteCree: !existant };
  });

  await journaliser(db, {
    utilisateurId: resultat.utilisateurId,
    action: 'INVITATION_ACCEPTEE',
    entite: 'Invitation',
    entiteId: inv.id,
    apres: { compteCree: resultat.compteCree, centreIds: inv.centreIds },
  });
  const accepte = await db.utilisateur.findUnique({ where: { id: resultat.utilisateurId } });
  await notifier(db, {
    utilisateurId: inv.inviteParId,
    type: 'INVITATION_ACCEPTEE',
    titre: 'Invitation acceptée',
    message:
      `${accepte?.prenom ?? ''} ${accepte?.nom ?? ''} (${inv.email}) a rejoint votre équipe.`.trim(),
    lien: '/equipe',
  });
  return resultat;
}
