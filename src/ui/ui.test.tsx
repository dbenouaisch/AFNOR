import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BarreProgression, borner } from './barre-progression';
import { CarteKpi } from './carte-kpi';
import { Pastille } from './pastille';
import { Tableau } from './tableau';
import { ZoneDepot } from './zone-depot';

describe('Pastille', () => {
  it('affiche toujours le texte du statut', () => {
    expect(renderToStaticMarkup(<Pastille variante="danger">Écart</Pastille>)).toContain('Écart');
  });
});

describe('CarteKpi', () => {
  it('affiche libellé, valeur et variation', () => {
    const html = renderToStaticMarkup(
      <CarteKpi libelle="Conformité globale" valeur="86,4 %" delta="+1,2 pt" tonDelta="ok" />,
    );
    expect(html).toContain('Conformité globale');
    expect(html).toContain('86,4 %');
    expect(html).toContain('+1,2 pt');
  });

  it('omet la variation quand elle est absente', () => {
    const html = renderToStaticMarkup(<CarteKpi libelle="A" valeur="1" />);
    expect(html.match(/<span/g)).toHaveLength(2);
  });
});

describe('BarreProgression', () => {
  it('borne les valeurs hors limites', () => {
    expect(borner(130)).toBe(100);
    expect(borner(-5)).toBe(0);
    expect(borner(Number.NaN)).toBe(0);
    expect(borner(64.4)).toBe(64.4);
  });

  it('expose une valeur accessible', () => {
    const html = renderToStaticMarkup(<BarreProgression valeur={64.4} libelle="Score : 64 %" />);
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuenow="64"');
    expect(html).toContain('aria-label="Score : 64 %"');
  });

  it("n'affiche pas de repère quand il est désactivé", () => {
    const avec = renderToStaticMarkup(<BarreProgression valeur={50} libelle="a" />);
    const sans = renderToStaticMarkup(<BarreProgression valeur={50} libelle="a" repere={null} />);
    expect(avec.match(/<span/g)).toHaveLength(2);
    expect(sans.match(/<span/g)).toHaveLength(1);
  });
});

describe('Tableau', () => {
  type L = { nom: string; score: number };
  const colonnes = [
    { cle: 'nom', titre: 'Centre' },
    { cle: 'score', titre: 'Score', rendu: (l: L) => `${l.score} %` },
  ];

  it('affiche les lignes avec des en-têtes de colonne', () => {
    const html = renderToStaticMarkup(
      <Tableau<L> legende="Centres" colonnes={colonnes} lignes={[{ nom: 'Firminy', score: 82 }]} />,
    );
    expect(html).toContain('<caption');
    expect(html).toContain('scope="col"');
    expect(html).toContain('Firminy');
    expect(html).toContain('82 %');
  });

  it("affiche un message quand il n'y a aucune ligne", () => {
    const html = renderToStaticMarkup(
      <Tableau<L> legende="Centres" colonnes={colonnes} lignes={[]} vide="Aucun centre." />,
    );
    expect(html).toContain('Aucun centre.');
  });
});

describe('ZoneDepot', () => {
  it('propose le glisser-déposer et un bouton relié à un champ fichier', () => {
    const html = renderToStaticMarkup(
      <ZoneDepot extensions={['pdf', 'csv']} tailleMaxMo={25} onFichiers={() => {}} />,
    );
    expect(html).toContain('Glissez vos fichiers ici');
    expect(html).toContain('Choisir des fichiers');
    expect(html).toContain('type="file"');
    expect(html).toContain('accept=".pdf,.csv"');
    expect(html).toContain('PDF, CSV · 25 Mo maximum');
    expect(html).toMatch(/<label[^>]*for="[^"]+"/);
  });
});
