import type { PrismaClient } from '@/generated/prisma/client';
import { peut, type Acteur } from '../droits';

/** Paramètre ajouté aux liens de la page Administration : la page ouverte propose d'y revenir. */
export const DEPUIS_ADMINISTRATION = 'depuis=administration';

export interface EntreeAdministration {
  id: string;
  titre: string;
  description: string;
  href: string;
  /** Ce que la personne peut y faire, en un mot : s'affiche en pastille. */
  portee: string;
}

/**
 * Tout ce qu'un profil peut gérer, déduit des droits (jamais d'une liste de rôles) : la page Administration
 * n'affiche que ces entrées, et le menu du compte n'y renvoie que s'il y en a une autre que la sécurité.
 */
export function entreesAdministration(acteur: Acteur): EntreeAdministration[] {
  const e: EntreeAdministration[] = [];
  if (peut(acteur, 'COMPTE_SIEGE_GERER')) {
    e.push({
      id: 'comptes-siege',
      titre: 'Comptes du siège',
      description:
        'Inviter, désactiver ou réactiver les comptes du siège, y compris les administrateurs.',
      href: '#comptes-siege',
      portee: 'Réseau',
    });
  }
  if (peut(acteur, 'GERANT_INVITER')) {
    e.push({
      id: 'gerants',
      titre: 'Gérants des centres',
      description:
        'Inviter le gérant de chaque centre, en un ou en lot, et suivre les invitations.',
      href: '/gerants',
      portee: 'Réseau',
    });
  }
  if (peut(acteur, 'FRANCHISE_LIRE')) {
    e.push({
      id: 'franchises',
      titre: 'Franchisés',
      description: peut(acteur, 'FRANCHISE_GERER')
        ? 'Les franchisés, leurs centres et leurs coordonnées : créer, rattacher, transférer.'
        : 'Les franchisés, leurs centres et leurs coordonnées.',
      href: '/franchises',
      portee: 'Réseau',
    });
  }
  if (peut(acteur, 'ADMINISTRATION_ECRIRE')) {
    e.push(
      {
        id: 'referentiel',
        titre: 'Référentiel et paramètres',
        description: 'Régions, sociétés, centres et paramètres du référentiel.',
        href: '/administration',
        portee: 'Réseau',
      },
      {
        id: 'journal',
        titre: 'Journal d’activité',
        description: 'Qui a fait quoi et quand, pour l’audit et les enquêtes.',
        href: '/administration/journal',
        portee: 'Réseau',
      },
    );
  }
  if (peut(acteur, 'IMPORTS_LIRE')) {
    e.push({
      id: 'imports',
      titre: 'Imports de données',
      description: 'Suivre les imports reçus, relancer ou déposer un fichier à la main.',
      href: '/imports',
      portee: 'Réseau',
    });
  }
  if (peut(acteur, 'EQUIPE_LIRE')) {
    e.push({
      id: 'equipe',
      titre: 'Mon équipe',
      description: peut(acteur, 'EQUIPE_ECRIRE')
        ? 'Inviter, changer le rôle ou retirer l’accès des membres de votre centre.'
        : 'Les membres de votre centre et leurs rôles.',
      href: '/equipe',
      portee: 'Mon centre',
    });
  }
  if (acteur.actif) {
    e.push({
      id: 'securite',
      titre: 'Sécurité du compte',
      description: 'Mot de passe, double facteur et sessions ouvertes.',
      href: '/securite',
      portee: 'Mon compte',
    });
  }
  return e;
}

/** Vrai quand la page a autre chose à offrir que la sécurité du compte. */
export function aUneAdministration(acteur: Acteur): boolean {
  return entreesAdministration(acteur).some((e) => e.id !== 'securite');
}

/** Centres actifs sans gérant et sans invitation de gérant en cours : ce qu'il reste à inviter. */
export async function centresSansGerant(db: PrismaClient): Promise<number> {
  const [centres, gerants, invitations] = await Promise.all([
    db.centre.findMany({ where: { actif: true }, select: { id: true } }),
    db.affectation.findMany({ where: { role: 'GERANT' }, select: { centreId: true } }),
    db.invitation.findMany({
      where: { role: 'GERANT', statut: 'ENVOYEE', expireLe: { gt: new Date() } },
      select: { centreIds: true },
    }),
  ]);
  const couverts = new Set([
    ...gerants.map((g) => g.centreId),
    ...invitations.flatMap((i) => i.centreIds),
  ]);
  return centres.filter((c) => !couverts.has(c.id)).length;
}
