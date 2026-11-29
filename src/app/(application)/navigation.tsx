'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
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
