import type { PrismaClient } from '@/generated/prisma/client';
import type { ServiceCourrier } from '../courrier';
import { type Acteur, peut } from '../droits';
import { empreinteJeton, genererJeton } from '../equipe/jeton-invitation';
import { journaliser } from '../journal';
import {
  envoyerCourrierChangementExige,
  envoyerCourrierMotDePasseChange,
  envoyerCourrierReinitialisation,
} from './courrier-mot-de-passe';
import type { Limiteur } from './limitation';
import { hacherMotDePasse, verifierMotDePasse, verifierPolitique } from './mot-de-passe';
import { normaliserEmail } from './email';

/** Durée de validité d'un lien de réinitialisation (hypothèse : 1 heure, à confirmer). */
export const VALIDITE_REINITIALISATION_MINUTES = 60;

export class ErreurMotDePasse extends Error {
  constructor(
    readonly code:
      | 'DONNEES_INVALIDES'
      | 'MOT_DE_PASSE_ACTUEL'
      | 'TROP_DE_TENTATIVES'
      | 'LIEN_INVALIDE'
      | 'DROIT_REFUSE'
      | 'INTROUVABLE',
    message: string,
  ) {
    super(message);
  }
}

export interface DepsMotDePasse {
  db: PrismaClient;
  courrier: ServiceCourrier;
  urlApp: string;
}

const expiration = (depuis: Date) =>
  new Date(depuis.getTime() + VALIDITE_REINITIALISATION_MINUTES * 60_000);

const nomComplet = (u: { prenom: string; nom: string }) => `${u.prenom} ${u.nom}`;

/** Les mails d'information ne doivent jamais faire échouer l'opération principale. */
async function enMeilleurEffort(f: () => Promise<void>): Promise<void> {
  try {
    await f();
  } catch {
    /* le mot de passe est déjà changé ; l'e-mail est une information */
  }
}

// ---------------------------------------------------------------------------------------------
// Tranche 2 : changer son mot de passe, connecté
// ---------------------------------------------------------------------------------------------

/**
 * Change le mot de passe de l'utilisateur connecté. Exige l'ancien (compté par le limiteur : un voleur de session ne peut
 * pas le deviner), applique la politique, révoque toutes les sessions (le nouveau numéro de version est renvoyé pour
 * rouvrir celle de l'appareil courant) et invalide les liens de réinitialisation en attente.
 */
export async function changerMotDePasse(
  deps: DepsMotDePasse,
  limiteur: Limiteur,
  utilisateurId: string,
  entree: { actuel: string; nouveau: string },
): Promise<{ versionJeton: number }> {
  const { db } = deps;
  const cle = `mdp:${utilisateurId}`;
  if (await limiteur.bloque(cle)) {
    throw new ErreurMotDePasse(
      'TROP_DE_TENTATIVES',
      'Trop de tentatives. Réessayez dans quelques minutes.',
    );
  }
  const u = await db.utilisateur.findUnique({ where: { id: utilisateurId } });
  if (!u?.actif) throw new ErreurMotDePasse('INTROUVABLE', 'Compte introuvable.');
  if (!(await verifierMotDePasse(u.motDePasseHash, entree.actuel))) {
    await limiteur.echec(cle);
    await journaliser(db, {
      utilisateurId: u.id,
      action: 'MOT_DE_PASSE_CHANGEMENT_REFUSE',
      entite: 'Utilisateur',
      entiteId: u.id,
    });
    throw new ErreurMotDePasse('MOT_DE_PASSE_ACTUEL', 'Le mot de passe actuel est incorrect.');
  }
  const probleme = verifierPolitique(entree.nouveau);
  if (probleme) throw new ErreurMotDePasse('DONNEES_INVALIDES', probleme);
  if (entree.nouveau === entree.actuel) {
    throw new ErreurMotDePasse(
      'DONNEES_INVALIDES',
      'Le nouveau mot de passe doit être différent de l’ancien.',
    );
  }
  const motDePasseHash = await hacherMotDePasse(entree.nouveau);
  const maj = await db.$transaction(async (tx) => {
    await tx.reinitialisationMotDePasse.updateMany({
      where: { utilisateurId: u.id, utiliseLe: null },
      data: { utiliseLe: new Date() },
    });
    return tx.utilisateur.update({
      where: { id: u.id },
      data: { motDePasseHash, changerMotDePasseRequis: false, versionJeton: { increment: 1 } },
      select: { versionJeton: true },
    });
  });
  await limiteur.succes(cle);
  await journaliser(db, {
    utilisateurId: u.id,
    action: 'MOT_DE_PASSE_CHANGE',
    entite: 'Utilisateur',
    entiteId: u.id,
  });
  await enMeilleurEffort(() => envoyerCourrierMotDePasseChange(deps.courrier, { a: u.email }));
  return { versionJeton: maj.versionJeton };
}

// ---------------------------------------------------------------------------------------------
// Tranche 3 : mot de passe oublié
// ---------------------------------------------------------------------------------------------

/** Crée un lien de réinitialisation (jeton aléatoire, empreinte seule stockée) et annule les liens précédents. */
async function creerLien(
  db: PrismaClient,
  utilisateurId: string,
  demandePar: string | null,
  maintenant: Date,
): Promise<{ jeton: string; expireLe: Date }> {
  const jeton = genererJeton();
  const expireLe = expiration(maintenant);
  await db.$transaction([
    db.reinitialisationMotDePasse.updateMany({
      where: { utilisateurId, utiliseLe: null },
      data: { utiliseLe: maintenant },
    }),
    db.reinitialisationMotDePasse.create({
      data: { utilisateurId, jetonHash: empreinteJeton(jeton), expireLe, demandePar },
    }),
  ]);
  return { jeton, expireLe };
}

/**
 * « Mot de passe oublié » : la réponse est toujours la même, que l'adresse existe ou non (rien n'est révélé). Les demandes
 * sont comptées par adresse et par IP, dans tous les cas, et au-delà de la limite elles sont ignorées sans le dire.
 */
export async function demanderReinitialisation(
  deps: DepsMotDePasse,
  limiteur: Limiteur,
  entree: { email: string; adresseIp?: string },
  maintenant: Date = new Date(),
): Promise<void> {
  const email = normaliserEmail(entree.email);
  if (!email.includes('@') || email.length > 200) return;
  const cles = [
    `reinit:email:${email}`,
    ...(entree.adresseIp ? [`reinit:ip:${entree.adresseIp}`] : []),
  ];
  const bloques = await Promise.all(cles.map((c) => limiteur.bloque(c)));
  await Promise.all(cles.map((c) => limiteur.echec(c)));
  if (bloques.some(Boolean)) return;

  const u = await deps.db.utilisateur.findUnique({ where: { email } });
  if (!u?.actif) return;
  const { jeton, expireLe } = await creerLien(deps.db, u.id, null, maintenant);
  await journaliser(deps.db, {
    utilisateurId: u.id,
    action: 'MOT_DE_PASSE_OUBLIE_DEMANDE',
    entite: 'Utilisateur',
    entiteId: u.id,
    adresseIp: entree.adresseIp,
  });
  await enMeilleurEffort(() =>
    envoyerCourrierReinitialisation(deps.courrier, {
      a: u.email,
      jeton,
      urlApp: deps.urlApp,
      expireLe,
    }),
  );
}

/** Le lien est-il utilisable ? Renvoie l'adresse (pour l'afficher) ou `null`. */
export async function apercuReinitialisation(
  db: PrismaClient,
  jeton: string,
  maintenant: Date = new Date(),
): Promise<{ email: string } | null> {
  if (jeton.length < 20 || jeton.length > 100) return null;
  const r = await db.reinitialisationMotDePasse.findUnique({
    where: { jetonHash: empreinteJeton(jeton) },
    include: { utilisateur: { select: { email: true, actif: true } } },
  });
  if (!r || r.utiliseLe || r.expireLe <= maintenant || !r.utilisateur.actif) return null;
  return { email: r.utilisateur.email };
}

/**
 * Choisit un nouveau mot de passe avec un lien. Le lien ne sert qu'une fois (réservation atomique), toutes les sessions
 * sont révoquées et les autres liens annulés. Le double facteur reste demandé à la connexion suivante.
 */
export async function reinitialiserMotDePasse(
  deps: DepsMotDePasse,
  entree: { jeton: string; motDePasse: string },
  maintenant: Date = new Date(),
): Promise<void> {
  const { db } = deps;
  const apercu = await apercuReinitialisation(db, entree.jeton, maintenant);
  if (!apercu) throw new ErreurMotDePasse('LIEN_INVALIDE', 'Ce lien est invalide ou a expiré.');
  const probleme = verifierPolitique(entree.motDePasse);
  if (probleme) throw new ErreurMotDePasse('DONNEES_INVALIDES', probleme);
  const motDePasseHash = await hacherMotDePasse(entree.motDePasse);
  const utilisateurId = await db.$transaction(async (tx) => {
    const reserve = await tx.reinitialisationMotDePasse.updateMany({
      where: {
        jetonHash: empreinteJeton(entree.jeton),
        utiliseLe: null,
        expireLe: { gt: maintenant },
      },
      data: { utiliseLe: maintenant },
    });
    if (reserve.count !== 1)
      throw new ErreurMotDePasse('LIEN_INVALIDE', 'Ce lien est invalide ou a expiré.');
    const r = await tx.reinitialisationMotDePasse.findUniqueOrThrow({
      where: { jetonHash: empreinteJeton(entree.jeton) },
    });
    await tx.reinitialisationMotDePasse.updateMany({
      where: { utilisateurId: r.utilisateurId, utiliseLe: null },
      data: { utiliseLe: maintenant },
    });
    await tx.utilisateur.update({
      where: { id: r.utilisateurId },
      data: { motDePasseHash, changerMotDePasseRequis: false, versionJeton: { increment: 1 } },
    });
    return r.utilisateurId;
  });
  await journaliser(db, {
    utilisateurId,
    action: 'MOT_DE_PASSE_REINITIALISE',
    entite: 'Utilisateur',
    entiteId: utilisateurId,
  });
  await enMeilleurEffort(() => envoyerCourrierMotDePasseChange(deps.courrier, { a: apercu.email }));
}

// ---------------------------------------------------------------------------------------------
// Tranche 4 : demander à quelqu'un de changer son mot de passe
// ---------------------------------------------------------------------------------------------

/**
 * Qui peut agir sur quel compte (droit COMPTE_REINITIALISER, vérifié côté serveur) :
 * - jamais sur soi-même ;
 * - l'administrateur : tous les comptes ;
 * - le siège : les comptes des centres (jamais un compte du siège) ;
 * - un gérant : les responsables et collaborateurs dont TOUS les accès sont dans ses propres centres (jamais un gérant,
 *   jamais quelqu'un qui travaille aussi pour un autre centre).
 */
async function chargerCibleAutorisee(db: PrismaClient, acteur: Acteur, cibleId: string) {
  if (!peut(acteur, 'COMPTE_REINITIALISER')) {
    throw new ErreurMotDePasse('DROIT_REFUSE', 'Vous ne pouvez pas réinitialiser de mot de passe.');
  }
  const refus = new ErreurMotDePasse('INTROUVABLE', 'Compte introuvable.');
  if (cibleId === acteur.id)
    throw new ErreurMotDePasse(
      'DROIT_REFUSE',
      'Utilisez « Changer mon mot de passe » pour votre propre compte.',
    );
  const cible = await db.utilisateur.findUnique({
    where: { id: cibleId },
    include: { affectations: true },
  });
  if (!cible?.actif) throw refus;
  if (acteur.roleGlobal === 'ADMIN') return cible;
  if (acteur.roleGlobal === 'SIEGE_QUALITE') {
    if (cible.roleGlobal) throw refus;
    return cible;
  }
  const miens = new Set(
    acteur.affectations.filter((a) => a.role === 'GERANT').map((a) => a.centreId),
  );
  const dansMesCentres =
    cible.affectations.length > 0 && cible.affectations.every((a) => miens.has(a.centreId));
  if (cible.roleGlobal || !dansMesCentres || cible.affectations.some((a) => a.role === 'GERANT')) {
    throw refus;
  }
  return cible;
}

/** Envoie à la personne un lien pour choisir un nouveau mot de passe ; son mot de passe actuel reste valable jusque-là. */
export async function envoyerLienReinitialisation(
  deps: DepsMotDePasse,
  acteur: Acteur & { prenom?: string; nom?: string },
  cibleId: string,
  maintenant: Date = new Date(),
): Promise<void> {
  const cible = await chargerCibleAutorisee(deps.db, acteur, cibleId);
  const { jeton, expireLe } = await creerLien(deps.db, cible.id, acteur.id, maintenant);
  await journaliser(deps.db, {
    utilisateurId: acteur.id,
    action: 'MOT_DE_PASSE_LIEN_ENVOYE',
    entite: 'Utilisateur',
    entiteId: cible.id,
  });
  const demandeur = acteur.prenom
    ? nomComplet({ prenom: acteur.prenom, nom: acteur.nom ?? '' })
    : 'Le siège qualité';
  try {
    await envoyerCourrierReinitialisation(deps.courrier, {
      a: cible.email,
      jeton,
      urlApp: deps.urlApp,
      expireLe,
      demandePar: demandeur,
    });
  } catch {
    throw new ErreurMotDePasse(
      'DONNEES_INVALIDES',
      'Le lien est créé mais l’e-mail n’a pas pu partir : réessayez.',
    );
  }
}

/**
 * Exige un nouveau mot de passe : les sessions de la personne sont fermées tout de suite, et à sa prochaine connexion
 * elle ne peut rien faire d'autre que choisir un nouveau mot de passe (utile si un compte est compromis).
 */
export async function exigerChangementMotDePasse(
  deps: DepsMotDePasse,
  acteur: Acteur & { prenom?: string; nom?: string },
  cibleId: string,
): Promise<void> {
  const cible = await chargerCibleAutorisee(deps.db, acteur, cibleId);
  await deps.db.utilisateur.update({
    where: { id: cible.id },
    data: { changerMotDePasseRequis: true, versionJeton: { increment: 1 } },
  });
  await journaliser(deps.db, {
    utilisateurId: acteur.id,
    action: 'MOT_DE_PASSE_CHANGEMENT_EXIGE',
    entite: 'Utilisateur',
    entiteId: cible.id,
  });
  const demandeur = acteur.prenom
    ? nomComplet({ prenom: acteur.prenom, nom: acteur.nom ?? '' })
    : 'Le siège qualité';
  await enMeilleurEffort(() =>
    envoyerCourrierChangementExige(deps.courrier, { a: cible.email, demandePar: demandeur }),
  );
}
