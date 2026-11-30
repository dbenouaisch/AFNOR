import { titreApplication } from '@/lib/instance';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getDb } from '@/lib/db';
import { apercuInvitationSiege } from '@/lib/equipe/comptes-siege';
import { apercuInvitation } from '@/lib/equipe/invitations';
import styles from '../../connexion/connexion.module.css';
import { FormulaireAcceptation } from './formulaire';

export const metadata: Metadata = {
  title: 'Invitation',
  // Le lien contient un jeton : jamais d'indexation ni de référent transmis.
  robots: { index: false },
  referrer: 'no-referrer',
};
export const dynamic = 'force-dynamic';

export default async function PageInvitation({ params }: { params: Promise<{ jeton: string }> }) {
  const { jeton } = await params;
  const apercu =
    (await apercuInvitation(getDb(), jeton)) ?? (await apercuInvitationSiege(getDb(), jeton));
  return (
    <div className={styles.page}>
      <section className={styles.accroche}>
        <span className={styles.marque}>
          <span aria-hidden="true" className={styles.logo}></span>
          <span>{titreApplication()}</span>
        </span>
        <div className={styles.texte}>
          <h1>Bienvenue dans le Cockpit Qualité</h1>
          <p>
            Vous avez été invité à rejoindre l&apos;équipe qualité d&apos;un ou plusieurs centres.
          </p>
        </div>
      </section>
      <section className={styles.panneau}>
        {apercu ? (
          <FormulaireAcceptation
            jeton={jeton}
            email={apercu.email}
            compteExistant={apercu.compteExistant}
          />
        ) : (
          <div className={styles.form}>
            <h2>Lien invalide ou expiré</h2>
            <p>
              Ce lien d&apos;invitation n&apos;est plus utilisable. Demandez à la personne qui vous
              a invité de vous en envoyer un nouveau.
            </p>
            <Link href="/connexion">Aller à la connexion</Link>
          </div>
        )}
      </section>
    </div>
  );
}
