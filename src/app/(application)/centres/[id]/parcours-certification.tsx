import { peut } from '@/lib/droits';
import type { Acteur } from '@/lib/droits';
import { getDb } from '@/lib/db';
import { LIBELLE_ETAPE, LIBELLE_STATUT_ETAPE } from '@/lib/parcours/regles';
import { lireParcours } from '@/lib/parcours/service';
import { Pastille } from '@/ui/pastille';
import styles from '../../coquille.module.css';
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
      <h2 id="parcours">Parcours de certification</h2>
      <ol
        style={{
          listStyle: 'none',
          margin: 0,
          padding: 0,
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
          gap: 8,
        }}
      >
        {p.etapes.map((e, i) => (
          <li key={e.etape} className={styles.carte} style={{ minWidth: 0 }}>
            <small>Étape {i + 1}</small>
            <strong>{LIBELLE_ETAPE[e.etape]}</strong>
            <Pastille
              variante={e.statut === 'FAIT' ? 'ok' : e.statut === 'EN_COURS' ? 'info' : 'neutre'}
            >
              {LIBELLE_STATUT_ETAPE[e.statut]}
            </Pastille>
            {e.date ? (
              <small>
                {e.statut === 'FAIT' ? 'Le' : 'Prévu le'} {jour(e.date)}
              </small>
            ) : null}
            {editer ? (
              <FormulaireEtape
                centreId={centre.id}
                etape={e.etape}
                libelle={LIBELLE_ETAPE[e.etape]}
                statut={e.statut}
                date={iso(e.date)}
              />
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
