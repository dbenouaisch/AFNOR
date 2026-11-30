import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Pas de DOM dans ce dépôt (environnement node, ni jsdom ni testing-library) : on rend le composant en
// appelant les composants comme des fonctions, avec des hooks simulés, et on déclenche les gestionnaires.
const boite = { showModal: vi.fn(), close: vi.fn() };
vi.mock('react', async (original) => {
  const vrai = await original<typeof import('react')>();
  return {
    ...vrai,
    useState: <T,>(i: T | (() => T)) => [typeof i === 'function' ? (i as () => T)() : i, () => {}],
    useActionState: <S,>(_a: unknown, init: S) => [init, () => {}, false],
    useRef: () => ({ current: boite }),
  };
});
vi.mock('./actions', () => ({ enregistrer: vi.fn(), annuler: vi.fn() }));

const { FormulaireVerification } = await import('./formulaire-verification');

type Props = Record<string, unknown> & { children?: ReactNode };

function trouver(n: ReactNode, ok: (e: ReactElement<Props>) => boolean): ReactElement<Props>[] {
  if (Array.isArray(n)) return n.flatMap((x) => trouver(x, ok));
  if (!isValidElement<Props>(n)) return [];
  if (typeof n.type === 'function') {
    return trouver((n.type as (p: Props) => ReactNode)(n.props), ok);
  }
  return [...(ok(n) ? [n] : []), ...trouver(n.props.children, ok)];
}
const texte = (n: ReactNode): string =>
  Array.isArray(n)
    ? n.map(texte).join('')
    : isValidElement<Props>(n)
      ? texte(n.props.children)
      : typeof n === 'string'
        ? n
        : '';

const document = { versionId: 'v1', libelle: 'Procédure (v1)', echeance: null, echu: false };
function rendre(documents: (typeof document)[], peutDeposer?: boolean) {
  return FormulaireVerification({
    centreId: 'c',
    engagementId: 'e',
    documents,
    peutDeposer,
    dureeValiditeMois: 12,
    aujourdhui: '2026-11-30',
    minimum: '2026-10-31',
  }) as ReactElement<Props>;
}
function un(l: ReactElement<Props>[]): ReactElement<Props> {
  const premier = l[0];
  if (!premier) throw new Error('élément introuvable');
  return premier;
}
const bouton = (arbre: ReactNode, libelle: string) =>
  un(trouver(arbre, (e) => e.type === 'button' && texte(e.props.children) === libelle));
/** Clic simulé : `form` est le formulaire englobant (validation native et envoi). */
function clic(valide = true) {
  const form = { reportValidity: vi.fn(() => valide), requestSubmit: vi.fn() };
  const bouton = { form };
  return { preventDefault: vi.fn(), currentTarget: bouton, form, bouton };
}
const cliquer = (el: ReactElement<Props>, e: ReturnType<typeof clic>) =>
  (el.props.onClick as (e: unknown) => void)(e);

describe('formulaire de vérification', () => {
  beforeEach(() => vi.clearAllMocks());

  it('sans document : « Enregistrer » ouvre la boîte de dialogue avec le texte exact', () => {
    const arbre = rendre([]);
    const e = clic();
    cliquer(bouton(arbre, 'Enregistrer'), e);
    expect(e.preventDefault).toHaveBeenCalled();
    expect(e.form.reportValidity).toHaveBeenCalled();
    expect(boite.showModal).toHaveBeenCalledTimes(1);
    const dialogue = un(trouver(arbre, (e) => e.type === 'dialog'));
    expect(texte(dialogue.props.children)).toContain(
      "Aucune preuve n'est jointe. Confirmez-vous avoir vérifié cet engagement ?",
    );
  });

  it('sans document et formulaire invalide : la validation native s’affiche, pas la boîte', () => {
    const e = clic(false);
    cliquer(bouton(rendre([]), 'Enregistrer'), e);
    expect(e.preventDefault).toHaveBeenCalled();
    expect(e.form.reportValidity).toHaveBeenCalled();
    expect(boite.showModal).not.toHaveBeenCalled();
  });

  it('« Confirmer » ferme la boîte et envoie par requestSubmit (validation native, confirmeSansPreuve=1)', () => {
    const e = clic();
    cliquer(bouton(rendre([]), 'Confirmer'), e);
    expect(e.preventDefault).toHaveBeenCalled();
    expect(boite.close).toHaveBeenCalledTimes(1);
    expect(e.form.requestSubmit).toHaveBeenCalledWith(e.bouton);
  });

  it('lien « Déposer une preuve » : seulement avec le droit de dépôt', () => {
    const lien = (arbre: ReactNode) =>
      trouver(
        arbre,
        (e) => texte(e.props.children) === 'Déposer une preuve' && e.props.href !== undefined,
      );
    expect(lien(rendre([document]))).toHaveLength(0);
    expect(lien(rendre([document], true))).toHaveLength(1);
  });

  it('« Annuler » ferme la boîte sans rien envoyer ; « Confirmer » envoie confirmeSansPreuve=1', () => {
    const arbre = rendre([]);
    const annuler = bouton(arbre, 'Annuler');
    expect(annuler.props.type).toBe('button');
    (annuler.props.onClick as () => void)();
    expect(boite.close).toHaveBeenCalledTimes(1);
    const confirmer = bouton(arbre, 'Confirmer');
    expect(confirmer.props).toMatchObject({
      type: 'submit',
      name: 'confirmeSansPreuve',
      value: '1',
    });
  });

  it('avec un document : pas de boîte de dialogue, l’envoi n’est pas empêché', () => {
    const arbre = rendre([document]);
    const e = clic();
    cliquer(bouton(arbre, 'Enregistrer'), e);
    expect(e.preventDefault).not.toHaveBeenCalled();
    expect(boite.showModal).not.toHaveBeenCalled();
  });

  it('date bornée (aujourd’hui, J-30) et échéance prévue affichée', () => {
    const arbre = rendre([document]);
    const date = un(trouver(arbre, (e) => e.type === 'input' && e.props.name === 'verifieLe'));
    expect(date.props).toMatchObject({ max: '2026-11-30', min: '2026-10-31', value: '2026-11-30' });
    expect(texte(arbre)).toContain('Échéance prévue : 30/11/2027');
  });
});
