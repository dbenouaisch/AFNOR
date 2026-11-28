import { join } from 'node:path';
import { z } from 'zod';
import { CourrierFichier } from './fichier';
import { CourrierSmtp } from './smtp';
import type { ServiceCourrier } from './types';

export type { Courrier, ServiceCourrier } from './types';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  MAIL_SMTP_URL: z.string().min(1).optional(),
  MAIL_EXPEDITEUR: z.string().min(3).optional(),
});

/**
 * SMTP si MAIL_SMTP_URL et MAIL_EXPEDITEUR sont présentes. Sans elles : fichiers locaux en développement,
 * refus en production (un e-mail d'invitation ne doit jamais disparaître en silence).
 */
export function creerCourrier(
  source: Record<string, string | undefined> = process.env,
): ServiceCourrier {
  const r = schema.safeParse(source);
  if (!r.success)
    throw new Error(`Variables de messagerie invalides :\n${z.prettifyError(r.error)}`);
  const e = r.data;
  if (e.MAIL_SMTP_URL && e.MAIL_EXPEDITEUR)
    return new CourrierSmtp(e.MAIL_SMTP_URL, e.MAIL_EXPEDITEUR);
  if (e.MAIL_SMTP_URL || e.MAIL_EXPEDITEUR) {
    throw new Error(
      'Configuration de messagerie incomplète : MAIL_SMTP_URL et MAIL_EXPEDITEUR sont requis.',
    );
  }
  if (e.NODE_ENV === 'production') {
    throw new Error(
      'En production, la messagerie est obligatoire (MAIL_SMTP_URL et MAIL_EXPEDITEUR).',
    );
  }
  return new CourrierFichier(join(process.cwd(), '.courriers-dev'));
}

let instance: ServiceCourrier | undefined;
export function getCourrier(): ServiceCourrier {
  instance ??= creerCourrier();
  return instance;
}

/** Adresse publique de l'application, pour les liens des e-mails (APP_URL, sans barre finale). */
export function urlApplication(source: Record<string, string | undefined> = process.env): string {
  const url =
    source.APP_URL ?? (source.NODE_ENV === 'production' ? undefined : 'http://localhost:3000');
  if (!url) throw new Error('APP_URL est obligatoire en production.');
  return url.replace(/\/+$/, '');
}
