import type { PrismaClient } from '@/generated/prisma/client';
import type { Acteur } from '../droits';
import { journaliser as ecrireJournal } from '../journal';
import { normaliserEmail } from './email';
import type { Limiteur } from './limitation';
import { hacherMotDePasse, verifierMotDePasse } from './mot-de-passe';

export type ResultatConnexion =
  | { ok: true; utilisateurId: string; versionJeton: number }
  | { ok: false; raison: 'IDENTIFIANTS_INVALIDES' | 'TROP_DE_TENTATIVES' };

// Empreinte d'un mot de passe quelconque : vérifiée quand l'e-mail est inconnu, pour que le temps de réponse
// ne révèle pas si un compte existe.
let empreinteLeurre: Promise<string> | undefined;
function leurre(): Promise<string> {
  empreinteLeurre ??= hacherMotDePasse('mot-de-passe-leurre-sans-valeur');
  return empreinteLeurre;
}

/**
 * Vérifie des identifiants. Message d'échec volontairement unique (compte inconnu, mot de passe faux,
 * compte désactivé) ; les échecs sont comptés par e-mail et par adresse IP, et journalisés sans le mot de passe.
 */
export async function authentifier(
  db: PrismaClient,
  limiteur: Limiteur,
  entree: { email: string; motDePasse: string; adresseIp?: string },
): Promise<ResultatConnexion> {
  const email = normaliserEmail(entree.email);
  const cles = [`email:${email}`, ...(entree.adresseIp ? [`ip:${entree.adresseIp}`] : [])];

  const bloques = await Promise.all(cles.map((c) => limiteur.bloque(c)));
  if (bloques.some(Boolean)) {
    await journaliser(db, 'CONNEXION_BLOQUEE', null, entree.adresseIp);
    return { ok: false, raison: 'TROP_DE_TENTATIVES' };
  }

  const utilisateur = await db.utilisateur.findUnique({ where: { email } });
  const valide = await verifierMotDePasse(
    utilisateur?.motDePasseHash ?? (await leurre()),
    entree.motDePasse,
  );

  if (!utilisateur || !valide || !utilisateur.actif) {
    await Promise.all(cles.map((c) => limiteur.echec(c)));
    await journaliser(db, 'CONNEXION_ECHEC', utilisateur?.id ?? null, entree.adresseIp);
    return { ok: false, raison: 'IDENTIFIANTS_INVALIDES' };
  }

  await limiteur.succes(`email:${email}`);
  await db.utilisateur.update({
    where: { id: utilisateur.id },
    data: { derniereConnexion: new Date() },
  });
  await journaliser(db, 'CONNEXION_REUSSIE', utilisateur.id, entree.adresseIp);
  return { ok: true, utilisateurId: utilisateur.id, versionJeton: utilisateur.versionJeton };
}

function journaliser(
  db: PrismaClient,
  action: string,
  utilisateurId: string | null,
  adresseIp?: string,
): Promise<void> {
  return ecrireJournal(db, {
    utilisateurId,
    action,
    entite: 'Utilisateur',
    entiteId: utilisateurId,
    adresseIp,
  });
}

/** Révoque toutes les sessions d'un utilisateur (changement de mot de passe, départ, compromission). */
export async function revoquerSessions(db: PrismaClient, utilisateurId: string): Promise<void> {
  await db.utilisateur.update({
    where: { id: utilisateurId },
    data: { versionJeton: { increment: 1 } },
  });
}

/**
 * Reconstruit l'acteur à partir de la base à chaque requête : un rôle retiré ou un compte désactivé
 * prend effet tout de suite. Renvoie `null` si le jeton est périmé (versionJeton différente) ou le compte inactif.
 */
export async function chargerActeur(
  db: PrismaClient,
  utilisateurId: string,
  versionJeton: number,
): Promise<
  | (Acteur & {
      email: string;
      nom: string;
      prenom: string;
      mfaActif: boolean;
      changerMotDePasseRequis: boolean;
    })
  | null
> {
  const u = await db.utilisateur.findUnique({
    where: { id: utilisateurId },
    include: { affectations: true },
  });
  if (!u?.actif || u.versionJeton !== versionJeton) return null;
  return {
    id: u.id,
    actif: u.actif,
    roleGlobal: u.roleGlobal,
    regionId: u.regionId,
    affectations: u.affectations.map((a) => ({ centreId: a.centreId, role: a.role })),
    email: u.email,
    nom: u.nom,
    prenom: u.prenom,
    mfaActif: u.mfaActifLe !== null,
    changerMotDePasseRequis: u.changerMotDePasseRequis,
  };
}
