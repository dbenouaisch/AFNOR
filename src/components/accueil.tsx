import type { StatutScore } from '@/lib/referentiel/bareme';
import styles from './accueil.module.css';

const COULEUR: Record<StatutScore | 'NON_MESURE', string> = {
  BIEN_PARTI: 'var(--color-ok)',
  ON_Y_VA: 'var(--color-warn-bar)',
  A_PRIORISER: 'var(--color-danger)',
  NON_MESURE: 'var(--color-border-strong)',
};

const pct = (v: number) => `${v.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`;

// Arc de 270° ouvert vers le bas : départ à 135° (en bas à gauche), arrivée à 405° (en bas à droite).
const CX = 100;
const CY = 100;
const R = 78;
const point = (deg: number, r = R) => {
  const a = (deg * Math.PI) / 180;
  return { x: CX + r * Math.cos(a), y: CY + r * Math.sin(a) };
};
const ARC = (() => {
  const d = point(135);
  const f = point(405);
  return `M ${d.x} ${d.y} A ${R} ${R} 0 1 1 ${f.x} ${f.y}`;
})();

/** Jauge de conformité sur fond sombre : l'arc se remplit, un repère marque l'objectif. */
export function JaugeScore({
  valeur,
  objectif,
  statut,
}: {
  valeur: number;
  objectif: number;
  statut: StatutScore | null;
}) {
  const v = Math.max(0, Math.min(100, valeur));
  const angleObjectif = 135 + (270 * objectif) / 100;
  const a = point(angleObjectif, R - 11);
  const b = point(angleObjectif, R + 11);
  const label = point(angleObjectif, R + 17);
  return (
    <svg
      className={styles.jauge}
      viewBox="0 0 220 190"
      role="img"
      aria-label={`Conformité globale du réseau : ${pct(valeur)}, objectif ${objectif} %`}
    >
      <path d={ARC} className={styles.jaugePiste} pathLength={100} />
      <path
        d={ARC}
        className={styles.jaugeValeur}
        pathLength={100}
        style={{
          stroke: COULEUR[statut ?? 'NON_MESURE'],
          strokeDasharray: `${(v * 270) / 360} 100`,
        }}
      />
      <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} className={styles.jaugeRepere} />
      <text x={label.x} y={label.y + 3} className={styles.jaugeObjectif} textAnchor="start">
        {objectif} %
      </text>
      <text x={CX} y={CY + 6} className={styles.jaugeChiffre} textAnchor="middle">
        {valeur.toLocaleString('fr-FR', { maximumFractionDigits: 1 })}
        <tspan className={styles.jaugeUnite}> %</tspan>
      </text>
      <text x={CX} y={CY + 30} className={styles.jaugeLegende} textAnchor="middle">
        conformité du réseau
      </text>
    </svg>
  );
}

export interface PartDonut {
  libelle: string;
  valeur: number;
  couleur: string;
}

/** Anneau de répartition : chaque part est aussi écrite en toutes lettres dans la légende. */
export function Anneau({
  parts,
  centre,
  sousTitre,
}: {
  parts: PartDonut[];
  centre: string;
  sousTitre: string;
}) {
  const total = parts.reduce((s, p) => s + p.valeur, 0);
  let cumul = 0;
  return (
    <div className={styles.anneauBloc}>
      <svg
        className={styles.anneau}
        viewBox="0 0 120 120"
        role="img"
        aria-label={`Répartition des centres : ${parts.map((p) => `${p.valeur} ${p.libelle}`).join(', ')}`}
      >
        <circle cx="60" cy="60" r="46" className={styles.anneauPiste} />
        {total > 0
          ? parts
              .filter((p) => p.valeur > 0)
              .map((p) => {
                const part = (p.valeur / total) * 100;
                const decalage = -cumul;
                cumul += part;
                return (
                  <circle
                    key={p.libelle}
                    cx="60"
                    cy="60"
                    r="46"
                    pathLength={100}
                    className={styles.anneauPart}
                    style={{
                      stroke: p.couleur,
                      strokeDasharray: `${Math.max(part - 0.8, 0.2)} 100`,
                      strokeDashoffset: decalage,
                    }}
                  />
                );
              })
          : null}
        <text x="60" y="62" textAnchor="middle" className={styles.anneauChiffre}>
          {centre}
        </text>
        <text x="60" y="78" textAnchor="middle" className={styles.anneauSous}>
          {sousTitre}
        </text>
      </svg>
      <ul className={styles.legende}>
        {parts.map((p) => (
          <li key={p.libelle}>
            <span className={styles.puce} style={{ background: p.couleur }} aria-hidden="true" />
            <strong>{p.valeur}</strong> {p.libelle}
          </li>
        ))}
      </ul>
    </div>
  );
}

export const COULEURS_REPARTITION = {
  aPrioriser: COULEUR.A_PRIORISER,
  onYMet: COULEUR.ON_Y_VA,
  bienParti: COULEUR.BIEN_PARTI,
  nonMesures: COULEUR.NON_MESURE,
};

const MOIS = [
  'janv.',
  'févr.',
  'mars',
  'avr.',
  'mai',
  'juin',
  'juil.',
  'août',
  'sept.',
  'oct.',
  'nov.',
  'déc.',
];
const jourCourt = (iso: string) =>
  `${Number(iso.slice(8, 10))} ${MOIS[Number(iso.slice(5, 7)) - 1]}`;

/** Courbe en aire avec dégradé, grille discrète, repère d'objectif et valeur finale annotée. */
export function CourbeEvolution({
  points,
  objectif,
  titre,
}: {
  points: { jour: string; valeurPct: number }[];
  objectif: number;
  titre: string;
}) {
  if (points.length < 2)
    return <p className={styles.vide}>Pas assez de données pour tracer une courbe.</p>;
  const L = 720;
  const H = 280;
  const g = { haut: 24, bas: 40, gauche: 44, droite: 98 };
  const valeurs = points.map((p) => p.valeurPct);
  const min = Math.max(0, Math.floor((Math.min(objectif, ...valeurs) - 6) / 10) * 10);
  const max = Math.min(100, Math.ceil((Math.max(objectif, ...valeurs) + 3) / 10) * 10);
  const x = (i: number) => g.gauche + (i * (L - g.gauche - g.droite)) / (points.length - 1);
  const y = (v: number) =>
    g.haut + ((max - Math.max(min, Math.min(max, v))) * (H - g.haut - g.bas)) / (max - min);
  const ligne = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${x(i)} ${y(p.valeurPct)}`).join(' ');
  const aire = `${ligne} L ${x(points.length - 1)} ${H - g.bas} L ${x(0)} ${H - g.bas} Z`;
  const graduations: number[] = [];
  for (let v = min; v <= max; v += 10) graduations.push(v);
  const dernier = points[points.length - 1]!;
  const premier = points[0]!;
  const reperes = [0, Math.floor((points.length - 1) / 2), points.length - 1];
  return (
    <svg
      className={styles.courbe}
      viewBox={`0 0 ${L} ${H}`}
      role="img"
      aria-label={`${titre} : de ${pct(premier.valeurPct)} le ${jourCourt(premier.jour)} à ${pct(dernier.valeurPct)} le ${jourCourt(dernier.jour)}, objectif ${objectif} %`}
    >
      <defs>
        <linearGradient id="degradeAire" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" style={{ stopColor: 'var(--color-navy)', stopOpacity: 0.28 }} />
          <stop offset="100%" style={{ stopColor: 'var(--color-navy)', stopOpacity: 0 }} />
        </linearGradient>
      </defs>
      {graduations.map((v) => (
        <g key={v}>
          <line x1={g.gauche} x2={L - g.droite} y1={y(v)} y2={y(v)} className={styles.grille} />
          <text x={g.gauche - 8} y={y(v) + 4} textAnchor="end" className={styles.axe}>
            {v}
          </text>
        </g>
      ))}
      <path d={aire} fill="url(#degradeAire)" className={styles.aire} />
      <line
        x1={g.gauche}
        x2={L - g.droite}
        y1={y(objectif)}
        y2={y(objectif)}
        className={styles.objectif}
      />
      <text x={L - g.droite + 8} y={y(objectif) + 4} className={styles.objectifTexte}>
        Objectif {objectif} %
      </text>
      <path d={ligne} className={styles.trait} pathLength={100} />
      {reperes.map((i) => (
        <text
          key={i}
          x={x(i)}
          y={H - 14}
          textAnchor={i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'}
          className={styles.axe}
        >
          {jourCourt(points[i]!.jour)}
        </text>
      ))}
      <circle cx={x(points.length - 1)} cy={y(dernier.valeurPct)} r="9" className={styles.halo} />
      <circle
        cx={x(points.length - 1)}
        cy={y(dernier.valeurPct)}
        r="5"
        className={styles.pointFinal}
      />
      <text
        x={x(points.length - 1) + 12}
        y={y(dernier.valeurPct) - 10}
        className={styles.valeurFinale}
      >
        {pct(dernier.valeurPct)}
      </text>
    </svg>
  );
}

export interface LigneBarres {
  id: string;
  libelle: string;
  franchisesPct: number | null;
  succursalesPct: number | null;
}

/** Barres jumelées franchises / succursales, les plus faibles en premier, avec le repère d'objectif. */
export function BarresEngagements({
  lignes,
  objectif,
}: {
  lignes: LigneBarres[];
  objectif: number;
}) {
  return (
    <div className={styles.barres}>
      <div className={styles.barresLegende} aria-hidden="true">
        <span>
          <i className={styles.cleFranchise} /> Franchises
        </span>
        <span>
          <i className={styles.cleSuccursale} /> Succursales
        </span>
        <span>
          <i className={styles.cleObjectif} /> Objectif {objectif} %
        </span>
      </div>
      <ul className={styles.barresListe}>
        {lignes.map((l) => (
          <li key={l.id}>
            <span className={styles.barresNom}>{l.libelle}</span>
            <div className={styles.barresPistes}>
              {(
                [
                  ['Franchises', l.franchisesPct, styles.barreFranchise],
                  ['Succursales', l.succursalesPct, styles.barreSuccursale],
                ] as const
              ).map(([nom, v, classe]) => (
                <div
                  key={nom}
                  className={styles.barrePiste}
                  role="img"
                  aria-label={`${l.libelle}, ${nom} : ${v === null ? 'pas de mesure' : pct(v)}`}
                >
                  {v === null ? (
                    <span className={styles.barreVide}>—</span>
                  ) : (
                    <div className={`${styles.barre} ${classe}`} style={{ width: `${v}%` }} />
                  )}
                  <span className={styles.barreValeur}>{v === null ? '' : pct(v)}</span>
                  <i
                    className={styles.repereObjectif}
                    style={{ left: `${objectif}%` }}
                    aria-hidden="true"
                  />
                </div>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Petit anneau de score d'un centre, coloré selon son statut. */
export function AnneauCentre({ valeur, statut }: { valeur: number; statut: StatutScore | null }) {
  return (
    <svg className={styles.anneauCentre} viewBox="0 0 44 44" aria-hidden="true">
      <circle cx="22" cy="22" r="18" className={styles.anneauCentrePiste} />
      <circle
        cx="22"
        cy="22"
        r="18"
        pathLength={100}
        className={styles.anneauCentreValeur}
        style={{
          stroke: COULEUR[statut ?? 'NON_MESURE'],
          strokeDasharray: `${Math.max(0, Math.min(100, valeur))} 100`,
        }}
      />
      <text x="22" y="26" textAnchor="middle" className={styles.anneauCentreTexte}>
        {Math.round(valeur)}
      </text>
    </svg>
  );
}
