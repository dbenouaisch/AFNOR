import type { PrismaClient } from '@/generated/prisma/client';
import { type ServiceCourrier } from '../courrier';
import { type Acteur, peut } from '../droits';
import { getIdentite } from '../instance';
import { envoyerCourrierInvitation } from './courrier-invitation';
import { creerInvitation, ErreurEquipe, renvoyerInvitation } from './invitations';
import { statutEffectif, type StatutAffiche } from './jeton-invitation';

export const LIGNES_MAX_LOT = 200;

export interface LigneLot {
  centre: string;
  email: string;
}

/**
 * Lit une liste « centre;e-mail » (une ligne par gérant ; séparateur point-virgule, virgule ou tabulation).
 * Une première ligne d'en-tête (sans « @ » dans la deuxième colonne) est ignorée.
 */
export function lireListeGerants(texte: string): LigneLot[] {
  const lignes: LigneLot[] = [];
  for (const brute of texte.split(/\r?\n/)) {
    const l = brute.trim();
    if (!l) continue;
    const morceaux = l.split(/[;\t,]/).map((m) => m.trim());
    if (morceaux.length < 2) {
      lignes.push({ centre: l, email: '' });
      continue;
    }
    const [centre = '', email = ''] = morceaux;
    if (lignes.length === 0 && !email.includes('@') && /centre|nom|e-?mail|mail/i.test(l)) continue;
    lignes.push({ centre, email });
  }
  return lignes;
}

export interface ResultatLigne {
  ligne: number;
  centre: string;
  email: string;
  etat: 'ENVOYEE' | 'ERREUR';
  message: string;
}

export interface DepsGerants {
  db: PrismaClient;
  courrier: ServiceCourrier;
  urlApp: string;
}

function exigerDroit(acteur: Acteur) {
  if (!peut(acteur, 'GERANT_INVITER')) {
    throw new ErreurEquipe('DROIT_REFUSE', 'Vous ne pouvez pas inviter de gérant.');
  }
}

const normaliserNom = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Invite le gérant de chaque centre de la liste. Chaque ligne est traitée seule : une erreur (centre inconnu, adresse
 * invalide, invitation déjà en cours…) n'arrête pas les autres. Le centre est reconnu par son nom (accents et
 * majuscules ignorés) ; un nom ambigu est refusé.
 */
export async function inviterGerants(
  deps: DepsGerants,
  acteur: Acteur,
  lignes: readonly LigneLot[],
): Promise<ResultatLigne[]> {
  exigerDroit(acteur);
  if (lignes.length === 0) throw new ErreurEquipe('DONNEES_INVALIDES', 'La liste est vide.');
  if (lignes.length > LIGNES_MAX_LOT) {
    throw new ErreurEquipe('DONNEES_INVALIDES', `Au plus ${LIGNES_MAX_LOT} lignes à la fois.`);
  }
  const centres = await deps.db.centre.findMany({
    where: { actif: true },
    select: { id: true, nom: true },
  });
  const parNom = new Map<string, { id: string; nom: string }[]>();
  for (const c of centres) {
    const k = normaliserNom(c.nom);
    parNom.set(k, [...(parNom.get(k) ?? []), c]);
  }
  const resultats: ResultatLigne[] = [];
  const vus = new Set<string>();
  for (const [i, l] of lignes.entries()) {
    const base = { ligne: i + 1, centre: l.centre, email: l.email };
    const trouves = parNom.get(normaliserNom(l.centre)) ?? [];
    const doublon = `${trouves[0]?.id}|${l.email.trim().toLowerCase()}`;
    if (trouves.length !== 1) {
      resultats.push({
        ...base,
        etat: 'ERREUR',
        message: trouves.length === 0 ? 'Centre inconnu.' : 'Plusieurs centres portent ce nom.',
      });
      continue;
    }
    if (vus.has(doublon)) {
      resultats.push({ ...base, etat: 'ERREUR', message: 'Ligne en double.' });
      continue;
    }
    vus.add(doublon);
    const centre = trouves[0]!;
    const nomClient = getIdentite().clientNom;
    try {
      const inv = await creerInvitation(deps.db, acteur, {
        email: l.email,
        role: 'GERANT',
        centreIds: [centre.id],
      });
      try {
        await envoyerCourrierInvitation(deps.courrier, {
          a: inv.email,
          jeton: inv.jeton,
          urlApp: deps.urlApp,
          role: 'GERANT',
          centres: [centre.nom],
          inviteParNom: `Le siège qualité de ${nomClient}`,
          nomClient,
          expireLe: inv.expireLe,
        });
        resultats.push({ ...base, etat: 'ENVOYEE', message: 'Invitation envoyée.' });
      } catch {
        resultats.push({
          ...base,
          etat: 'ERREUR',
          message: 'Invitation créée mais e-mail non parti : utilisez « Renvoyer ».',
        });
      }
    } catch (e) {
      if (e instanceof ErreurEquipe) {
        resultats.push({ ...base, etat: 'ERREUR', message: e.message });
      } else {
        throw e;
      }
    }
  }
  return resultats;
}

export interface InvitationGerant {
  id: string;
  email: string;
  centres: string[];
  statut: StatutAffiche;
  envoyeeLe: Date;
  expireLe: Date;
}

/** Suivi des invitations de gérants, de la plus récente à la plus ancienne (droit GERANT_INVITER). */
export async function listerInvitationsGerants(
  db: PrismaClient,
  acteur: Acteur,
  maintenant: Date = new Date(),
): Promise<InvitationGerant[]> {
  exigerDroit(acteur);
  const [liste, centres] = await Promise.all([
    db.invitation.findMany({
      where: { role: 'GERANT' },
      orderBy: { createdAt: 'desc' },
      take: 500,
    }),
    db.centre.findMany({ select: { id: true, nom: true } }),
  ]);
  const noms = new Map(centres.map((c) => [c.id, c.nom]));
  return liste.map((i) => ({
    id: i.id,
    email: i.email,
    centres: i.centreIds.map((id) => noms.get(id) ?? 'Centre supprimé'),
    statut: statutEffectif(i, maintenant),
    envoyeeLe: i.createdAt,
    expireLe: i.expireLe,
  }));
}

/** Renvoie une invitation de gérant (nouveau lien) et l'e-mail correspondant. */
export async function renvoyerInvitationGerant(
  deps: DepsGerants,
  acteur: Acteur,
  invitationId: string,
): Promise<void> {
  exigerDroit(acteur);
  const inv = await renvoyerInvitation(deps.db, acteur, invitationId);
  const base = await deps.db.invitation.findUniqueOrThrow({ where: { id: invitationId } });
  const centres = await deps.db.centre.findMany({ where: { id: { in: base.centreIds } } });
  const nomClient = getIdentite().clientNom;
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
}
