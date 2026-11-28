export interface Courrier {
  a: string;
  objet: string;
  texte: string;
  html: string;
}

/** Envoi d'e-mails. Les adaptateurs : console/fichier (développement), mémoire (tests), SMTP (production). */
export interface ServiceCourrier {
  envoyer(courrier: Courrier): Promise<void>;
}
