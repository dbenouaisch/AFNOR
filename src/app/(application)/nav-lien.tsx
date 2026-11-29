'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import styles from './coquille.module.css';

/** Lien du menu : la page courante est marquée (aria-current) pour que l'on sache toujours où l'on est. */
export function NavLien({ href, children }: { href: string; children: ReactNode }) {
  const chemin = usePathname();
  const actif = chemin === href || chemin.startsWith(`${href}/`);
  return (
    <Link
      href={href}
      className={actif ? styles.lienActif : styles.lien}
      aria-current={actif ? 'page' : undefined}
    >
      {children}
    </Link>
  );
}
