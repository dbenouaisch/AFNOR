import type { Metadata } from 'next';
import { BarreProgression } from '@/ui/barre-progression';
import { CarteKpi } from '@/ui/carte-kpi';
import { Pastille, type VariantePastille } from '@/ui/pastille';
import { Tableau } from '@/ui/tableau';
import { DemoZoneDepot } from './demo-zone-depot';
import styles from './demo.module.css';

export const metadata: Metadata = { title: "Kit d'interface · Idéal Audition" };

const variantes: { variante: VariantePastille; texte: string }[] = [
  { variante: 'ok', texte: 'Conforme' },
  { variante: 'attention', texte: 'À surveiller' },
  { variante: 'danger', texte: 'Écart' },
  { variante: 'info', texte: 'Centre seulement' },
  { variante: 'marine', texte: 'Envoyé au siège' },
  { variante: 'doux', texte: 'Privée qualité' },
  { variante: 'neutre', texte: 'Brouillon' },
];

type LigneCentre = { nom: string; type: string; score: number };
const centres: LigneCentre[] = [
  { nom: 'Saint-Étienne Centre', type: 'Franchise', score: 64 },
  { nom: 'Firminy', type: 'Franchise', score: 82 },
  { nom: 'Roanne', type: 'Franchise', score: 91 },
];

export default function DemoPage() {
  return (
    <main className={styles.page}>
      <header>
        <h1>Kit d&apos;interface</h1>
        <p className={styles.sous}>
          Composants réutilisables du cockpit, repris du prototype (SPEC.md 5.16). Données fictives.
        </p>
      </header>

      <section className={styles.bloc} aria-labelledby="t-pastilles">
        <h2 id="t-pastilles">Pastilles de statut</h2>
        <div className={styles.ligne}>
          {variantes.map((v) => (
            <Pastille key={v.variante} variante={v.variante}>
              {v.texte}
            </Pastille>
          ))}
        </div>
      </section>

      <section className={styles.bloc} aria-labelledby="t-kpi">
        <h2 id="t-kpi">Cartes d&apos;indicateurs</h2>
        <div className={styles.grille}>
          <CarteKpi
            libelle="Conformité globale"
            valeur="86,4 %"
            delta="+1,2 pt vs octobre"
            tonDelta="ok"
          />
          <CarteKpi
            libelle="Centres en écart majeur"
            valeur="6 / 95"
            delta="2 de plus qu'en octobre"
            tonDelta="danger"
          />
          <CarteKpi
            libelle="Actions en retard"
            valeur="23"
            delta="9 franchises à relancer"
            tonDelta="attention"
          />
        </div>
      </section>

      <section className={styles.bloc} aria-labelledby="t-barres">
        <h2 id="t-barres">Barres de progression (repère à 90 %)</h2>
        <div className={styles.barres}>
          <BarreProgression valeur={94} libelle="Compétences et éthique : 94 %" ton="ok" />
          <BarreProgression valeur={72} libelle="Contrôle d'efficacité : 72 %" ton="attention" />
          <BarreProgression valeur={45} libelle="Suivi des séances : 45 %" ton="danger" />
          <BarreProgression valeur={64} libelle="Franchises : 64 %" ton="marine" />
          <BarreProgression valeur={76} libelle="Succursales : 76 %" ton="orange" />
        </div>
      </section>

      <section className={styles.bloc} aria-labelledby="t-tableau">
        <h2 id="t-tableau">Tableau</h2>
        <Tableau<LigneCentre>
          legende="Centres du franchisé"
          largeurMin={520}
          colonnes={[
            { cle: 'nom', titre: 'Centre' },
            { cle: 'type', titre: 'Type' },
            {
              cle: 'score',
              titre: 'Score',
              rendu: (l) => (
                <BarreProgression
                  valeur={l.score}
                  libelle={`${l.nom} : ${l.score} %`}
                  ton={l.score < 70 ? 'danger' : l.score < 90 ? 'attention' : 'ok'}
                />
              ),
            },
          ]}
          lignes={centres}
        />
      </section>

      <section className={styles.bloc} aria-labelledby="t-depot">
        <h2 id="t-depot">Zone de dépôt</h2>
        <DemoZoneDepot />
      </section>
    </main>
  );
}
