import { createHash, randomBytes } from 'node:crypto';
import type { PrismaClient } from '@/generated/prisma/client';
import { emetteurMfa } from '../instance';
import { journaliser } from '../journal';
import { chiffrer, dechiffrer } from './chiffrement';
import type { Limiteur } from './limitation';
import { genererSecretTotp, uriOtpauth, verifierTotp } from './totp';

export const NB_CODES_SECOURS = 8;

const empreinte = (code: string) =>
  createHash('sha256').update(code.replace(/[\s-]/g, '').toUpperCase()).digest('hex');

function nouveauxCodesSecours(): string[] {
  return Array.from({ length: NB_CODES_SECOURS }, () => {
    const h = randomBytes(5).toString('hex').toUpperCase();
    return `${h.slice(0, 5)}-${h.slice(5)}`;
  });
}

export class ErreurMfa extends Error {}

/** Commence l'activation : génère un secret (chiffré) non encore actif et renvoie ce qu'il faut saisir dans l'application. */
export async function demarrerActivation(
  db: PrismaClient,
  secretApp: string,
  utilisateurId: string,
  emetteur: string = emetteurMfa(),
) {
  const u = await db.utilisateur.findUniqueOrThrow({ where: { id: utilisateurId } });
  if (u.mfaActifLe) throw new ErreurMfa('Le double facteur est déjà actif.');
  const secret = genererSecretTotp();
  await db.utilisateur.update({
    where: { id: u.id },
    data: { mfaSecret: chiffrer(secret, secretApp), mfaDernierPas: null },
  });
  return { secret, uri: uriOtpauth(secret, u.email, emetteur) };
}

/** Confirme avec un premier code ; renvoie les codes de secours, affichés une seule fois. */
export async function confirmerActivation(
  db: PrismaClient,
  limiteur: Limiteur,
  secretApp: string,
  utilisateurId: string,
  code: string,
  maintenant: number = Date.now(),
): Promise<string[]> {
  const cle = `mfa:${utilisateurId}`;
  if (await limiteur.bloque(cle))
    throw new ErreurMfa('Trop de tentatives. Réessayez dans quelques minutes.');
  const u = await db.utilisateur.findUniqueOrThrow({ where: { id: utilisateurId } });
  if (u.mfaActifLe || !u.mfaSecret) throw new ErreurMfa('Aucune activation en cours.');
  const pas = verifierTotp(dechiffrer(u.mfaSecret, secretApp), code, maintenant);
  if (pas === null) {
    await limiteur.echec(cle);
    throw new ErreurMfa('Code incorrect. Vérifiez l’heure de votre téléphone et réessayez.');
  }
  await limiteur.succes(cle);
  const codes = nouveauxCodesSecours();
  await db.utilisateur.update({
    where: { id: u.id },
    data: {
      mfaActifLe: new Date(),
      mfaDernierPas: pas,
      mfaCodesSecours: codes.map(empreinte),
      // Les sessions ouvertes avant l'activation sont révoquées par prudence.
      versionJeton: { increment: 1 },
    },
  });
  await journaliser(db, {
    utilisateurId: u.id,
    action: 'MFA_ACTIVE',
    entite: 'Utilisateur',
    entiteId: u.id,
  });
  return codes;
}

export type ResultatSecondFacteur = 'OK' | 'CODE_INVALIDE' | 'TROP_DE_TENTATIVES';

/** Vérifie un code TOTP ou un code de secours (à usage unique) à la connexion. */
export async function verifierSecondFacteur(
  db: PrismaClient,
  limiteur: Limiteur,
  secretApp: string,
  utilisateurId: string,
  code: string,
  maintenant: number = Date.now(),
): Promise<ResultatSecondFacteur> {
  const cle = `mfa:${utilisateurId}`;
  if (await limiteur.bloque(cle)) return 'TROP_DE_TENTATIVES';
  const u = await db.utilisateur.findUnique({ where: { id: utilisateurId } });
  if (!u?.actif || !u.mfaActifLe || !u.mfaSecret) return 'CODE_INVALIDE';

  const pas = verifierTotp(dechiffrer(u.mfaSecret, secretApp), code, maintenant, u.mfaDernierPas);
  if (pas !== null) {
    // Mise à jour conditionnelle : deux requêtes simultanées ne valident pas le même code.
    const m = await db.utilisateur.updateMany({
      where: {
        id: u.id,
        OR: [{ mfaDernierPas: null }, { mfaDernierPas: { lt: pas } }],
      },
      data: { mfaDernierPas: pas },
    });
    if (m.count === 1) {
      await limiteur.succes(cle);
      return 'OK';
    }
  } else {
    const h = empreinte(code);
    if (u.mfaCodesSecours.includes(h)) {
      const m = await db.utilisateur.updateMany({
        where: { id: u.id, mfaCodesSecours: { has: h } },
        data: { mfaCodesSecours: u.mfaCodesSecours.filter((x) => x !== h) },
      });
      if (m.count === 1) {
        await limiteur.succes(cle);
        await journaliser(db, {
          utilisateurId: u.id,
          action: 'MFA_CODE_SECOURS_UTILISE',
          entite: 'Utilisateur',
          entiteId: u.id,
          apres: { restants: u.mfaCodesSecours.length - 1 },
        });
        return 'OK';
      }
    }
  }
  await limiteur.echec(cle);
  await journaliser(db, {
    utilisateurId: u.id,
    action: 'MFA_ECHEC',
    entite: 'Utilisateur',
    entiteId: u.id,
  });
  return 'CODE_INVALIDE';
}

/** Désactivation par l'utilisateur (avec un code valide) ou par l'administrateur technique (script). */
export async function desactiverMfa(
  db: PrismaClient,
  utilisateurId: string,
  par: string | null,
): Promise<void> {
  await db.utilisateur.update({
    where: { id: utilisateurId },
    data: {
      mfaSecret: null,
      mfaActifLe: null,
      mfaDernierPas: null,
      mfaCodesSecours: [],
      versionJeton: { increment: 1 },
    },
  });
  await journaliser(db, {
    utilisateurId: par,
    action: 'MFA_DESACTIVE',
    entite: 'Utilisateur',
    entiteId: utilisateurId,
  });
}
