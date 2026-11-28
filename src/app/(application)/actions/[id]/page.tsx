import Link from 'next/link';
import { notFound } from 'next/navigation';
import { exigerSession } from '@/lib/acces/garde';
import { estEnRetard, LIBELLE_STATUT_ACTION, LIBELLE_TYPE_ACTION } from '@/lib/actions/regles';
import { lireAction, peutRemplir } from '@/lib/actions/service';
import { getDb } from '@/lib/db';
import { peut } from '@/lib/droits';
import { Pastille } from '@/ui/pastille';
import styles from '../../coquille.module.css';
import { canAccessDocument } from '@/lib/documents/droits';
import { BoutonAction, DepotPreuve, FormulaireReouverture, FormulaireSeance } from '../formulaires';

export const metadata = { title: 'Action · Idéal Audition Qualité' };

export default async function PageAction({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const acteur = await exigerSession();
  const a = await lireAction(getDb(), acteur, id);
  if (!a) notFound();
  const date = (d: Date) => d.toLocaleDateString('fr-FR', { timeZone: 'UTC' });
  const actif = a.statut === 'OUVERTE' || a.statut === 'EN_COURS';
  const remplit = peutRemplir(acteur, a) && actif;
  const siege = !!acteur.roleGlobal && peut(acteur, 'ACTION_ECRIRE');
  // Une section par séance existante (3, 6 ou 12 mois) ; à défaut, la séance à 6 mois du dossier.
  const ORDRE = { M3: 0, M6: 1, M12: 2 } as const;
  type Ligne = {
    d: (typeof a.dossiers)[number];
    type: 'M3' | 'M6' | 'M12';
    s: (typeof a.seances)[number] | undefined;
  };
  const lignes = a.dossiers.flatMap((d): Ligne[] => {
    const siennes = a.seances
      .filter((s) => s.dossierId === d.dossierId)
      .sort((x, y) => ORDRE[x.type as keyof typeof ORDRE] - ORDRE[y.type as keyof typeof ORDRE]);
    return siennes.length > 0
      ? siennes.map((s) => ({ d, type: s.type as 'M3' | 'M6' | 'M12', s }))
      : [{ d, type: 'M6', s: undefined }];
  });
  // Seules les preuves que l'acteur a le droit de lire sont listées (titre seulement).
  const preuves = a.preuves.filter((p) =>
    canAccessDocument(acteur, {
      centre: a.centre,
      visibilite: p.visibilite,
      deposePar: p.deposePar,
    }),
  );
  const avecSeances = a.type === 'CONTROLE_EFFICACITE' && a.dossiers.length > 0;

  return (
    <>
      <header className={styles.entetePage}>
        <h1>{a.titre}</h1>
        <span className={styles.sousTitre}>
          {a.centre.nom} · {LIBELLE_TYPE_ACTION[a.type]} · échéance {date(a.echeance)}{' '}
          <Pastille variante="info">{LIBELLE_STATUT_ACTION[a.statut]}</Pastille>{' '}
          {estEnRetard(a, new Date()) ? <Pastille variante="danger">En retard</Pastille> : null}
        </span>
      </header>
      <p>
        <Link href="/actions">Retour aux actions</Link>
      </p>
      {a.pourquoi ? (
        <p className={styles.note}>
          <strong>Pourquoi on vous le demande :</strong> {a.pourquoi}
        </p>
      ) : null}
      {a.responsable ? (
        <p>
          Responsable : {a.responsable.prenom} {a.responsable.nom}
        </p>
      ) : null}
      {a.motifReouverture && a.statut === 'OUVERTE' ? (
        <p className={styles.note}>Rouverte : {a.motifReouverture}</p>
      ) : null}

      {avecSeances ? (
        <>
          <h2>Séances de contrôle ({a.dossiers.length} dossier(s))</h2>
          <p className={styles.note}>
            Ne saisissez jamais de nom de patient : seul le code du dossier est utilisé.
          </p>
          {lignes.map(({ d, type, s }) => {
            return (
              <FormulaireSeance
                key={`${d.dossierId}-${type}`}
                type={type}
                actionId={a.id}
                dossierId={d.dossierId}
                code={d.dossier.code}
                modifiable={remplit}
                initial={{
                  realisee: s ? s.statut !== 'NON_REALISEE' : true,
                  dateRealisee: s?.dateRealisee?.toISOString().slice(0, 10) ?? '',
                  evolution: s?.evolution ?? '',
                  satisfaction: s?.satisfaction ?? '',
                  note: s?.note ?? '',
                  confirme: s?.confirmeSansNomPatient ?? false,
                }}
              />
            );
          })}
        </>
      ) : null}

      <h2>Preuves jointes</h2>
      {preuves.length === 0 ? (
        <p className={styles.note}>Aucune preuve jointe pour le moment.</p>
      ) : (
        <ul>
          {preuves.map((p) => (
            <li key={p.id}>
              {p.titre} · déposée le {date(p.createdAt)}
            </li>
          ))}
        </ul>
      )}
      {remplit ? (
        <>
          <p className={styles.note}>
            Sans nom de patient, ni dans le titre ni dans le nom du fichier.
          </p>
          <DepotPreuve actionId={a.id} centreId={a.centre.id} />
        </>
      ) : null}

      {remplit ? <BoutonAction id={a.id} libelle="Valider l’action" type="valider" /> : null}
      {siege && actif ? <BoutonAction id={a.id} libelle="Annuler l’action" type="annuler" /> : null}
      {peut(acteur, 'ACTION_ROUVRIR') && a.statut === 'CLOTUREE' ? (
        <FormulaireReouverture id={a.id} />
      ) : null}
    </>
  );
}
