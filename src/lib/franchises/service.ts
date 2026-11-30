import { z } from 'zod';
import type { Prisma, PrismaClient } from '@/generated/prisma/client';
import { normaliserEmail } from '../auth/email';
import type { ServiceCourrier } from '../courrier';
import { peut, type Acteur } from '../droits';
import { envoyerCourrierInvitation } from '../equipe/courrier-invitation';
import { creerInvitation, ErreurEquipe } from '../equipe/invitations';
import { getIdentite } from '../instance';
import { journaliser } from '../journal';
import { ErreurFranchise, estDoublon } from './erreurs';
import { normaliserTelephone } from './telephone';

export { ErreurFranchise } from './erreurs';
export { lierFicheALaConnexion } from './liaison';

export interface DepsFranchises {
  db: PrismaClient;
  courrier: ServiceCourrier;
  urlApp: string;
}

type Tx = Prisma.TransactionClient;

function exigerGestion(acteur: Acteur) {
  if (!peut(acteur, 'FRANCHISE_GERER')) {
    throw new ErreurFranchise('DROIT_REFUSE', 'Action réservée au siège qualité.');
  }
}
function exigerLecture(acteur: Acteur) {
  if (!peut(acteur, 'FRANCHISE_LIRE')) {
    throw new ErreurFranchise('DROIT_REFUSE', 'Accès refusé.');
  }
}

/** Date du jour (minuit UTC) : les possessions sont datées au jour près. */
function jour(d: Date = new Date()): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

function telephoneObligatoire(saisie: string): string {
  const t = normaliserTelephone(saisie);
  if (!t) throw new ErreurFranchise('DONNEES_INVALIDES', 'Numéro de téléphone invalide.');
  return t;
}

/** L'adresse ne doit servir à aucun compte ni à aucune autre fiche (hors `sauf`, la fiche modifiée). */
async function exigerEmailLibre(db: PrismaClient, email: string, sauf?: string) {
  const compte = await db.utilisateur.findUnique({
    where: { email },
    include: { franchise: true },
  });
  if (compte && (compte.roleGlobal || (compte.franchise && compte.franchise.id !== sauf))) {
    throw new ErreurFranchise('DOUBLON', 'Cette adresse correspond déjà à un autre compte.');
  }
  const fiche = await db.franchise.findFirst({ where: { emailInvite: email, id: { not: sauf } } });
  if (fiche) throw new ErreurFranchise('DOUBLON', 'Un autre franchisé utilise déjà cette adresse.');
  return compte;
}

/** Centres rattachables : franchises actives, sans propriétaire actuel. */
async function exigerCentresLibres(db: PrismaClient, centreIds: string[]) {
  const centres = await db.centre.findMany({
    where: { id: { in: centreIds } },
    include: { possessions: { where: { fin: null } } },
  });
  if (centres.length !== centreIds.length) {
    throw new ErreurFranchise('INTROUVABLE', 'Un des centres est introuvable.');
  }
  for (const c of centres) {
    if (c.type !== 'FRANCHISE' || !c.actif) {
      throw new ErreurFranchise('DONNEES_INVALIDES', `${c.nom} n’est pas une franchise active.`);
    }
    if (c.possessions.length > 0) {
      throw new ErreurFranchise('CONFLIT', `${c.nom} a déjà un propriétaire.`);
    }
  }
  return centres;
}

async function ouvrirAcces(tx: Tx, utilisateurId: string | null, centreId: string) {
  if (!utilisateurId) return;
  await tx.affectation.upsert({
    where: { utilisateurId_centreId: { utilisateurId, centreId } },
    update: { role: 'GERANT' },
    create: { utilisateurId, centreId, role: 'GERANT' },
  });
}

async function fermerAcces(tx: Tx, utilisateurId: string | null, centreId: string) {
  if (!utilisateurId) return;
  await tx.affectation.deleteMany({ where: { utilisateurId, centreId, role: 'GERANT' } });
}

/** Exécute une écriture de possession ; la contrainte « un seul propriétaire actuel » devient CONFLIT. */
async function enTransaction<T>(db: PrismaClient, f: (tx: Tx) => Promise<T>): Promise<T> {
  try {
    return await db.$transaction(f);
  } catch (e) {
    if (estDoublon(e)) throw new ErreurFranchise('CONFLIT', 'Ce centre a déjà un propriétaire.');
    throw e;
  }
}

async function envoyerInvitation(
  deps: DepsFranchises,
  acteur: Acteur,
  email: string,
  centreIds: string[],
) {
  let inv;
  try {
    inv = await creerInvitation(deps.db, acteur, { email, role: 'GERANT', centreIds });
  } catch (e) {
    if (e instanceof ErreurEquipe) throw new ErreurFranchise('DOUBLON', e.message);
    throw e;
  }
  const centres = await deps.db.centre.findMany({
    where: { id: { in: centreIds } },
    orderBy: { nom: 'asc' },
  });
  const nomClient = getIdentite().clientNom;
  try {
    await envoyerCourrierInvitation(deps.courrier, {
      a: inv.email,
      jeton: inv.jeton,
      urlApp: deps.urlApp,
      role: 'GERANT',
      centres: centres.map((c) => c.nom),
      inviteParNom: `Le siège qualité de ${nomClient}`,
      nomClient,
      expireLe: inv.expireLe,
    });
  } catch (e) {
    // E-mail non parti : l'invitation est annulée, sinon elle bloquerait tout nouvel essai pendant 7 jours.
    await deps.db.invitation.update({ where: { id: inv.id }, data: { statut: 'ANNULEE' } });
    throw e;
  }
}

/** Centres actifs que le franchisé possède aujourd'hui : ceux que couvre une invitation. */
async function centresActifsPossedes(db: PrismaClient, franchiseId: string): Promise<string[]> {
  const ouvertes = await db.possession.findMany({
    where: { franchiseId, fin: null, centre: { actif: true } },
    select: { centreId: true },
  });
  return ouvertes.map((p) => p.centreId);
}

const CreationSchema = z.object({
  nom: z.string().trim().min(1).max(100),
  prenom: z.string().trim().min(1).max(100),
  email: z.string().trim().toLowerCase().email().max(200),
  telephone: z.string().max(40),
  centreIds: z.array(z.uuid()).min(1).max(100),
  notes: z.string().trim().max(2000).optional(),
  entreeLe: z.iso.date().optional(),
});

/**
 * Crée un franchisé propriétaire des centres donnés. Compte existant (gérant déjà là) : la fiche lui est liée et
 * l'accès ouvert tout de suite. Sinon : invitation GERANT, l'accès s'ouvre à l'acceptation.
 */
export async function creerFranchise(
  deps: DepsFranchises,
  acteur: Acteur,
  entree: unknown,
): Promise<{ id: string }> {
  exigerGestion(acteur);
  const r = CreationSchema.safeParse(entree);
  if (!r.success) throw new ErreurFranchise('DONNEES_INVALIDES', 'Données invalides.');
  const { db } = deps;
  const email = normaliserEmail(r.data.email);
  const telephone = telephoneObligatoire(r.data.telephone);
  const centreIds = [...new Set(r.data.centreIds)];
  const compte = await exigerEmailLibre(db, email);
  await exigerCentresLibres(db, centreIds);
  const debut = jour();

  const fiche = await enTransaction(db, async (tx) => {
    const f = await tx.franchise.create({
      data: {
        utilisateurId: compte?.id ?? null,
        emailInvite: compte ? null : email,
        nomProvisoire: compte ? null : r.data.nom,
        prenomProvisoire: compte ? null : r.data.prenom,
        telephone,
        notes: r.data.notes || null,
        entreeLe: r.data.entreeLe ? new Date(r.data.entreeLe) : null,
      },
    });
    for (const centreId of centreIds) {
      await tx.possession.create({ data: { franchiseId: f.id, centreId, debut } });
      await ouvrirAcces(tx, compte?.id ?? null, centreId);
    }
    return f;
  });

  if (!compte) {
    try {
      await envoyerInvitation(deps, acteur, email, centreIds);
    } catch (e) {
      // Pas de fiche orpheline sans invitation : on revient en arrière.
      await db.franchise.delete({ where: { id: fiche.id } });
      throw e;
    }
  }
  await journaliser(db, {
    utilisateurId: acteur.id,
    action: 'FRANCHISE_CREEE',
    entite: 'Franchise',
    entiteId: fiche.id,
    apres: { centreIds, compteExistant: !!compte },
  });
  return { id: fiche.id };
}

async function chargerFiche(db: PrismaClient, id: string) {
  const f = await db.franchise.findUnique({ where: { id } });
  if (!f) throw new ErreurFranchise('INTROUVABLE', 'Franchisé introuvable.');
  return f;
}

/** Rattache un centre : possession ouverte et accès GERANT, dans la même transaction. */
export async function rattacherCentre(
  db: PrismaClient,
  acteur: Acteur,
  franchiseId: string,
  centreId: string,
  le: Date = new Date(),
  deps?: DepsFranchises,
): Promise<void> {
  exigerGestion(acteur);
  const f = await chargerFiche(db, franchiseId);
  if (!f.actif) throw new ErreurFranchise('DONNEES_INVALIDES', 'Ce franchisé est désactivé.');
  await exigerCentresLibres(db, [centreId]);
  await enTransaction(db, async (tx) => {
    await tx.possession.create({ data: { franchiseId, centreId, debut: jour(le) } });
    await ouvrirAcces(tx, f.utilisateurId, centreId);
  });
  // Pas de compte et plus d'invitation valable (désactivé puis réactivé, invitation expirée) : on en renvoie une,
  // sinon l'accès ne s'ouvrirait jamais. Une invitation en cours suffit : l'acceptation aligne sur les possessions.
  if (!f.utilisateurId && f.emailInvite && deps) {
    const enCours = await db.invitation.findFirst({
      where: { email: f.emailInvite, statut: 'ENVOYEE', expireLe: { gt: new Date() } },
    });
    if (!enCours) {
      await envoyerInvitation(
        deps,
        acteur,
        f.emailInvite,
        await centresActifsPossedes(db, franchiseId),
      );
    }
  }
  await journaliser(db, {
    utilisateurId: acteur.id,
    action: 'CENTRE_RATTACHE',
    entite: 'Franchise',
    entiteId: franchiseId,
    apres: { centreId },
  });
}

/** Détache un centre : la possession est datée, l'accès GERANT retiré. Jamais le dernier centre. */
export async function detacherCentre(
  db: PrismaClient,
  acteur: Acteur,
  franchiseId: string,
  centreId: string,
  le: Date = new Date(),
): Promise<void> {
  exigerGestion(acteur);
  const f = await chargerFiche(db, franchiseId);
  const ouvertes = await db.possession.findMany({ where: { franchiseId, fin: null } });
  const p = ouvertes.find((o) => o.centreId === centreId);
  if (!p) throw new ErreurFranchise('INTROUVABLE', 'Ce centre n’appartient pas à ce franchisé.');
  if (ouvertes.length === 1) {
    throw new ErreurFranchise(
      'DONNEES_INVALIDES',
      'C’est son dernier centre : transférez-le ou désactivez le franchisé plutôt que de le retirer.',
    );
  }
  await db.$transaction(async (tx) => {
    await tx.possession.update({ where: { id: p.id }, data: { fin: jour(le) } });
    await fermerAcces(tx, f.utilisateurId, centreId);
  });
  await journaliser(db, {
    utilisateurId: acteur.id,
    action: 'CENTRE_DETACHE',
    entite: 'Franchise',
    entiteId: franchiseId,
    apres: { centreId },
  });
}

/** Revente : le centre change de propriétaire en une opération. L'équipe du centre garde ses accès. */
export async function transfererCentre(
  db: PrismaClient,
  acteur: Acteur,
  centreId: string,
  versFranchiseId: string,
  le: Date = new Date(),
): Promise<void> {
  exigerGestion(acteur);
  const vers = await chargerFiche(db, versFranchiseId);
  if (!vers.actif) throw new ErreurFranchise('DONNEES_INVALIDES', 'Ce franchisé est désactivé.');
  const actuelle = await db.possession.findFirst({
    where: { centreId, fin: null },
    include: { franchise: true },
  });
  if (!actuelle) throw new ErreurFranchise('INTROUVABLE', 'Ce centre n’a pas de propriétaire.');
  if (actuelle.franchiseId === versFranchiseId) {
    throw new ErreurFranchise('DONNEES_INVALIDES', 'Ce centre appartient déjà à ce franchisé.');
  }
  const d = jour(le);
  await enTransaction(db, async (tx) => {
    await tx.possession.update({ where: { id: actuelle.id }, data: { fin: d } });
    await fermerAcces(tx, actuelle.franchise.utilisateurId, centreId);
    await tx.possession.create({ data: { franchiseId: versFranchiseId, centreId, debut: d } });
    await ouvrirAcces(tx, vers.utilisateurId, centreId);
  });
  await journaliser(db, {
    utilisateurId: acteur.id,
    action: 'CENTRE_TRANSFERE',
    entite: 'Centre',
    entiteId: centreId,
    avant: { franchiseId: actuelle.franchiseId },
    apres: { franchiseId: versFranchiseId },
  });
}

const IdentiteSchema = z.object({
  nom: z.string().trim().min(1).max(100),
  prenom: z.string().trim().min(1).max(100),
});

/**
 * Nom et prénom du franchisé. Ils vivent sur le compte (source unique : tous les écrans suivent) ; tant que
 * l'invitation n'est pas acceptée, sur la fiche.
 */
export async function modifierIdentite(
  db: PrismaClient,
  acteur: Acteur,
  franchiseId: string,
  entree: unknown,
): Promise<void> {
  exigerGestion(acteur);
  const r = IdentiteSchema.safeParse(entree);
  if (!r.success) throw new ErreurFranchise('DONNEES_INVALIDES', 'Nom et prénom sont requis.');
  const f = await db.franchise.findUnique({
    where: { id: franchiseId },
    include: { utilisateur: true },
  });
  if (!f) throw new ErreurFranchise('INTROUVABLE', 'Franchisé introuvable.');
  const { nom, prenom } = r.data;
  const avant = f.utilisateur
    ? { nom: f.utilisateur.nom, prenom: f.utilisateur.prenom }
    : { nom: f.nomProvisoire, prenom: f.prenomProvisoire };
  if (f.utilisateur) {
    await db.utilisateur.update({ where: { id: f.utilisateur.id }, data: { nom, prenom } });
  } else {
    await db.franchise.update({
      where: { id: franchiseId },
      data: { nomProvisoire: nom, prenomProvisoire: prenom },
    });
  }
  await journaliser(db, {
    utilisateurId: acteur.id,
    action: 'FRANCHISE_IDENTITE_MODIFIEE',
    entite: 'Franchise',
    entiteId: franchiseId,
    avant,
    apres: { nom, prenom },
  });
}

const ContactSchema = z.object({
  telephone: z.string().max(40).optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
  entreeLe: z.iso.date().nullable().optional(),
});

export async function modifierContact(
  db: PrismaClient,
  acteur: Acteur,
  franchiseId: string,
  entree: unknown,
): Promise<void> {
  exigerGestion(acteur);
  const r = ContactSchema.safeParse(entree);
  if (!r.success) throw new ErreurFranchise('DONNEES_INVALIDES', 'Données invalides.');
  await chargerFiche(db, franchiseId);
  const e = r.data;
  await db.franchise.update({
    where: { id: franchiseId },
    data: {
      ...(e.telephone !== undefined ? { telephone: telephoneObligatoire(e.telephone) } : {}),
      ...(e.notes !== undefined ? { notes: e.notes || null } : {}),
      ...(e.entreeLe !== undefined ? { entreeLe: e.entreeLe ? new Date(e.entreeLe) : null } : {}),
    },
  });
  await journaliser(db, {
    utilisateurId: acteur.id,
    action: 'FRANCHISE_CONTACT_MODIFIE',
    entite: 'Franchise',
    entiteId: franchiseId,
  });
}

/**
 * Change l'adresse de connexion. Compte existant : sessions révoquées, l'ancienne et la nouvelle adresse sont
 * prévenues. Invitation en cours : elle est annulée et renvoyée à la nouvelle adresse.
 */
export async function modifierEmail(
  deps: DepsFranchises,
  acteur: Acteur,
  franchiseId: string,
  saisie: string,
): Promise<void> {
  exigerGestion(acteur);
  const { db } = deps;
  const r = z.string().trim().toLowerCase().email().max(200).safeParse(saisie);
  if (!r.success) throw new ErreurFranchise('DONNEES_INVALIDES', 'Adresse e-mail invalide.');
  const email = normaliserEmail(r.data);
  const f = await db.franchise.findUnique({
    where: { id: franchiseId },
    include: { utilisateur: true },
  });
  if (!f) throw new ErreurFranchise('INTROUVABLE', 'Franchisé introuvable.');
  const ancien = f.utilisateur?.email ?? f.emailInvite;
  if (ancien === email) return;
  const autre = await exigerEmailLibre(db, email, f.id);
  if (autre && autre.id !== f.utilisateurId) {
    throw new ErreurFranchise('DOUBLON', 'Cette adresse correspond déjà à un autre compte.');
  }

  if (f.utilisateur) {
    try {
      await db.$transaction([
        db.utilisateur.update({
          where: { id: f.utilisateur.id },
          data: { email, versionJeton: { increment: 1 } },
        }),
        // Un lien envoyé à l'ancienne boîte ne doit plus permettre de choisir le mot de passe.
        db.reinitialisationMotDePasse.updateMany({
          where: { utilisateurId: f.utilisateur.id, utiliseLe: null },
          data: { utiliseLe: new Date() },
        }),
      ]);
    } catch (e) {
      if (estDoublon(e)) throw new ErreurFranchise('DOUBLON', 'Cette adresse est déjà utilisée.');
      throw e;
    }
    const texte =
      'L’adresse de connexion de votre compte Cockpit Qualité a été modifiée par le siège. ' +
      `Nouvelle adresse : ${email}. Si vous n’êtes pas à l’origine de cette demande, contactez le siège qualité.`;
    for (const a of [ancien!, email]) {
      await deps.courrier.envoyer({
        a,
        objet: 'Votre adresse de connexion a changé',
        texte,
        html: `<p>${texte}</p>`,
      });
    }
  } else {
    // Annulation directe : passer par les droits par centre échouerait si un centre a été désactivé.
    if (ancien) {
      await db.invitation.updateMany({
        where: { email: ancien, statut: 'ENVOYEE' },
        data: { statut: 'ANNULEE' },
      });
    }
    const centres = await centresActifsPossedes(db, f.id);
    // L'adresse n'est enregistrée qu'une fois la nouvelle invitation partie : un échec laisse réessayer.
    if (centres.length > 0) await envoyerInvitation(deps, acteur, email, centres);
    await db.franchise.update({ where: { id: f.id }, data: { emailInvite: email } });
  }
  await journaliser(db, {
    utilisateurId: acteur.id,
    action: 'FRANCHISE_EMAIL_MODIFIE',
    entite: 'Franchise',
    entiteId: f.id,
  });
}

/**
 * Désactiver : toutes les possessions fermées, les accès GERANT de ces centres retirés (et eux seuls), le compte
 * désactivé, ses sessions révoquées. Réactiver : la fiche et le compte, sans centre ; on en rattache ensuite.
 */
export async function changerEtatFranchise(
  db: PrismaClient,
  acteur: Acteur,
  franchiseId: string,
  actif: boolean,
): Promise<void> {
  exigerGestion(acteur);
  const f = await chargerFiche(db, franchiseId);
  if (f.utilisateurId === acteur.id) {
    throw new ErreurFranchise(
      'DONNEES_INVALIDES',
      'Vous ne pouvez pas modifier votre propre compte.',
    );
  }
  await db.$transaction(async (tx) => {
    if (!actif) {
      const ouvertes = await tx.possession.findMany({ where: { franchiseId, fin: null } });
      for (const p of ouvertes) {
        await tx.possession.update({ where: { id: p.id }, data: { fin: jour() } });
        await fermerAcces(tx, f.utilisateurId, p.centreId);
      }
      if (f.emailInvite) {
        await tx.invitation.updateMany({
          where: { email: f.emailInvite, statut: 'ENVOYEE' },
          data: { statut: 'ANNULEE' },
        });
      }
    }
    await tx.franchise.update({ where: { id: franchiseId }, data: { actif } });
    if (f.utilisateurId) {
      await tx.utilisateur.update({
        where: { id: f.utilisateurId },
        data: actif ? { actif: true } : { actif: false, versionJeton: { increment: 1 } },
      });
    }
  });
  await journaliser(db, {
    utilisateurId: acteur.id,
    action: actif ? 'FRANCHISE_REACTIVEE' : 'FRANCHISE_DESACTIVEE',
    entite: 'Franchise',
    entiteId: franchiseId,
  });
}

const CentreSchema = z.object({
  code: z.string().trim().max(40).nullable().optional(),
  adresse: z.string().trim().max(200).nullable().optional(),
  codePostal: z.string().trim().max(10).nullable().optional(),
  telephone: z.string().max(40).nullable().optional(),
});

/** Coordonnées d'un centre : code externe unique en majuscules, téléphone normalisé. */
export async function modifierCentre(
  db: PrismaClient,
  acteur: Acteur,
  centreId: string,
  entree: unknown,
): Promise<void> {
  exigerGestion(acteur);
  const r = CentreSchema.safeParse(entree);
  if (!r.success) throw new ErreurFranchise('DONNEES_INVALIDES', 'Données invalides.');
  const e = r.data;
  const vide = (v: string | null | undefined) => (v === undefined ? undefined : v ? v : null);
  try {
    await db.centre.update({
      where: { id: centreId },
      data: {
        ...(e.code !== undefined ? { code: e.code ? e.code.toUpperCase() : null } : {}),
        ...(e.adresse !== undefined ? { adresse: vide(e.adresse) } : {}),
        ...(e.codePostal !== undefined ? { codePostal: vide(e.codePostal) } : {}),
        ...(e.telephone !== undefined
          ? { telephone: e.telephone ? telephoneObligatoire(e.telephone) : null }
          : {}),
      },
    });
  } catch (err) {
    if (estDoublon(err))
      throw new ErreurFranchise('DOUBLON', 'Ce code est déjà utilisé par un autre centre.');
    if ((err as { code?: string }).code === 'P2025') {
      throw new ErreurFranchise('INTROUVABLE', 'Centre introuvable.');
    }
    throw err;
  }
  await journaliser(db, {
    utilisateurId: acteur.id,
    action: 'CENTRE_MODIFIE',
    entite: 'Centre',
    entiteId: centreId,
  });
}

export type EtatCompte = 'ACTIF' | 'INVITE' | 'DESACTIVE';

export interface LigneFranchise {
  id: string;
  nom: string;
  prenom: string;
  email: string;
  telephone: string | null;
  actif: boolean;
  compte: EtatCompte;
  centres: { id: string; nom: string; ville: string }[];
}

export interface FicheFranchise extends LigneFranchise {
  notes: string | null;
  entreeLe: Date | null;
  historique: { centreId: string; centre: string; debut: Date; fin: Date | null }[];
}

const inclusion = {
  utilisateur: true,
  possessions: { include: { centre: true }, orderBy: { debut: 'desc' } },
} as const;

type FicheChargee = Prisma.FranchiseGetPayload<{ include: typeof inclusion }>;

function versLigne(f: FicheChargee): LigneFranchise {
  const u = f.utilisateur;
  return {
    id: f.id,
    nom: u?.nom ?? f.nomProvisoire ?? '',
    prenom: u?.prenom ?? f.prenomProvisoire ?? '',
    email: u?.email ?? f.emailInvite ?? '',
    telephone: f.telephone,
    actif: f.actif,
    compte: !f.actif || (u && !u.actif) ? 'DESACTIVE' : u ? 'ACTIF' : 'INVITE',
    centres: f.possessions
      .filter((p) => p.fin === null)
      .map((p) => ({ id: p.centre.id, nom: p.centre.nom, ville: p.centre.ville }))
      .sort((a, b) => a.nom.localeCompare(b.nom, 'fr')),
  };
}

export async function listerFranchises(
  db: PrismaClient,
  acteur: Acteur,
): Promise<LigneFranchise[]> {
  exigerLecture(acteur);
  const fiches = await db.franchise.findMany({ include: inclusion });
  return fiches
    .map(versLigne)
    .sort((a, b) => `${a.nom} ${a.prenom}`.localeCompare(`${b.nom} ${b.prenom}`, 'fr'));
}

export async function ficheFranchise(
  db: PrismaClient,
  acteur: Acteur,
  id: string,
): Promise<FicheFranchise | null> {
  exigerLecture(acteur);
  const f = await db.franchise.findUnique({ where: { id }, include: inclusion });
  if (!f) return null;
  return {
    ...versLigne(f),
    notes: f.notes,
    entreeLe: f.entreeLe,
    historique: f.possessions.map((p) => ({
      centreId: p.centreId,
      centre: p.centre.nom,
      debut: p.debut,
      fin: p.fin,
    })),
  };
}

/** Centres franchisés actifs sans propriétaire actuel : ce qu'il reste à rattacher. */
export async function centresSansProprietaire(
  db: PrismaClient,
): Promise<{ id: string; nom: string; ville: string }[]> {
  return db.centre.findMany({
    where: { type: 'FRANCHISE', actif: true, possessions: { none: { fin: null } } },
    select: { id: true, nom: true, ville: true },
    orderBy: { nom: 'asc' },
  });
}
