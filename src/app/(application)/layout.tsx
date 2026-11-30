import Link from 'next/link';
import { exigerSession } from '@/lib/acces/garde';
import { getDb } from '@/lib/db';
import { getIdentite } from '@/lib/instance';
import { compterNonLues } from '@/lib/notifications/service';
import { peut } from '@/lib/droits';
import { aUneAdministration } from '@/lib/administration/acces';
import { destinationApresConnexion, libelleRole } from '@/lib/auth/redirection';
import type { Acteur } from '@/lib/droits';
import { deconnecter } from '../connexion/actions';
import { Suspense } from 'react';
import {
  MenuCompte,
  Navigation,
  RetourAdministration,
  type GroupeMenu,
  type ItemMenu,
} from './navigation';
import styles from './coquille.module.css';
import { BoutonEnvoi } from '@/ui/bouton-envoi';

/**
 * Les pages sont regroupées par besoin : piloter (accueil, centres), agir (actions, audits, alertes),
 * administrer le réseau (imports, gérants, référentiel) et gérer son équipe. Un rôle ne voit que les groupes
 * dont il a au moins une page ; sécurité et notifications sont dans le menu du compte.
 */
function groupesMenu(acteur: Acteur, accueil: string): GroupeMenu[] {
  const si = (ok: boolean, item: ItemMenu): ItemMenu[] => (ok ? [item] : []);
  const groupes: GroupeMenu[] = [
    { id: 'accueil', libelle: 'Accueil', items: [{ href: accueil, libelle: 'Accueil' }] },
    {
      id: 'controles',
      libelle: 'Contrôles',
      items: si(peut(acteur, 'REGISTRE_LIRE'), { href: '/controles', libelle: 'Contrôles' }),
    },
    {
      id: 'centres',
      libelle: 'Centres',
      items: si(peut(acteur, 'FICHE_CENTRE'), { href: '/centres', libelle: 'Centres' }),
    },
    {
      id: 'qualite',
      libelle: 'Qualité',
      items: [
        ...si(peut(acteur, 'ACTION_LIRE'), { href: '/actions', libelle: 'Actions' }),
        ...si(peut(acteur, 'AUDIT_LIRE'), { href: '/audits', libelle: 'Audits' }),
        ...si(peut(acteur, 'CONTROLE_CONTINU_LIRE'), { href: '/alertes', libelle: 'Alertes' }),
      ],
    },
    {
      id: 'reseau',
      libelle: 'Réseau',
      items: [
        ...si(peut(acteur, 'FRANCHISE_LIRE'), { href: '/franchises', libelle: 'Franchisés' }),
        ...si(peut(acteur, 'IMPORTS_LIRE'), { href: '/imports', libelle: 'Imports' }),
        ...si(peut(acteur, 'GERANT_INVITER'), { href: '/gerants', libelle: 'Gérants' }),
        ...si(peut(acteur, 'ADMINISTRATION_ECRIRE'), {
          href: '/administration',
          libelle: 'Administration',
        }),
        ...si(peut(acteur, 'VALIDITE_REGLER'), {
          href: '/administration/validite',
          libelle: 'Durées de validité',
        }),
      ],
    },
    {
      id: 'equipe',
      libelle: 'Équipe',
      items: si(peut(acteur, 'EQUIPE_LIRE'), { href: '/equipe', libelle: 'Équipe' }),
    },
  ];
  // Un groupe d'une seule page porte le nom de cette page (« Imports », « Actions »).
  return groupes
    .filter((g) => g.items.length > 0)
    .map((g) =>
      g.items.length === 1 && g.id !== 'accueil' ? { ...g, libelle: g.items[0]!.libelle } : g,
    );
}

/** Coquille commune aux pages connectées. Aucune page de ce groupe n'est visible sans session valide. */
export default async function CoquilleApplication({ children }: { children: React.ReactNode }) {
  const acteur = await exigerSession();
  const nonLues = await compterNonLues(getDb(), acteur.id);
  const accueil = destinationApresConnexion(acteur);
  const initiales = `${acteur.prenom[0] ?? ''}${acteur.nom[0] ?? ''}`.toUpperCase();
  return (
    <div className={styles.coquille}>
      <header className={styles.entete}>
        <Link href={accueil} className={styles.marque}>
          <span aria-hidden="true" className={styles.logo}></span>
          <span className={styles.marqueTexte}>
            {getIdentite().clientNom}
            <small>Cockpit Qualité NF 518</small>
          </span>
        </Link>
        <Navigation groupes={groupesMenu(acteur, accueil)} />
        <div className={styles.utilisateur}>
          <Link
            href="/notifications"
            className={styles.cloche}
            aria-label={nonLues > 0 ? `Notifications, ${nonLues} non lues` : 'Notifications'}
          >
            <svg
              viewBox="0 0 24 24"
              width="20"
              height="20"
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9z" />
              <path d="M10 20a2 2 0 0 0 4 0" />
            </svg>
            {nonLues > 0 ? (
              <span className={styles.badge}>{nonLues > 99 ? '99+' : nonLues}</span>
            ) : null}
          </Link>
          <MenuCompte className={styles.compte}>
            <summary className={styles.compteBouton}>
              <span aria-hidden="true" className={styles.avatar}>
                {initiales}
              </span>
              <span className={styles.compteNom}>
                <span className={styles.nomUtilisateur}>
                  {acteur.prenom} {acteur.nom}
                </span>
                <small>{libelleRole(acteur)}</small>
              </span>
            </summary>
            <div className={styles.compteMenu}>
              {aUneAdministration(acteur) ? <Link href="/gestion">Administration</Link> : null}
              <Link href="/securite">Sécurité du compte</Link>
              <form action={deconnecter}>
                <BoutonEnvoi className={styles.deconnexion}>Se déconnecter</BoutonEnvoi>
              </form>
            </div>
          </MenuCompte>
        </div>
      </header>
      <main className={styles.contenu}>
        <Suspense fallback={null}>
          <RetourAdministration />
        </Suspense>
        {children}
      </main>
    </div>
  );
}
