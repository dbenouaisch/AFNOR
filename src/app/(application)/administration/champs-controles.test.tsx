import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

// React 19 réinitialise les champs NON contrôlés d'un formulaire après chaque action (e-mail de test, erreur de
// validation…). Sans DOM dans ces tests (environnement node), on vérifie la cause : chaque champ saisissable
// des formulaires de réglage est contrôlé (`value` + `onChange`, jamais `defaultValue`), donc conservé.
vi.mock('react', async (original) => {
  const vrai = await original<typeof import('react')>();
  return {
    ...vrai,
    useState: <T,>(i: T | (() => T)) => [typeof i === 'function' ? (i as () => T)() : i, () => {}],
    useActionState: <S,>(_a: unknown, init: S) => [init, () => {}, false],
  };
});

const { FormulaireDropbox, FormulaireMessagerie } = await import('./formulaires');

type Props = Record<string, unknown> & { children?: ReactNode };

/** Déplie l'arbre rendu (composants appelés comme fonctions) et rend les champs nommés. */
function champs(n: ReactNode): ReactElement<Props>[] {
  if (Array.isArray(n)) return n.flatMap(champs);
  if (!isValidElement<Props>(n)) return [];
  if (typeof n.type === 'function') return champs((n.type as (p: Props) => ReactNode)(n.props));
  const ici = (n.type === 'input' || n.type === 'select') && n.props.name ? [n] : [];
  return [...ici, ...champs(n.props.children)];
}

const valeurs = {
  hote: 'smtp.exemple.fr',
  port: 587,
  chiffrement: 'STARTTLS' as const,
  identifiant: 'cockpit',
  adresseExpediteur: 'a@b.fr',
  nomExpediteur: 'N',
  adresseReponse: '',
};

function verifierControles(liste: ReactElement<Props>[]) {
  for (const c of liste) {
    if (c.props.type === 'hidden' || c.props.disabled) continue;
    expect(c.props, String(c.props.name)).not.toHaveProperty('defaultValue');
    expect(c.props, String(c.props.name)).toHaveProperty('value');
    expect(typeof c.props.onChange, String(c.props.name)).toBe('function');
  }
}

describe('champs conservés après une action de formulaire', () => {
  it('messagerie : tous les champs sont contrôlés (mot de passe compris)', () => {
    const liste = champs(
      FormulaireMessagerie({ valeurs, motDePasse: { defini: false, reglagesModifiesLe: null } }),
    );
    expect(liste.map((c) => c.props.name)).toEqual([
      'hote',
      'port',
      'chiffrement',
      'identifiant',
      'motDePasse',
      'adresseExpediteur',
      'nomExpediteur',
      'adresseReponse',
    ]);
    verifierControles(liste);
  });

  it('Dropbox : sous-dossier et Actif/Inactif contrôlés', () => {
    const liste = champs(
      FormulaireDropbox({ sousDossier: 'preuves', actif: true, verrouille: false }),
    );
    expect(liste.map((c) => c.props.name)).toEqual(['sousDossier', 'actif']);
    verifierControles(liste);
  });
});
