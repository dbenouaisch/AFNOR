import type { ServiceCourrier } from '../courrier';

function echapper(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export const LIBELLE_ROLE_CENTRE = {
  GERANT: 'gérant',
  RESPONSABLE: 'responsable de centre',
  COLLABORATEUR: 'collaborateur',
} as const;

/**
 * E-mail d'invitation. Ne contient que l'adresse, le rôle, les noms de centres et le lien : jamais de
 * donnée de patient. Le jeton est dans le lien et ne doit pas être journalisé.
 */
export async function envoyerCourrierInvitation(
  courrier: ServiceCourrier,
  e: {
    a: string;
    jeton: string;
    urlApp: string;
    role: keyof typeof LIBELLE_ROLE_CENTRE;
    centres: string[];
    inviteParNom: string;
    nomClient: string;
    expireLe: Date;
  },
): Promise<void> {
  const lien = `${e.urlApp}/invitation/${encodeURIComponent(e.jeton)}`;
  const role = LIBELLE_ROLE_CENTRE[e.role];
  const date = e.expireLe.toLocaleDateString('fr-FR');
  const liste = e.centres.join(', ');
  const texte = [
    'Bonjour,',
    '',
    `${e.inviteParNom} vous invite à rejoindre le Cockpit Qualité NF 518 de ${e.nomClient} en tant que ${role}, pour : ${liste}.`,
    '',
    `Pour créer votre accès : ${lien}`,
    '',
    `Ce lien est personnel et valable jusqu'au ${date}. Si vous n'attendiez pas ce message, ignorez-le.`,
  ].join('\n');
  const html = `<p>Bonjour,</p><p>${echapper(e.inviteParNom)} vous invite à rejoindre le Cockpit Qualité NF 518 de ${echapper(e.nomClient)} en tant que ${role}, pour : ${echapper(liste)}.</p><p><a href="${echapper(lien)}">Créer mon accès</a></p><p>Ce lien est personnel et valable jusqu'au ${date}. Si vous n'attendiez pas ce message, ignorez-le.</p>`;
  await courrier.envoyer({ a: e.a, objet: 'Invitation au Cockpit Qualité NF 518', texte, html });
}

export const LIBELLE_ROLE_SIEGE = {
  SIEGE_QUALITE: 'membre de la qualité du siège',
  REFERENT_QUALITE: 'référent qualité',
  CONTROLEUR: 'contrôleur',
  DIRECTEUR_REGIONAL: 'directeur régional',
  ADMIN: 'administrateur',
} as const;

/** E-mail d'invitation d'un compte du siège : adresse, rôle et lien seulement. Le jeton est dans le lien. */
export async function envoyerCourrierInvitationSiege(
  courrier: ServiceCourrier,
  e: {
    a: string;
    jeton: string;
    urlApp: string;
    role: keyof typeof LIBELLE_ROLE_SIEGE;
    inviteParNom: string;
    nomClient: string;
    expireLe: Date;
  },
): Promise<void> {
  const lien = `${e.urlApp}/invitation/${encodeURIComponent(e.jeton)}`;
  const role = LIBELLE_ROLE_SIEGE[e.role];
  const date = e.expireLe.toLocaleDateString('fr-FR');
  const texte = [
    'Bonjour,',
    '',
    `${e.inviteParNom} vous invite à rejoindre le Cockpit Qualité NF 518 de ${e.nomClient} en tant que ${role}.`,
    '',
    `Pour créer votre accès : ${lien}`,
    '',
    `Ce lien est personnel et valable jusqu'au ${date}. Si vous n'attendiez pas ce message, ignorez-le.`,
  ].join('\n');
  const html = `<p>Bonjour,</p><p>${echapper(e.inviteParNom)} vous invite à rejoindre le Cockpit Qualité NF 518 de ${echapper(e.nomClient)} en tant que ${role}.</p><p><a href="${echapper(lien)}">Créer mon accès</a></p><p>Ce lien est personnel et valable jusqu'au ${date}. Si vous n'attendiez pas ce message, ignorez-le.</p>`;
  await courrier.envoyer({ a: e.a, objet: 'Invitation au Cockpit Qualité NF 518', texte, html });
}
