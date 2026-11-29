import type { ServiceCourrier } from '../courrier';

function echapper(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/**
 * E-mail de réinitialisation. Ne contient que le lien et sa durée : jamais de donnée de patient. Le jeton est dans
 * le lien et ne doit pas être journalisé. `demandePar` : le nom de la personne qui a demandé le changement, s'il y en a une.
 */
export async function envoyerCourrierReinitialisation(
  courrier: ServiceCourrier,
  e: { a: string; jeton: string; urlApp: string; expireLe: Date; demandePar?: string },
): Promise<void> {
  const lien = `${e.urlApp}/reinitialisation/${encodeURIComponent(e.jeton)}`;
  const heure = e.expireLe.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
  const intro = e.demandePar
    ? `${e.demandePar} vous demande de choisir un nouveau mot de passe pour le Cockpit Qualité NF 518.`
    : 'Vous avez demandé à changer votre mot de passe du Cockpit Qualité NF 518.';
  const texte = [
    'Bonjour,',
    '',
    intro,
    '',
    `Choisir un nouveau mot de passe : ${lien}`,
    '',
    `Ce lien ne sert qu'une fois et expire le ${heure}. Si vous n'êtes pas à l'origine de cette demande, ignorez ce message : votre mot de passe actuel reste valable.`,
  ].join('\n');
  const html = `<p>Bonjour,</p><p>${echapper(intro)}</p><p><a href="${echapper(lien)}">Choisir un nouveau mot de passe</a></p><p>Ce lien ne sert qu'une fois et expire le ${heure}. Si vous n'êtes pas à l'origine de cette demande, ignorez ce message : votre mot de passe actuel reste valable.</p>`;
  await courrier.envoyer({ a: e.a, objet: 'Votre mot de passe du Cockpit Qualité', texte, html });
}

/** Prévient la personne qu'un mot de passe a été changé : si elle n'y est pour rien, elle doit contacter le siège. */
export async function envoyerCourrierMotDePasseChange(
  courrier: ServiceCourrier,
  e: { a: string },
): Promise<void> {
  const texte = [
    'Bonjour,',
    '',
    'Le mot de passe de votre accès au Cockpit Qualité NF 518 vient d’être modifié. Vos autres appareils ont été déconnectés.',
    '',
    'Si vous n’êtes pas à l’origine de ce changement, contactez immédiatement le siège qualité.',
  ].join('\n');
  const html =
    '<p>Bonjour,</p><p>Le mot de passe de votre accès au Cockpit Qualité NF 518 vient d’être modifié. Vos autres appareils ont été déconnectés.</p><p>Si vous n’êtes pas à l’origine de ce changement, contactez immédiatement le siège qualité.</p>';
  await courrier.envoyer({ a: e.a, objet: 'Votre mot de passe a été modifié', texte, html });
}

/** Prévient une personne qu'elle devra choisir un nouveau mot de passe à sa prochaine connexion. */
export async function envoyerCourrierChangementExige(
  courrier: ServiceCourrier,
  e: { a: string; demandePar: string },
): Promise<void> {
  const texte = [
    'Bonjour,',
    '',
    `${e.demandePar} vous demande de changer votre mot de passe du Cockpit Qualité NF 518. Vos sessions ont été fermées : à votre prochaine connexion, vous choisirez un nouveau mot de passe.`,
  ].join('\n');
  const html = `<p>Bonjour,</p><p>${echapper(e.demandePar)} vous demande de changer votre mot de passe du Cockpit Qualité NF 518. Vos sessions ont été fermées : à votre prochaine connexion, vous choisirez un nouveau mot de passe.</p>`;
  await courrier.envoyer({ a: e.a, objet: 'Changez votre mot de passe', texte, html });
}
