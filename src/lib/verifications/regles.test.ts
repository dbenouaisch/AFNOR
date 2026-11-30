import { describe, expect, it } from 'vitest';
import {
  ErreurVerification,
  LIBELLE_STATUT_CONTROLE,
  MESSAGE_ERREUR_VERIFICATION,
  calculerEcheance,
  derniereValide,
  statutControle,
  verifierDateControle,
} from './regles';

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const AUJ = d('2026-11-30');
const plus = (n: number) => new Date(AUJ.getTime() + n * 86_400_000);

describe('calculerEcheance', () => {
  it('ajoute la durée d’engagement', () => {
    expect(calculerEcheance(d('2026-11-30'), 12, null)).toEqual({
      echeance: d('2027-11-30'),
      origine: 'DUREE_ENGAGEMENT',
    });
  });
  it('borne au dernier jour du mois', () => {
    expect(calculerEcheance(d('2027-01-31'), 1, null).echeance).toEqual(d('2027-02-28'));
    expect(calculerEcheance(d('2028-01-31'), 1, null).echeance).toEqual(d('2028-02-29'));
  });
  it('le document prime, même plus tôt', () => {
    expect(calculerEcheance(d('2026-11-30'), 12, d('2027-03-31'))).toEqual({
      echeance: d('2027-03-31'),
      origine: 'DOCUMENT',
    });
  });
});

describe('statutControle', () => {
  const der = (n: number, sansPreuve = false) => ({
    nonApplicable: false,
    derniere: { echeance: plus(n), sansPreuve },
  });
  it('non applicable prime sur tout', () => {
    expect(
      statutControle(
        { nonApplicable: true, derniere: { echeance: plus(100), sansPreuve: false } },
        AUJ,
        30,
      ),
    ).toBe('NON_APPLICABLE');
  });
  it('jamais vérifié', () => {
    expect(statutControle({ nonApplicable: false, derniere: null }, AUJ, 30)).toBe('JAMAIS');
  });
  it('échu si échéance passée', () => {
    expect(statutControle(der(-1), AUJ, 30)).toBe('ECHU');
  });
  it('échéance aujourd’hui : bientôt', () => {
    expect(statutControle(der(0), AUJ, 30)).toBe('BIENTOT');
  });
  it('seuil J+30 bientôt, J+31 à jour', () => {
    expect(statutControle(der(30), AUJ, 30)).toBe('BIENTOT');
    expect(statutControle(der(31), AUJ, 30)).toBe('A_JOUR');
  });
  it('sans preuve', () => {
    expect(statutControle(der(60, true), AUJ, 30)).toBe('SANS_PREUVE');
    expect(statutControle(der(10, true), AUJ, 30)).toBe('BIENTOT');
    expect(statutControle(der(-1, true), AUJ, 30)).toBe('ECHU');
  });
  it('compare des jours UTC, pas des heures', () => {
    const tard = new Date('2026-11-30T23:30:00Z');
    expect(
      statutControle(
        { nonApplicable: false, derniere: { echeance: AUJ, sansPreuve: false } },
        tard,
        30,
      ),
    ).toBe('BIENTOT');
  });
  it('libellés', () => {
    expect(LIBELLE_STATUT_CONTROLE.SANS_PREUVE).toBe('Validé sans preuve');
    expect(LIBELLE_STATUT_CONTROLE.ECHU).toBe('Échu');
  });
});

describe('verifierDateControle', () => {
  const code = (f: () => void) => {
    try {
      f();
    } catch (e) {
      return e instanceof ErreurVerification ? e.code : 'autre';
    }
    return null;
  };
  it('refuse demain', () => {
    expect(code(() => verifierDateControle(plus(1), AUJ))).toBe('DATE_FUTURE');
  });
  it('accepte aujourd’hui et J-30', () => {
    expect(code(() => verifierDateControle(AUJ, AUJ))).toBeNull();
    expect(code(() => verifierDateControle(plus(-30), AUJ))).toBeNull();
  });
  it('refuse J-31', () => {
    expect(code(() => verifierDateControle(plus(-31), AUJ))).toBe('DATE_TROP_ANCIENNE');
  });
});

describe('ErreurVerification', () => {
  it('porte un code et un message par défaut', () => {
    const e = new ErreurVerification('INTERDIT', MESSAGE_ERREUR_VERIFICATION.INTERDIT);
    expect(e).toBeInstanceOf(Error);
    expect(e.code).toBe('INTERDIT');
    expect(e.message).toBe(MESSAGE_ERREUR_VERIFICATION.INTERDIT);
  });
});

describe('derniereValide', () => {
  const l = (id: string, createdAt: string, verifieLe = '2026-11-01', annulee = false) => ({
    id,
    verifieLe: d(verifieLe),
    createdAt: new Date(createdAt),
    annuleeLe: annulee ? new Date('2026-11-01T00:00:00Z') : null,
  });
  it('ignore les annulées', () => {
    const r = derniereValide([
      l('a', '2026-11-01T10:00:00Z'),
      l('b', '2026-11-02T10:00:00Z', '2026-11-02', true),
    ]);
    expect(r?.id).toBe('a');
  });
  it('une saisie antidatée créée plus tard ne supplante pas un contrôle plus récent', () => {
    const r = derniereValide([
      l('recent', '2026-11-10T09:00:00Z', '2026-11-10'),
      l('antidate', '2026-11-12T09:00:00Z', '2026-11-05'),
    ]);
    expect(r?.id).toBe('recent');
  });
  it('à verifieLe égal, la plus récente createdAt gagne', () => {
    const r = derniereValide([
      l('a', '2026-11-01T09:00:00Z', '2026-11-01'),
      l('b', '2026-11-01T15:00:00Z', '2026-11-01'),
    ]);
    expect(r?.id).toBe('b');
  });
  it('tout annulé ou vide : null', () => {
    expect(derniereValide([l('a', '2026-11-01T09:00:00Z', '2026-11-01', true)])).toBeNull();
    expect(derniereValide([])).toBeNull();
  });
});
