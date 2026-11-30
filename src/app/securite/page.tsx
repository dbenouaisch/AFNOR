import { titreApplication } from '@/lib/instance';
import { BoutonEnvoi } from '@/ui/bouton-envoi';
import { deconnecter } from '../connexion/actions';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { mfaManquante, mfaObligatoire } from '@/lib/auth/mfa-regle';
import { sessionBrute } from '@/lib/auth/session';
import styles from '../connexion/connexion.module.css';
import { ActivationMfa, ChangementMotDePasse, DesactivationMfa } from './formulaires';

export const metadata = { title: 'Sécurité' };
export const dynamic = 'force-dynamic';

/** Hors de la coquille : seule page accessible à un rôle qui doit encore activer le double facteur. */
export default async function PageSecurite({
  searchParams,
}: {
  searchParams: Promise<{ depuis?: string | string[] }>;
}) {
  const acteur = await sessionBrute();
  if (!acteur) redirect('/connexion');
  const depuisAdministration = (await searchParams).depuis === 'administration';
  return (
    <main className={styles.page}>
      <section className={styles.accroche}>
        <span className={styles.marque}>
          <span aria-hidden="true" className={styles.logo}></span>
          <span>{titreApplication()}</span>
        </span>
        <div className={styles.texte}>
          <h1>Sécurité du compte</h1>
          <p>
            Protégez votre accès avec la vérification en deux étapes et un mot de passe que vous
            seul connaissez.
          </p>
        </div>
      </section>
      <section className={styles.panneau}>
        <div className={styles.form}>
          {acteur.changerMotDePasseRequis ? (
            <p role="alert">
              On vous demande de choisir un nouveau mot de passe avant d’aller plus loin.
            </p>
          ) : null}
          {mfaManquante(acteur) ? (
            <p role="alert">
              Votre rôle impose la vérification en deux étapes. Activez-la pour accéder à
              l’application.
            </p>
          ) : null}
          {acteur.mfaActif ? (
            <>
              <p>
                La vérification en deux étapes est <strong>active</strong>.
              </p>
              {mfaObligatoire(acteur.roleGlobal) ? (
                <p>
                  Elle est obligatoire pour votre rôle. Pour la réinitialiser, contactez
                  l’administrateur technique.
                </p>
              ) : (
                <DesactivationMfa />
              )}
              {acteur.changerMotDePasseRequis ? null : depuisAdministration ? (
                <Link href="/gestion">← Retour à l’administration</Link>
              ) : (
                <Link href="/">Retour à l’application</Link>
              )}
            </>
          ) : (
            <ActivationMfa />
          )}
          <h2>Changer mon mot de passe</h2>
          <ChangementMotDePasse />
          {/* Hors de la coquille, le menu du compte n'est pas affiché : sans ce bouton, un rôle bloqué par le double facteur ne peut pas changer de compte. */}
          <form action={deconnecter}>
            <BoutonEnvoi>Se déconnecter</BoutonEnvoi>
          </form>
        </div>
      </section>
    </main>
  );
}
