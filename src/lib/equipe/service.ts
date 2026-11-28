import type { PrismaClient, RoleCentre } from '@/generated/prisma/client';
import { type Acteur, peut } from '../droits';
import { listerCentresFiltres } from '../acces/liste-centres';
import { journaliser } from '../journal';
import { notifier } from '../notifications/service';
import { revoquerSessions } from '../auth/service';
import { statutEffectif } from './jeton-invitation';
import { ErreurEquipe } from './invitations';
import { LIBELLE_ROLE_CENTRE } from './courrier-invitation';

export interface LignePersonne {
  id: string;
  nom: string;
  prenom: string;
  email: string;
  derniereConnexion: Date | null;
  /** Rôle par centre ; absent = « Aucun accès ». */
  roles: Record<string, RoleCentre>;
}

export interface MatriceEquipe {
  centres: { id: string; nom: string; ville: string }[];
  personnes: LignePersonne[];
  /** Peut inviter et modifier (sinon lecture seule). */
  peutEcrire: boolean;
}

/**
 * Matrice personne × centre. Limitée aux centres de l'acteur : on ne voit jamais, même pour une personne
 * présente dans plusieurs sociétés, ses rôles dans les centres qui ne nous concernent pas.
 */
export async function matriceEquipe(db: PrismaClient, acteur: Acteur): Promise<MatriceEquipe> {
  if (!peut(acteur, 'EQUIPE_LIRE')) {
    throw new ErreurEquipe('DROIT_REFUSE', 'Accès à l’équipe refusé.');
  }
  const centres = await listerCentresFiltres(db, acteur, 'EQUIPE_LIRE');
  const ids = centres.map((c) => c.id);
  const affectations = await db.affectation.findMany({
    where: { centreId: { in: ids }, utilisateur: { actif: true } },
    include: { utilisateur: true },
  });
  const parPersonne = new Map<string, LignePersonne>();
  for (const a of affectations) {
    const u = a.utilisateur;
    const ligne = parPersonne.get(u.id) ?? {
      id: u.id,
      nom: u.nom,
      prenom: u.prenom,
      email: u.email,
      derniereConnexion: u.derniereConnexion,
      roles: {},
    };
    ligne.roles[a.centreId] = a.role;
    parPersonne.set(u.id, ligne);
  }
  return {
    centres: centres.map((c) => ({ id: c.id, nom: c.nom, ville: c.ville })),
    personnes: [...parPersonne.values()].sort((x, y) =>
      `${x.nom} ${x.prenom}`.localeCompare(`${y.nom} ${y.prenom}`, 'fr'),
    ),
    peutEcrire: centres.some((c) =>
      peut(acteur, 'EQUIPE_ECRIRE', { centre: { id: c.id, regionId: c.regionId, type: c.type } }),
    ),
  };
}

export async function invitationsEnCours(db: PrismaClient, acteur: Acteur) {
  if (!peut(acteur, 'EQUIPE_ECRIRE')) return [];
  const centres = await listerCentresFiltres(db, acteur, 'EQUIPE_ECRIRE');
  const ids = centres.map((c) => c.id);
  const liste = await db.invitation.findMany({
    where: { centreIds: { hasSome: ids }, statut: 'ENVOYEE' },
    orderBy: { createdAt: 'desc' },
  });
  const noms = new Map(centres.map((c) => [c.id, c.nom]));
  return liste.map((i) => ({
    id: i.id,
    email: i.email,
    role: i.role,
    centres: i.centreIds.map((id) => noms.get(id)).filter((n): n is string => !!n),
    expireLe: i.expireLe,
    statut: statutEffectif(i),
  }));
}

async function centreGerable(db: PrismaClient, acteur: Acteur, centreId: string) {
  const c = await db.centre.findUnique({ where: { id: centreId } });
  if (!c) throw new ErreurEquipe('INTROUVABLE', 'Centre introuvable.');
  if (
    !peut(acteur, 'EQUIPE_ECRIRE', { centre: { id: c.id, regionId: c.regionId, type: c.type } })
  ) {
    throw new ErreurEquipe('DROIT_REFUSE', 'Vous ne pouvez pas gérer l’équipe de ce centre.');
  }
  return c;
}

const ROLES: readonly RoleCentre[] = ['GERANT', 'RESPONSABLE', 'COLLABORATEUR'];

/** Un gérant ne peut pas modifier son propre accès : sinon, il pourrait se verrouiller hors du centre. */
function refuserSoiMeme(acteur: Acteur, utilisateurId: string) {
  if (utilisateurId === acteur.id) {
    throw new ErreurEquipe('DONNEES_INVALIDES', 'Vous ne pouvez pas modifier votre propre accès.');
  }
}

export async function changerRole(
  db: PrismaClient,
  acteur: Acteur,
  e: { utilisateurId: string; centreId: string; role: string },
): Promise<void> {
  if (!ROLES.includes(e.role as RoleCentre)) {
    throw new ErreurEquipe('DONNEES_INVALIDES', 'Rôle inconnu.');
  }
  refuserSoiMeme(acteur, e.utilisateurId);
  const centre = await centreGerable(db, acteur, e.centreId);
  const cle = { utilisateurId_centreId: { utilisateurId: e.utilisateurId, centreId: e.centreId } };
  const avant = await db.affectation.findUnique({ where: cle });
  if (!avant) throw new ErreurEquipe('INTROUVABLE', 'Cette personne n’a pas d’accès à ce centre.');
  await db.affectation.update({ where: cle, data: { role: e.role as RoleCentre } });
  await journaliser(db, {
    utilisateurId: acteur.id,
    action: 'ACCES_ROLE_MODIFIE',
    entite: 'Affectation',
    entiteId: e.utilisateurId,
    avant: { centreId: e.centreId, role: avant.role },
    apres: { centreId: e.centreId, role: e.role },
  });
  await notifier(db, {
    utilisateurId: e.utilisateurId,
    type: 'ACCES_MODIFIE',
    titre: 'Votre rôle a changé',
    message: `Votre rôle pour le centre ${centre.nom} est maintenant : ${LIBELLE_ROLE_CENTRE[e.role as RoleCentre]}.`,
  });
}

export async function retirerAcces(
  db: PrismaClient,
  acteur: Acteur,
  e: { utilisateurId: string; centreId: string },
): Promise<void> {
  refuserSoiMeme(acteur, e.utilisateurId);
  const centre = await centreGerable(db, acteur, e.centreId);
  const cle = { utilisateurId_centreId: { utilisateurId: e.utilisateurId, centreId: e.centreId } };
  const avant = await db.affectation.findUnique({ where: cle });
  if (!avant) throw new ErreurEquipe('INTROUVABLE', 'Cette personne n’a pas d’accès à ce centre.');
  await db.affectation.delete({ where: cle });
  await journaliser(db, {
    utilisateurId: acteur.id,
    action: 'ACCES_RETIRE',
    entite: 'Affectation',
    entiteId: e.utilisateurId,
    avant: { centreId: e.centreId, role: avant.role },
  });
  await notifier(db, {
    utilisateurId: e.utilisateurId,
    type: 'ACCES_MODIFIE',
    titre: 'Un accès a été retiré',
    message: `Vous n’avez plus accès au centre ${centre.nom}.`,
  });
  // Plus aucun accès nulle part : la session est coupée tout de suite.
  const reste = await db.affectation.count({ where: { utilisateurId: e.utilisateurId } });
  const u = await db.utilisateur.findUnique({ where: { id: e.utilisateurId } });
  if (reste === 0 && !u?.roleGlobal) await revoquerSessions(db, e.utilisateurId);
}
