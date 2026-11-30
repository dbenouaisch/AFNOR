'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef, type ReactNode } from 'react';
import styles from './coquille.module.css';

export type ItemMenu = { href: string; libelle: string };
export type GroupeMenu = { id: string; libelle: string; items: ItemMenu[] };

const dans = (chemin: string, href: string) => chemin === href || chemin.startsWith(`${href}/`);

/**
 * Menu à deux niveaux : quelques groupes en haut, et sous le groupe courant la barre de ses pages.
 * Un groupe d'une seule page est un simple onglet. Les groupes sont calculés côté serveur selon les droits.
 */
export function Navigation({ groupes }: { groupes: GroupeMenu[] }) {
  const chemin = usePathname();
  const courant = groupes.find((g) => g.items.some((i) => dans(chemin, i.href)));
  return (
    <>
      <nav aria-label="Navigation" className={styles.navigation}>
        {groupes.map((g) => {
          const actif = g === courant;
          return (
            <Link
              key={g.id}
              href={g.items[0]!.href}
              className={actif ? styles.lienActif : styles.lien}
              aria-current={actif && g.items.length === 1 ? 'page' : undefined}
            >
              {g.libelle}
            </Link>
          );
        })}
      </nav>
      {courant && courant.items.length > 1 ? (
        <nav aria-label={courant.libelle} className={styles.sousNavigation}>
          {courant.items.map((i) => {
            const actif = dans(chemin, i.href);
            return (
              <Link
                key={i.href}
                href={i.href}
                className={actif ? styles.sousLienActif : styles.sousLien}
                aria-current={actif ? 'page' : undefined}
              >
                {i.libelle}
              </Link>
            );
          })}
        </nav>
      ) : null}
    </>
  );
}

/**
 * Menu du compte (bulle ouverte par le profil). Se referme dès qu'un choix est fait, au changement de page,
 * sur un clic à l'extérieur et sur Échap.
 */
export function MenuCompte({ className, children }: { className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const chemin = usePathname();
  const fermer = () => ref.current?.removeAttribute('open');
  useEffect(fermer, [chemin]);
  useEffect(() => {
    const dehors = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) fermer();
    };
    const echap = (e: KeyboardEvent) => {
      if (e.key === 'Escape') fermer();
    };
    document.addEventListener('pointerdown', dehors);
    document.addEventListener('keydown', echap);
    return () => {
      document.removeEventListener('pointerdown', dehors);
      document.removeEventListener('keydown', echap);
    };
  }, []);
  return (
    <details
      ref={ref}
      className={className}
      onClick={(e) => {
        // Un lien ou un bouton choisi dans la bulle la referme (le résumé, lui, l'ouvre et la ferme).
        if ((e.target as HTMLElement).closest('a, button')) fermer();
      }}
    >
      {children}
    </details>
  );
}

/** Lien « Retour à l'administration », affiché quand on vient de la page Administration (?depuis=administration). */
export function RetourAdministration() {
  const params = useSearchParams();
  if (params.get('depuis') !== 'administration') return null;
  return (
    <Link href="/gestion" className={styles.retourAdministration}>
      ← Retour à l’administration
    </Link>
  );
}
