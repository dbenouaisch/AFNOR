import nodemailer, { type Transporter } from 'nodemailer';
import type { Courrier, ServiceCourrier } from './types';

/** Envoi réel par SMTP (adresse de connexion du type smtps://utilisateur:motdepasse@serveur:465). */
export class CourrierSmtp implements ServiceCourrier {
  private readonly transport: Transporter;

  constructor(
    urlSmtp: string,
    private readonly expediteur: string,
  ) {
    this.transport = nodemailer.createTransport(urlSmtp);
  }

  async envoyer(c: Courrier): Promise<void> {
    await this.transport.sendMail({
      from: this.expediteur,
      to: c.a,
      subject: c.objet,
      text: c.texte,
      html: c.html,
    });
  }
}
