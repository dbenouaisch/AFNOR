import type { Prisma, PrismaClient } from '@/generated/prisma/client';
import { chiffrer, dechiffrer, type UsageChiffrement } from '../auth/chiffrement';
import { getSessionSecret } from '../env';

// Dépôt des réglages d'administration. Le secret n'est jamais stocké ni renvoyé en clair hors de ce module :
// il est chiffré à l'écriture et déchiffré à la lecture avec une clé dérivée de SESSION_SECRET (usage « reglages »).

export type CleReglage = 'messagerie' | 'dropbox';

export type LectureReglage<T> =
  | { etat: 'absent' }
  | { etat: 'present'; valeur: T; secret: string | null; modifieLe: Date }
  // Le secret existe mais ne se déchiffre plus (SESSION_SECRET changé) : l'administrateur doit le ressaisir.
  | { etat: 'a_redefinir'; valeur: T; modifieLe: Date };

const USAGE: UsageChiffrement = 'reglages';

export async function lireReglage<T>(
  db: PrismaClient,
  cle: CleReglage,
): Promise<LectureReglage<T>> {
  const ligne = await db.reglage.findUnique({ where: { cle } });
  if (!ligne) return { etat: 'absent' };
  const valeur = ligne.valeur as T;
  const modifieLe = ligne.updatedAt;
  if (ligne.secretChiffre === null) return { etat: 'present', valeur, secret: null, modifieLe };
  // Lu hors du try : une variable d'environnement absente ou invalide est une panne, pas un secret à redéfinir.
  const secretSession = getSessionSecret();
  try {
    const secret = dechiffrer(ligne.secretChiffre, secretSession, USAGE);
    return { etat: 'present', valeur, secret, modifieLe };
  } catch {
    return { etat: 'a_redefinir', valeur, modifieLe };
  }
}

/** `secret` : chaîne = remplacer, `undefined` = conserver l'existant, `null` = effacer. */
export async function ecrireReglage<T>(
  db: PrismaClient,
  cle: CleReglage,
  valeur: T,
  secret: string | null | undefined,
  acteurId: string,
): Promise<void> {
  const json = valeur as Prisma.InputJsonValue;
  const secretChiffre =
    secret === undefined
      ? undefined
      : secret === null
        ? null
        : chiffrer(secret, getSessionSecret(), USAGE);
  await db.reglage.upsert({
    where: { cle },
    create: { cle, valeur: json, secretChiffre: secretChiffre ?? null, modifiePar: acteurId },
    update: {
      valeur: json,
      modifiePar: acteurId,
      ...(secretChiffre !== undefined && { secretChiffre }),
    },
  });
}

export async function effacerReglage(db: PrismaClient, cle: CleReglage): Promise<void> {
  await db.reglage.deleteMany({ where: { cle } });
}
