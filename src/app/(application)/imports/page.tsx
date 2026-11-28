import { listerCentres } from '@/lib/acces/centres';
import { exigerDroit } from '@/lib/acces/garde';
import { getDb } from '@/lib/db';
import { peut } from '@/lib/droits';
import { COLONNES_ATTENDUES } from '@/lib/imports/lecteur';
import { LIBELLE_STATUT, STATUTS_EXPLOITABLES } from '@/lib/imports/statuts';
import { ajouterJours, jourUtc } from '@/lib/scores/calcul';
import { joursSansDonnee } from '@/lib/scores/evaluation';
import { Pastille, type VariantePastille } from '@/ui/pastille';
import styles from '../coquille.module.css';
import { DepotImport } from './depot-import';

export const metadata = { title: 'Imports · Idéal Audition Qualité' };

const VARIANTE: Record<string, VariantePastille> = {
  CONTROLE: 'ok',
  A_SURVEILLER: 'attention',
  REJETE: 'danger',
  MANQUANT: 'danger',
  RECU: 'info',
  EN_CONTROLE: 'info',
  ATTENDU: 'neutre',
};
const SOURCES = [
  { code: 'COSIUM', libelle: 'Cosium' },
  { code: 'WIZZVILLE', libelle: 'Wizzville' },
] as const;

export default async function PageImports() {
  const acteur = await exigerDroit('IMPORTS_LIRE');
  const db = getDb();
  const aujourdhui = jourUtc(new Date());
  const delai = await joursSansDonnee(db);
  const [centresActifs, recents, derniers, regles] = await Promise.all([
    listerCentres(db, acteur, 'IMPORTS_LIRE'),
    db.import.findMany({
      where: {
        statut: { in: [...STATUTS_EXPLOITABLES] },
        periode: { gt: ajouterJours(aujourdhui, -delai) },
      },
      select: { source: true, centreId: true, statut: true, nbSansEquivalent: true },
    }),
    db.import.findMany({
      orderBy: { updatedAt: 'desc' },
      take: 40,
      include: { centre: { select: { nom: true } } },
    }),
    db.regle.findMany({
      where: { actif: true, code: { not: null } },
      orderBy: { code: 'asc' },
      select: { code: true, libelle: true, source: true },
    }),
  ]);
  const actifs = centresActifs.filter((c) => c.actif);
  const manquants = await db.import.findMany({
    where: { statut: 'MANQUANT' },
    include: { centre: { select: { nom: true } } },
    orderBy: { centre: { nom: 'asc' } },
  });
  const peutDeposer = peut(acteur, 'IMPORTS_DEPOT_MANUEL');
  const date = (d: Date) => d.toLocaleDateString('fr-FR', { timeZone: 'UTC' });

  return (
    <>
      <header className={styles.entetePage}>
        <h1>Imports Cosium et Wizzville</h1>
        <span className={styles.sousTitre}>
          Comment les exports deviennent des scores, et suivi des dépôts.
        </span>
      </header>

      <p className={styles.note}>
        Chaîne : <strong>dépôt</strong> → <strong>contrôle</strong> (format, période, absence de
        nom) → <strong>pseudonymisation</strong> → <strong>règles</strong> →{' '}
        <strong>cockpit</strong>. Les références de dossier sont remplacées par des codes dès la
        lecture ; aucun nom de patient n’est accepté ni conservé.
      </p>

      <h2>Dernière réception ({delai} jours)</h2>
      <section aria-label="Réception par logiciel" className={styles.cartes}>
        {SOURCES.map((s) => {
          const mine = recents.filter((r) => r.source === s.code);
          const centresRecus = new Set(mine.map((r) => r.centreId));
          const aSurveiller = mine.filter((r) => r.statut === 'A_SURVEILLER').length;
          const sansEquiv = mine.reduce((n, r) => n + r.nbSansEquivalent, 0);
          return (
            <div className={styles.carte} key={s.code}>
              <small>{s.libelle}</small>
              <strong style={{ fontSize: 32 }}>
                {actifs.filter((c) => centresRecus.has(c.id)).length}/{actifs.length}
              </strong>
              <span>
                centres reçus · {actifs.filter((c) => !centresRecus.has(c.id)).length} manquant(s) ·{' '}
                {aSurveiller} à surveiller
                {sansEquiv > 0 ? ` · ${sansEquiv} dossier(s) sans équivalent` : ''}
              </span>
            </div>
          );
        })}
      </section>

      {manquants.length > 0 ? (
        <>
          <h2>Exports manquants</h2>
          <ul>
            {manquants.map((m) => (
              <li key={m.id}>
                {m.centre.nom} · {m.source === 'COSIUM' ? 'Cosium' : 'Wizzville'} — {m.message}
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {peutDeposer ? (
        <>
          <h2>Déposer un export</h2>
          <DepotImport
            centres={actifs.map((c) => ({ id: c.id, nom: c.nom }))}
            periodeParDefaut={aujourdhui.toISOString().slice(0, 10)}
          />
        </>
      ) : null}

      <h2>Derniers imports</h2>
      <table className={styles.tableau}>
        <thead>
          <tr>
            <th>Centre</th>
            <th>Logiciel</th>
            <th>Période</th>
            <th>Statut</th>
            <th>Lignes</th>
            <th>Message</th>
          </tr>
        </thead>
        <tbody>
          {derniers.length === 0 ? (
            <tr>
              <td colSpan={6}>Aucun import pour le moment.</td>
            </tr>
          ) : (
            derniers.map((i) => (
              <tr key={i.id}>
                <td>{i.centre.nom}</td>
                <td>{i.source === 'COSIUM' ? 'Cosium' : 'Wizzville'}</td>
                <td>{date(i.periode)}</td>
                <td>
                  <Pastille variante={VARIANTE[i.statut] ?? 'neutre'}>
                    {LIBELLE_STATUT[i.statut]}
                  </Pastille>
                </td>
                <td>{i.nbLignes.toLocaleString('fr-FR')}</td>
                <td>{i.message}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>

      <h2>Format d’échange provisoire</h2>
      <p className={styles.note}>
        Les exports réels de Cosium et Wizzville n’ont pas encore été fournis : en attendant, le
        fichier attendu est un CSV en UTF-8, séparateur « ; », une ligne par dossier, jour et règle
        (1 = conforme, 0 = non conforme). Ce format sera remplacé par celui des vrais exports.
      </p>
      <pre style={{ overflow: 'auto', fontSize: 13 }}>
        {COLONNES_ATTENDUES.join(';')}
        {'\n'}A12345;2026-11-27;OTOSCOPIE;1
      </pre>
      <table className={styles.tableau}>
        <thead>
          <tr>
            <th>Code de règle</th>
            <th>Règle</th>
            <th>Logiciel</th>
          </tr>
        </thead>
        <tbody>
          {regles.map((r) => (
            <tr key={r.code}>
              <td>
                <code>{r.code}</code>
              </td>
              <td>{r.libelle}</td>
              <td>
                {r.source === 'COSIUM'
                  ? 'Cosium'
                  : r.source === 'WIZZVILLE'
                    ? 'Wizzville'
                    : r.source === 'COSIUM_WIZZVILLE'
                      ? 'Les deux'
                      : 'Déclaratif (hors import)'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
