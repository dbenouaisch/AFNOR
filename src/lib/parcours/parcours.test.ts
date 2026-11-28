import { describe, expect, it } from 'vitest';
import {
  ChangementEtapeInterdit,
  echeances,
  type EtatParcours,
  verifierChangement,
} from './regles';

const jour = (s: string) => new Date(`${s}T00:00:00Z`);
const AUJOURDHUI = jour('2026-11-28');
const fait = (d: string) => ({ statut: 'FAIT' as const, date: jour(d) });

describe('enchaînement du parcours de certification', () => {
  it('permet de commencer par l’auto-évaluation', () => {
    expect(() =>
      verifierChangement({}, 'AUTO_EVALUATION', 'EN_COURS', null, AUJOURDHUI),
    ).not.toThrow();
  });
  it('refuse de sauter une étape', () => {
    expect(() => verifierChangement({}, 'RECEVABILITE', 'EN_COURS', null, AUJOURDHUI)).toThrow(
      /Auto-évaluation/,
    );
    const e: EtatParcours = { AUTO_EVALUATION: fait('2026-01-10') };
    expect(() =>
      verifierChangement(e, 'AUDIT_SUR_SITE', 'FAIT', jour('2026-02-01'), AUJOURDHUI),
    ).toThrow(/Recevabilité/);
  });
  it('exige une date pour une étape faite, jamais dans le futur', () => {
    expect(() => verifierChangement({}, 'AUTO_EVALUATION', 'FAIT', null, AUJOURDHUI)).toThrow(
      ChangementEtapeInterdit,
    );
    expect(() =>
      verifierChangement({}, 'AUTO_EVALUATION', 'FAIT', jour('2027-01-01'), AUJOURDHUI),
    ).toThrow(/future/);
  });
  it('permet de revenir en arrière seulement si rien ne suit', () => {
    const e: EtatParcours = {
      AUTO_EVALUATION: fait('2026-01-10'),
      RECEVABILITE: { statut: 'EN_COURS', date: null },
    };
    expect(() => verifierChangement(e, 'AUTO_EVALUATION', 'A_VENIR', null, AUJOURDHUI)).toThrow(
      /Recevabilité/,
    );
    expect(() => verifierChangement(e, 'RECEVABILITE', 'A_VENIR', null, AUJOURDHUI)).not.toThrow();
  });
});

describe('échéances', () => {
  it('ne donne rien tant que le certificat n’est pas délivré', () => {
    expect(echeances({})).toEqual({ validJusqu: null, prochainSuivi: null });
  });
  it('certificat valable 3 ans, suivi dans l’année, puis un an après le dernier suivi', () => {
    const e: EtatParcours = { CERTIFICAT: fait('2026-03-15') };
    expect(echeances(e)).toEqual({
      validJusqu: jour('2029-03-15'),
      prochainSuivi: jour('2027-03-15'),
    });
    e.AUDITS_SUIVI = fait('2027-03-20');
    expect(echeances(e).prochainSuivi).toEqual(jour('2028-03-20'));
  });
});
