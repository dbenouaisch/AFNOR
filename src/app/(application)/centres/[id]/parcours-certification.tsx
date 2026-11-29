import { peut } from '@/lib/droits';
import type { Acteur } from '@/lib/droits';
import { getDb } from '@/lib/db';
import { LIBELLE_ETAPE, LIBELLE_STATUT_ETAPE } from '@/lib/parcours/regles';
import { lireParcours } from '@/lib/parcours/service';
import { Pastille } from '@/ui/pastille';
import styles from '../../coquille.module.css';
import parcours from './parcours.module.css';
import { FormulaireEtape } from './formulaire-etape';

const jour = (d: Date | null) => (d ? d.toLocaleDateString('fr-FR', { timeZone: 'UTC' }) : '');
const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : '');

/** Les six étapes du parcours (SPEC 4.8). Le siège qualité, le référent et l'administrateur peuvent les faire avancer. */
export async function ParcoursCertification({
  acteur,
  centre,
}: {
  acteur: Acteur;
  centre: { id: string; regionId: string; type: 'FRANCHISE' | 'SUCCURSALE' };
}) {
  const p = await lireParcours(getDb(), centre.id);
  const editer = peut(acteur, 'PARCOURS_ECRIRE', { centre });
  const courante = p.etapes.find((e) => e.statut === 'EN_COURS');
  return (
    <section aria-labelledby="parcours">
      <h2 id="parcours" className={parcours.h2}>
        Parcours de certification
      </h2>
      <ol className={parcours.liste}>
        {p.etapes.map((e, i) => (
          <li
            key={e.etape}
            className={`${parcours.etape} ${e.statut === 'FAIT' ? parcours.fait : e.statut === 'EN_COURS' ? parcours.encours : ''}`}
          >
            <span className={parcours.pastilleNumero} aria-hidden="true">
              {e.statut === 'FAIT' ? '✓' : i + 1}
            </span>
            <span className="sr-only">Étape {i + 1}</span>
            <strong className={parcours.titre}>{LIBELLE_ETAPE[e.etape]}</strong>
            <span>
              <Pastille
                variante={e.statut === 'FAIT' ? 'ok' : e.statut === 'EN_COURS' ? 'info' : 'neutre'}
              >
                {LIBELLE_STATUT_ETAPE[e.statut]}
              </Pastille>
            </span>
            {e.date ? (
              <small className={parcours.date}>
                {e.statut === 'FAIT' ? 'Le' : 'Prévu le'} {jour(e.date)}
              </small>
            ) : null}
            {editer ? (
              <details className={parcours.modifier}>
                <summary>Mettre à jour</summary>
                <FormulaireEtape
                  centreId={centre.id}
                  etape={e.etape}
                  libelle={LIBELLE_ETAPE[e.etape]}
                  statut={e.statut}
                  date={iso(e.date)}
                />
              </details>
            ) : null}
          </li>
        ))}
      </ol>
      {p.validJusqu ? (
        <p className={styles.note}>
          Certificat valable jusqu’au {jour(p.validJusqu)}. Prochain audit de suivi avant le{' '}
          {jour(p.prochainSuivi)}.
        </p>
      ) : courante ? (
        <p className={styles.note}>Étape en cours : {LIBELLE_ETAPE[courante.etape]}.</p>
      ) : (
        <p className={styles.note}>Le parcours n’a pas encore démarré.</p>
      )}
    </section>
  );
}
