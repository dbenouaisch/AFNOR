import { getDb } from '../db';
import { lireReglage } from '../reglages/depot';
import { configSmtp, validerMessagerie } from '../reglages/messagerie';
import { creerCourrier } from './index';
import { CourrierSmtp, type OptionsCourrierSmtp } from './smtp';
import type { Courrier, ServiceCourrier } from './types';

export type ConfigSmtp = OptionsCourrierSmtp;

export let fabriqueSmtp: (c: ConfigSmtp) => ServiceCourrier = (c) => new CourrierSmtp(c);
/** Tests uniquement : remplace la fabrique SMTP (sans argument, la rétablit). */
export function remplacerFabriqueSmtp(f?: (c: ConfigSmtp) => ServiceCourrier): void {
  fabriqueSmtp = f ?? ((c) => new CourrierSmtp(c));
  invaliderCourrier();
}

let cache: Promise<ServiceCourrier> | undefined;

export function invaliderCourrier(): void {
  cache = undefined;
}

/**
 * Réglage en base d'abord : s'il existe, il est utilisé tel quel ou l'envoi échoue (pas de repli silencieux sur
 * instance.env, qui enverrait avec d'autres identifiants). Sans ligne : variables d'environnement.
 */
async function resoudre(): Promise<ServiceCourrier> {
  const l = await lireReglage<unknown>(getDb(), 'messagerie');
  if (l.etat === 'absent') return creerCourrier();
  if (l.etat === 'a_redefinir') {
    throw new Error(
      'Le mot de passe de la messagerie doit être saisi à nouveau (Administration > Messagerie).',
    );
  }
  let r;
  try {
    r = validerMessagerie(l.valeur);
  } catch {
    throw new Error(
      'Les réglages de messagerie enregistrés sont invalides (Administration > Messagerie).',
    );
  }
  if (r.identifiant && !l.secret) {
    throw new Error('Le mot de passe de la messagerie est manquant (Administration > Messagerie).');
  }
  return fabriqueSmtp(configSmtp(r, l.secret));
}

class CourrierResolu implements ServiceCourrier {
  async envoyer(c: Courrier): Promise<void> {
    const demande = (cache ??= resoudre());
    try {
      await (await demande).envoyer(c);
    } catch (e) {
      // Une résolution en échec ne doit pas rester en cache : la correction par l'administrateur serait ignorée.
      if (cache === demande) cache = undefined;
      throw e;
    }
  }
}

export const courrierResolu: ServiceCourrier = new CourrierResolu();
