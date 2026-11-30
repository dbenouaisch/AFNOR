'use client';

import type { ReactNode } from 'react';
import { useFormStatus } from 'react-dom';

/**
 * Bouton d'envoi d'un formulaire à action serveur : désactivé et libellé « en cours » pendant l'envoi,
 * pour un retour visuel immédiat. Utilisable depuis un composant serveur.
 */
export function BoutonEnvoi({
  children,
  enCours = 'En cours…',
  className,
  name,
  value,
  ariaLabel,
}: {
  children: ReactNode;
  enCours?: ReactNode;
  className?: string;
  name?: string;
  value?: string;
  ariaLabel?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className={className}
      name={name}
      value={value}
      aria-label={ariaLabel}
      disabled={pending}
      aria-busy={pending}
    >
      {pending ? enCours : children}
    </button>
  );
}
