import Link from 'next/link';
import { redirect } from 'next/navigation';
import { mfaManquante, mfaObligatoire } from '@/lib/auth/mfa-regle';
import { sessionBrute } from '@/lib/auth/session';
import { ActivationMfa, ChangementMotDePasse, DesactivationMfa } from './formulaires';

export const metadata = { title: 'Sécurité · Idéal Audition Qualité' };
export const dynamic = 'force-dynamic';

/** Hors de la coquille : seule page accessible à un rôle qui doit encore activer le double facteur. */
export default async function PageSecurite() {
  const acteur = await sessionBrute();
  if (!acteur) redirect('/connexion');
  return (
    <main
      style={{ maxWidth: 640, margin: '0 auto', padding: '32px 16px', display: 'grid', gap: 16 }}
    >
      <h1>Sécurité du compte</h1>
      {acteur.changerMotDePasseRequis ? (
        <p role="alert">
          On vous demande de choisir un nouveau mot de passe avant d’aller plus loin.
        </p>
      ) : null}
      {mfaManquante(acteur) ? (
        <p role="alert">
          Votre rôle impose la vérification en deux étapes. Activez-la pour accéder à l’application.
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
          {acteur.changerMotDePasseRequis ? null : <Link href="/">Retour à l’application</Link>}
        </>
      ) : (
        <ActivationMfa />
      )}
      <h2>Changer mon mot de passe</h2>
      <ChangementMotDePasse />
    </main>
  );
}
