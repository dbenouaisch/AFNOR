import type { StatutScore } from '@/lib/referentiel/bareme';
import { LIBELLES_STATUT } from '@/lib/referentiel/bareme';
import type { Tendance } from '@/lib/scores/calcul';
import { Pastille, type VariantePastille } from '@/ui/pastille';
import styles from './scores.module.css';

const VARIANTE: Record<StatutScore, VariantePastille> = {
  BIEN_PARTI: 'ok',
  ON_Y_VA: 'attention',
  A_PRIORISER: 'danger',
};

/** Statut d'un score : toujours un texte en plus de la couleur (accessibilité). */
export function PastilleStatut({ statut }: { statut: StatutScore | null }) {
  if (!statut) return <Pastille variante="neutre">Pas encore mesuré</Pastille>;
  return <Pastille variante={VARIANTE[statut]}>{LIBELLES_STATUT[statut]}</Pastille>;
}

export function BarreScore({
  valeurPct,
  statut,
  libelle,
}: {
  valeurPct: number | null;
  statut: StatutScore | null;
  libelle: string;
}) {
  if (valeurPct === null || !statut) return null;
  return (
    <div
      className={styles.piste}
      role="progressbar"
      aria-label={libelle}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(valeurPct)}
    >
      <div
        className={`${styles.remplissage} ${styles[statut]}`}
        style={{ width: `${valeurPct}%` }}
      />
    </div>
  );
}

export function formaterPct(v: number | null): string {
  return v === null ? '—' : `${v.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`;
}

const TEXTES_TENDANCE: Record<Tendance, string> = {
  HAUSSE: '▲ en progression sur 30 jours',
  BAISSE: '▼ en baisse sur 30 jours',
  STABLE: '■ stable sur 30 jours',
};

export function TexteTendance({ tendance }: { tendance: Tendance | null }) {
  if (!tendance) return null;
  return <span className={styles.tendance}>{TEXTES_TENDANCE[tendance]}</span>;
}

/** Courbe simple en SVG, avec un repère à l'objectif et un résumé textuel pour les lecteurs d'écran. */
export function CourbeScores({
  points,
  objectif,
  titre,
}: {
  points: { jour: string; valeurPct: number }[];
  objectif: number;
  titre: string;
}) {
  if (points.length < 2) return <p>Pas assez de données pour tracer une courbe.</p>;
  const L = 600;
  const H = 140;
  const x = (i: number) => 30 + (i * (L - 40)) / (points.length - 1);
  // Axe resserré autour des valeurs : sur 0-100 une courbe lissée paraîtrait plate.
  const bas = Math.max(
    0,
    Math.floor((Math.min(objectif, ...points.map((p) => p.valeurPct)) - 5) / 10) * 10,
  );
  const y = (v: number) => 10 + ((100 - Math.max(bas, Math.min(100, v))) * (H - 30)) / (100 - bas);
  const trace = points.map((p, i) => `${x(i)},${y(p.valeurPct)}`).join(' ');
  const premier = points[0]!;
  const dernier = points[points.length - 1]!;
  return (
    <figure style={{ margin: 0 }}>
      <svg
        className={styles.courbe}
        viewBox={`0 0 ${L} ${H}`}
        role="img"
        aria-label={`${titre} : de ${Math.round(premier.valeurPct)} % le ${premier.jour} à ${Math.round(dernier.valeurPct)} % le ${dernier.jour}`}
      >
        <line className={styles.repere} x1="30" x2={L - 10} y1={y(objectif)} y2={y(objectif)} />
        <text x="2" y={y(objectif) + 3}>
          {objectif}
        </text>
        <text x="2" y={y(0) + 3}>
          0
        </text>
        <polyline points={trace} />
        <text x="30" y={H - 4}>
          {premier.jour}
        </text>
        <text x={L - 70} y={H - 4}>
          {dernier.jour}
        </text>
      </svg>
    </figure>
  );
}
