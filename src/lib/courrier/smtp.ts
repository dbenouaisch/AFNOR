import nodemailer, { type Transporter } from 'nodemailer';
import type SMTPTransport from 'nodemailer/lib/smtp-transport';
import type { Courrier, ServiceCourrier } from './types';

export interface OptionsCourrierSmtp {
  /** Options nodemailer, ou adresse de connexion du type smtps://utilisateur:motdepasse@serveur:465. */
  transport: SMTPTransport.Options | string;
  from: string;
  replyTo: string | null;
}

/** Envoi réel par SMTP. */
export class CourrierSmtp implements ServiceCourrier {
  private readonly transport: Transporter;
  private readonly from: string;
  private readonly replyTo: string | null;

  constructor(o: OptionsCourrierSmtp) {
    this.transport = nodemailer.createTransport(o.transport);
    this.from = o.from;
    this.replyTo = o.replyTo;
  }

  close(): void {
    this.transport.close();
  }

  async envoyer(c: Courrier): Promise<void> {
    await this.transport.sendMail({
      from: this.from,
      ...(this.replyTo ? { replyTo: this.replyTo } : {}),
      to: c.a,
      subject: c.objet,
      text: c.texte,
      html: c.html,
    });
  }
}
