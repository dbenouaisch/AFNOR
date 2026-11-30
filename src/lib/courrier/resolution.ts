import { getDb } from '../db';
import { lireReglage } from '../reglages/depot';
import { configSmtp, validerMessagerie } from '../reglages/messagerie';
import { creerCourrier } from './index';
import { expurger } from './expurger';
import { CourrierSmtp, type OptionsCourrierSmtp } from './smtp';
import type { Courrier, ServiceCourrier } from './types';

export type ConfigSmtp = OptionsCourrierSmtp;

export let fabriqueSmtp: (c: ConfigSmtp) => ServiceCourrier = (c) => new CourrierSmtp(c);
/** Tests uniquement : remplace la fabrique SMTP (sans argument, la rétablit). */
export function remplacerFabriqueSmtp(f?: (c: ConfigSmtp) => ServiceCourrier): void {
  fabriqueSmtp = f ?? ((c) => new CourrierSmtp(c));
  invaliderCourrier();
}

interface Resolu {
  service: ServiceCourrier;
  motDePasse: string | null;
}
// Cache sur globalThis (comme le client Prisma, db.ts) : Next.js embarque une copie de ce module par bundle
// (actions serveur, route handlers) ; une invalidation après enregistrement doit les atteindre toutes.
const partage = globalThis as unknown as { cacheCourrier?: Promise<Resolu> };

export function invaliderCourrier(): void {
  const ancien = partage.cacheCourrier;
  partage.cacheCourrier = undefined;
  // Libère les connexions du transport remplacé.
  void ancien?.then(
    ({ service }) => {
      (service as { close?: () => void }).close?.();
    },
    () => undefined,
  );
}

/**
 * Réglage en base d'abord : s'il existe, il est utilisé tel quel ou l'envoi échoue (pas de repli silencieux sur
 * instance.env, qui enverrait avec d'autres identifiants). Sans ligne : variables d'environnement.
 */
async function resoudre(): Promise<Resolu> {
  const l = await lireReglage<unknown>(getDb(), 'messagerie');
  if (l.etat === 'absent') return { service: creerCourrier(), motDePasse: null };
  if (l.etat === 'a_redefinir') {
    throw new Error(
      'Le mot de passe de la messagerie doit être saisi à nouveau (Administration > E-mails et notifications).',
    );
  }
  let r;
  try {
    r = validerMessagerie(l.valeur);
  } catch {
    throw new Error(
      'Les réglages de messagerie enregistrés sont invalides (Administration > E-mails et notifications).',
    );
  }
  if (r.identifiant && !l.secret) {
    throw new Error(
      'Le mot de passe de la messagerie est manquant (Administration > E-mails et notifications).',
    );
  }
  return { service: fabriqueSmtp(configSmtp(r, l.secret)), motDePasse: l.secret };
}

class CourrierResolu implements ServiceCourrier {
  async envoyer(c: Courrier): Promise<void> {
    const demande = (partage.cacheCourrier ??= resoudre());
    let motDePasse: string | null = null;
    try {
      const r = await demande;
      motDePasse = r.motDePasse;
      await r.service.envoyer(c);
    } catch (e) {
      // Une résolution en échec ne doit pas rester en cache : la correction par l'administrateur serait ignorée.
      if (partage.cacheCourrier === demande) invaliderCourrier();
      // Une erreur SMTP peut citer les identifiants : on ne laisse rien filtrer vers les journaux.
      if (motDePasse) {
        throw new Error(expurger(e instanceof Error ? e.message : String(e), motDePasse));
      }
      throw e;
    }
  }
}

export const courrierResolu: ServiceCourrier = new CourrierResolu();
