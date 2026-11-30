import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Après un enregistrement réussi (et seulement lui), le champ mot de passe est vidé et refermé : le composant qui
// porte cet état est remonté (nouvelle `key`). Un e-mail de test, lui, conserve la saisie.
let etatAction: unknown = {};
vi.mock('react', async (original) => {
  const vrai = await original<typeof import('react')>();
  return {
    ...vrai,
    useState: <T,>(i: T | (() => T)) => [typeof i === 'function' ? (i as () => T)() : i, () => {}],
    useActionState: () => [etatAction, () => {}, false],
  };
});

const reglerMessagerie = vi.fn();
const testerMessagerie = vi.fn();
vi.mock('./actions', () => ({
  reglerMessagerie: (...a: unknown[]) => reglerMessagerie(...a),
  testerMessagerie: (...a: unknown[]) => testerMessagerie(...a),
}));

const { ChampMotDePasse, FormulaireMessagerie, actionMessagerie, motDePasseObligatoire } =
  await import('./formulaires');

type Props = Record<string, unknown> & { children?: ReactNode };

/** Éléments de l'arbre rendu (sans appeler les sous-composants). */
function elements(n: ReactNode): ReactElement<Props>[] {
  if (Array.isArray(n)) return n.flatMap(elements);
  if (!isValidElement<Props>(n)) return [];
  return [n, ...elements(n.props.children)];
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

function formulaire() {
  return new FormData();
}

describe('actionMessagerie', () => {
  beforeEach(() => {
    reglerMessagerie.mockReset();
    testerMessagerie.mockReset();
  });

  it('compte les enregistrements réussis, pas les tests ni les erreurs', async () => {
    const enregistrer = formulaire();
    enregistrer.set('intention', 'enregistrer');
    const tester = formulaire();
    tester.set('intention', 'tester');

    reglerMessagerie.mockResolvedValue({ ok: 'Réglages de messagerie enregistrés.' });
    const a = await actionMessagerie({}, enregistrer);
    expect(a).toMatchObject({ ok: 'Réglages de messagerie enregistrés.', enregistrements: 1 });

    testerMessagerie.mockResolvedValue({ ok: 'E-mail de test envoyé' });
    const b = await actionMessagerie(a, tester);
    expect(b.enregistrements).toBe(1);

    reglerMessagerie.mockResolvedValue({ erreur: 'Serveur : valeur obligatoire.' });
    const c = await actionMessagerie(b, enregistrer);
    expect(c.enregistrements).toBe(1);

    reglerMessagerie.mockResolvedValue({ ok: 'Réglages de messagerie enregistrés.' });
    expect((await actionMessagerie(c, enregistrer)).enregistrements).toBe(2);
  });
});

describe('champ mot de passe après enregistrement', () => {
  const cle = () => {
    const arbre = FormulaireMessagerie({
      valeurs,
      motDePasse: { defini: true, reglagesModifiesLe: null },
    });
    const champ = elements(arbre).find(
      (e) => typeof e.type === 'function' && e.type.name === 'ChampMotDePasse',
    );
    expect(champ).toBeDefined();
    return champ!.key;
  };

  it('remonté (vidé et refermé) après chaque enregistrement réussi', () => {
    etatAction = { ok: 'Réglages de messagerie enregistrés.', enregistrements: 1 };
    const k1 = cle();
    etatAction = { ok: 'Réglages de messagerie enregistrés.', enregistrements: 2 };
    expect(cle()).not.toBe(k1);
  });

  it('conservé après un e-mail de test', () => {
    etatAction = { ok: 'Réglages de messagerie enregistrés.', enregistrements: 1 };
    const k1 = cle();
    etatAction = { ok: 'E-mail de test envoyé', enregistrements: 1 };
    expect(cle()).toBe(k1);
  });
});

describe('motDePasseObligatoire', () => {
  const connexion = {
    hote: valeurs.hote,
    port: '587',
    chiffrement: 'STARTTLS',
    identifiant: 'cockpit',
  };
  it('sans identifiant : jamais obligatoire', () => {
    expect(motDePasseObligatoire(valeurs, { ...connexion, identifiant: ' ' }, false)).toBe(false);
  });
  it('identifiant sans mot de passe enregistré : obligatoire', () => {
    expect(motDePasseObligatoire(valeurs, connexion, false)).toBe(true);
  });
  it('mot de passe enregistré et même connexion : facultatif', () => {
    expect(motDePasseObligatoire(valeurs, connexion, true)).toBe(false);
  });
  it.each([
    ['hote', 'autre.exemple.fr'],
    ['port', '465'],
    ['chiffrement', 'TLS'],
    ['identifiant', 'autre'],
  ])('mot de passe enregistré mais %s modifié : obligatoire', (champ, valeur) => {
    expect(motDePasseObligatoire(valeurs, { ...connexion, [champ]: valeur }, true)).toBe(true);
  });
});

describe('ChampMotDePasse', () => {
  const champ = (defini: boolean, requis: boolean) =>
    elements(ChampMotDePasse({ defini, requis })).find((e) => e.props.name === 'motDePasse');
  it('mot de passe enregistré et connexion inchangée : « Remplacer » reste fermé', () => {
    expect(champ(true, false)).toBeUndefined();
  });
  it('s’ouvre de lui-même quand le mot de passe devient obligatoire', () => {
    expect(champ(true, true)?.props.required).toBe(true);
  });
});
