import Link from 'next/link';
import { notFound } from 'next/navigation';
import { exigerSession } from '@/lib/acces/garde';
import { estEnRetard, LIBELLE_STATUT_ACTION, LIBELLE_TYPE_ACTION } from '@/lib/actions/regles';
import { lireAction, peutRemplir } from '@/lib/actions/service';
import { getDb } from '@/lib/db';
import { peut } from '@/lib/droits';
import { Pastille } from '@/ui/pastille';
import styles from '../../coquille.module.css';
import { BoutonAction, FormulaireReouverture, FormulaireSeance } from '../formulaires';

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
  const seanceDe = new Map(a.seances.filter((s) => s.type === 'M6').map((s) => [s.dossierId, s]));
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
          {a.dossiers.map((d) => {
            const s = seanceDe.get(d.dossierId);
            return (
              <FormulaireSeance
                key={d.dossierId}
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

      {remplit ? <BoutonAction id={a.id} libelle="Valider l’action" type="valider" /> : null}
      {siege && actif ? <BoutonAction id={a.id} libelle="Annuler l’action" type="annuler" /> : null}
      {peut(acteur, 'ACTION_ROUVRIR') && a.statut === 'CLOTUREE' ? (
        <FormulaireReouverture id={a.id} />
      ) : null}
    </>
  );
}
