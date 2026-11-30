import { z } from 'zod';
import type { PrismaClient } from '@/generated/prisma/client';
import { expurger } from '../courrier/expurger';
import { invaliderCourrier, fabriqueSmtp, type ConfigSmtp } from '../courrier/resolution';
import type { ServiceCourrier } from '../courrier/types';
import { peut, type Acteur } from '../droits';
import { journaliser } from '../journal';
import { ecrireReglage, effacerReglage, lireReglage } from './depot';

// Réglages de messagerie de l'installation (écran d'administration) : stockés en base, mot de passe chiffré.
// Tant qu'aucune ligne n'existe, l'envoi retombe sur MAIL_SMTP_URL / MAIL_EXPEDITEUR (instance.env).

export type Chiffrement = 'TLS' | 'STARTTLS' | 'AUCUN';

export type ReglagesMessagerie = {
  hote: string;
  port: number;
  chiffrement: Chiffrement;
  identifiant: string;
  adresseExpediteur: string;
  nomExpediteur: string;
  adresseReponse: string | null;
};

const sansRetourLigne = (s: string) => !/[\r\n]/.test(s);
const MSG_LIGNE = 'Ne peut pas contenir de retour à la ligne.';

const adresse = (libelle: string) =>
  z
    .string({ error: `${libelle} : valeur obligatoire.` })
    .trim()
    .min(1, `${libelle} : valeur obligatoire.`)
    .max(254)
    .refine(sansRetourLigne, `${libelle} : ${MSG_LIGNE}`)
    .pipe(z.email(`${libelle} : adresse e-mail invalide.`));

const MSG_HOTE_INTERNE =
  'Serveur : un serveur interne (nom sans domaine, adresse locale ou privée) ne peut pas être réglé ici ; renseignez-le dans instance.env (MAIL_SMTP_URL).';

/**
 * Réglage par l'interface : seulement un serveur joignable par son nom de domaine ou une adresse IPv4 publique.
 * Refuse les noms sans domaine (services du réseau Docker : db, clamav, localhost…, avec ou sans point final),
 * les domaines réservés au réseau local (.localhost, .local, .internal), les formes numériques abrégées ou
 * hexadécimales qu'acceptent les résolveurs (127.1, 0x7f.1, 10.1…) et les adresses IPv4 de bouclage, privées ou
 * lien-local, pour qu'un compte administrateur ne puisse pas sonder le réseau interne.
 */
function hotePublic(saisi: string): boolean {
  const hote = saisi.toLowerCase().replace(/\.$/, '');
  const labels = hote.split('.');
  if (labels.length < 2 || labels.some((l) => l === '')) return false;
  if (/\.(localhost|local|internal)$/.test(hote)) return false;
  if (!labels.every((l) => /^(0x[0-9a-f]+|\d+)$/.test(l))) return true;
  // Entièrement numérique : seule une adresse décimale canonique à quatre octets est examinée.
  const canonique =
    labels.length === 4 && labels.every((l) => /^(0|[1-9]\d{0,2})$/.test(l) && Number(l) <= 255);
  if (!canonique) return false;
  const [a, b] = [Number(labels[0]), Number(labels[1])];
  if (a === 127 || a === 10 || a === 0) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 168) return false;
  if (a === 169 && b === 254) return false;
  return true;
}

const Schema = z
  .object({
    hote: z
      .string({ error: 'Serveur : valeur obligatoire.' })
      .trim()
      .min(1, 'Serveur : valeur obligatoire.')
      .max(253)
      .regex(/^[A-Za-z0-9.\-_]+$/, 'Serveur : nom d’hôte invalide.')
      .refine(hotePublic, MSG_HOTE_INTERNE),
    port: z
      .number({ error: 'Port : nombre entier obligatoire.' })
      .int('Port : nombre entier obligatoire.')
      .min(1, 'Port : doit être compris entre 1 et 65535.')
      .max(65535, 'Port : doit être compris entre 1 et 65535.'),
    chiffrement: z.enum(['TLS', 'STARTTLS', 'AUCUN'], { error: 'Chiffrement : valeur invalide.' }),
    identifiant: z.string().trim().max(254).refine(sansRetourLigne, `Identifiant : ${MSG_LIGNE}`),
    adresseExpediteur: adresse('Adresse d’expédition'),
    nomExpediteur: z
      .string({ error: 'Nom d’expéditeur : valeur obligatoire.' })
      .trim()
      .min(1, 'Nom d’expéditeur : valeur obligatoire.')
      .max(120)
      .refine(sansRetourLigne, `Nom d’expéditeur : ${MSG_LIGNE}`),
    adresseReponse: z
      .union([z.literal(''), z.null(), z.undefined(), adresse('Adresse de réponse')])
      .transform((v) => (v ? v : null)),
  })
  .refine((r) => r.chiffrement !== 'AUCUN' || !r.identifiant, {
    message:
      'Chiffrement : « Aucun » est refusé avec un identifiant (le mot de passe circulerait en clair). Choisissez TLS ou STARTTLS, ou laissez l’identifiant vide.',
  });

/** Valide les données saisies ; lève une erreur lisible en français (une ligne par problème). */
export function validerMessagerie(donnees: unknown): ReglagesMessagerie {
  const r = Schema.safeParse(donnees);
  if (!r.success) {
    const lignes = [...new Set(r.error.issues.map((i) => i.message))];
    throw new Error(lignes.join('\n'));
  }
  return r.data;
}

/** En-têtes From et Reply-To prêts pour nodemailer. Le nom est mis entre guillemets (échappés). */
export function entetes(r: ReglagesMessagerie): { from: string; replyTo: string | null } {
  const nom = r.nomExpediteur.replace(/[\\"]/g, '\\$&');
  return { from: `"${nom}" <${r.adresseExpediteur}>`, replyTo: r.adresseReponse || null };
}

/** Lit MAIL_SMTP_URL et MAIL_EXPEDITEUR pour l'affichage initial. Le mot de passe de l'URL n'est jamais renvoyé. */
export function depuisUrlSmtp(url: string, expediteur: string): ReglagesMessagerie {
  const u = new URL(url);
  const tls = u.protocol === 'smtps:';
  const port = u.port ? Number(u.port) : tls ? 465 : 587;
  const m = /^\s*"?(.*?)"?\s*<([^>]+)>\s*$/.exec(expediteur);
  return {
    hote: u.hostname,
    port,
    chiffrement: tls ? 'TLS' : 'STARTTLS',
    identifiant: decodeURIComponent(u.username),
    adresseExpediteur: (m ? m[2]! : expediteur).trim(),
    nomExpediteur: (m ? m[1]! : '').trim(),
    adresseReponse: null,
  };
}

/** Options nodemailer correspondant aux réglages (authentification seulement si un identifiant est saisi). */
export function configSmtp(r: ReglagesMessagerie, motDePasse: string | null): ConfigSmtp {
  const h = entetes(r);
  return {
    transport: {
      host: r.hote,
      port: r.port,
      secure: r.chiffrement === 'TLS',
      requireTLS: r.chiffrement === 'STARTTLS',
      ignoreTLS: r.chiffrement === 'AUCUN',
      // Un serveur muet ne doit pas bloquer une action (test, invitation) pendant les minutes par défaut.
      connectionTimeout: 15000,
      greetingTimeout: 15000,
      socketTimeout: 20000,
      ...(r.identifiant ? { auth: { user: r.identifiant, pass: motDePasse ?? '' } } : {}),
    },
    from: h.from,
    replyTo: h.replyTo,
  };
}

export type EtatMessagerie = {
  source: 'base' | 'serveur' | 'aucune';
  reglages: ReglagesMessagerie | null;
  motDePasseDefini: boolean;
  aRedefinir: boolean;
  modifieLe: Date | null;
};

export async function lireEtatMessagerie(db: PrismaClient): Promise<EtatMessagerie> {
  const l = await lireReglage<unknown>(db, 'messagerie');
  if (l.etat !== 'absent') {
    let reglages: ReglagesMessagerie | null = null;
    try {
      reglages = validerMessagerie(l.valeur);
    } catch {
      // Ligne illisible : l'administrateur doit tout ressaisir.
    }
    return {
      source: 'base',
      reglages,
      motDePasseDefini: l.etat === 'present' && !!l.secret,
      aRedefinir: l.etat === 'a_redefinir' || reglages === null,
      modifieLe: l.modifieLe,
    };
  }
  const url = process.env.MAIL_SMTP_URL;
  const exp = process.env.MAIL_EXPEDITEUR;
  if (url && exp) {
    try {
      return {
        source: 'serveur',
        reglages: depuisUrlSmtp(url, exp),
        motDePasseDefini: !!new URL(url).password,
        aRedefinir: false,
        modifieLe: null,
      };
    } catch {
      // URL illisible : traitée comme absente pour l'affichage.
    }
  }
  return {
    source: 'aucune',
    reglages: null,
    motDePasseDefini: false,
    aRedefinir: false,
    modifieLe: null,
  };
}

function exigerDroit(acteur: Acteur): void {
  if (!peut(acteur, 'ADMINISTRATION_ECRIRE')) {
    throw new Error('Vous n’avez pas le droit de modifier les réglages de messagerie.');
  }
}

const CHAMPS: (keyof ReglagesMessagerie)[] = [
  'hote',
  'port',
  'chiffrement',
  'identifiant',
  'adresseExpediteur',
  'nomExpediteur',
  'adresseReponse',
];

const memeConnexion = (a: ReglagesMessagerie, b: ReglagesMessagerie) =>
  a.hote === b.hote &&
  a.port === b.port &&
  a.chiffrement === b.chiffrement &&
  a.identifiant === b.identifiant;

function ancienReglage(valeur: unknown): ReglagesMessagerie | null {
  try {
    return validerMessagerie(valeur);
  } catch {
    return null;
  }
}

export async function enregistrerMessagerie(
  db: PrismaClient,
  acteur: Acteur,
  donnees: unknown,
  motDePasse: string | undefined,
): Promise<void> {
  exigerDroit(acteur);
  const r = validerMessagerie(donnees);
  const l = await lireReglage<unknown>(db, 'messagerie');
  const ancien = l.etat === 'absent' ? null : ancienReglage(l.valeur);
  const champs: string[] = CHAMPS.filter((c) => !ancien || ancien[c] !== r[c]);
  const nouveau = motDePasse !== undefined && motDePasse !== '';
  if (nouveau) champs.push('motDePasse');
  // Un mot de passe enregistré ne suit jamais un autre serveur ou un autre identifiant : il est effacé.
  // Un secret indéchiffrable (a_redefinir) n'est jamais conservé : il est effacé faute d'en saisir un nouveau.
  const secret = nouveau
    ? motDePasse
    : l.etat === 'a_redefinir' || !ancien || !memeConnexion(ancien, r)
      ? null
      : undefined;
  // Un identifiant sans mot de passe stocké rendrait l'envoi impossible (cas typique : premier enregistrement
  // de réglages repris de MAIL_SMTP_URL, dont le mot de passe n'est jamais recopié).
  const secretStocke = secret === undefined ? l.etat === 'present' && !!l.secret : secret !== null;
  if (r.identifiant && !secretStocke) {
    throw new Error(
      'Mot de passe obligatoire : un identifiant est renseigné. Saisissez le mot de passe (celui qui est enregistré ne vaut que pour le même serveur, port, chiffrement et identifiant).',
    );
  }
  if (secret === null && l.etat !== 'absent') champs.push('motDePasse');
  await ecrireReglage(db, 'messagerie', r, secret, acteur.id);
  await journaliser(db, {
    utilisateurId: acteur.id,
    action: 'MESSAGERIE_MODIFIEE',
    entite: 'Reglage',
    entiteId: 'messagerie',
    apres: { champs: [...new Set(champs)] },
  });
  invaliderCourrier();
}

export async function revenirMessagerieServeur(db: PrismaClient, acteur: Acteur): Promise<void> {
  exigerDroit(acteur);
  await effacerReglage(db, 'messagerie');
  await journaliser(db, {
    utilisateurId: acteur.id,
    action: 'MESSAGERIE_REVENUE_SERVEUR',
    entite: 'Reglage',
    entiteId: 'messagerie',
  });
  invaliderCourrier();
}

/** Envoie un message d'essai à l'adresse de l'acteur avec les réglages saisis (sans les enregistrer). */
export async function envoyerTest(
  db: PrismaClient,
  acteur: Acteur,
  donnees: unknown,
  motDePasse: string | undefined,
  creer: (c: ConfigSmtp) => ServiceCourrier = fabriqueSmtp,
): Promise<{ ok: true } | { ok: false; erreur: string }> {
  exigerDroit(acteur);
  let r: ReglagesMessagerie;
  try {
    r = validerMessagerie(donnees);
  } catch (e) {
    return { ok: false, erreur: e instanceof Error ? e.message : 'Réglages invalides.' };
  }
  let pass: string | null = motDePasse ? motDePasse : null;
  if (pass === null) {
    // Le mot de passe enregistré n'est réutilisé que pour le même serveur, port et identifiant.
    const l = await lireReglage<unknown>(db, 'messagerie');
    if (l.etat === 'present' && l.secret) {
      const ancien = ancienReglage(l.valeur);
      if (ancien && memeConnexion(ancien, r)) pass = l.secret;
    }
  }
  if (r.identifiant && pass === null) {
    return {
      ok: false,
      erreur:
        'Saisissez le mot de passe : celui qui est enregistré ne vaut que pour le même serveur, port et identifiant.',
    };
  }
  const u = await db.utilisateur.findUnique({ where: { id: acteur.id }, select: { email: true } });
  if (!u) return { ok: false, erreur: 'Votre adresse e-mail est introuvable.' };
  try {
    await creer(configSmtp(r, pass)).envoyer({
      a: u.email,
      objet: 'Test de la messagerie du Cockpit',
      texte: 'Ce message confirme que la messagerie du Cockpit est correctement réglée.',
      html: '<p>Ce message confirme que la messagerie du Cockpit est correctement réglée.</p>',
    });
    return { ok: true };
  } catch (e) {
    let msg = e instanceof Error ? e.message : 'Échec de l’envoi.';
    msg = expurger(msg, pass);
    return { ok: false, erreur: `Échec de l’envoi : ${msg}` };
  }
}
