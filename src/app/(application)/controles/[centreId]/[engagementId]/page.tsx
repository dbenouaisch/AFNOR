import Link from 'next/link';
import { notFound } from 'next/navigation';
import { exigerDroit } from '@/lib/acces/garde';
import { getDb } from '@/lib/db';
import { listerDocuments } from '@/lib/documents/service';
import { peut } from '@/lib/droits';
import { cleExigence } from '@/lib/referentiel/exigences-complementaires';
import { indicateursExigence } from '@/lib/verifications/indicateurs';
import { ErreurVerification } from '@/lib/verifications/regles';
import { historique, lireRegistre } from '@/lib/verifications/service';
import styles from '../../../coquille.module.css';
import controles from '../../controles.module.css';
import { PastilleStatut } from '../../pastille-statut';
import { Preuve } from '../../preuve';
import {
  type DocumentChoisissable,
  FormulaireAnnulation,
  FormulaireVerification,
} from './formulaire-verification';

export const metadata = { title: 'Vérification d’un engagement' };

const JOUR_MS = 86_400_000;
const jour = (d: Date) => d.toISOString().slice(0, 10);
const date = (d: Date) => d.toLocaleDateString('fr-FR', { timeZone: 'UTC' });
const nom = (u: { prenom: string; nom: string }) => `${u.prenom} ${u.nom}`.trim();

export default async function PageVerification({
  params,
}: {
  params: Promise<{ centreId: string; engagementId: string }>;
}) {
  const { centreId, engagementId } = await params;
  const acteur = await exigerDroit('REGISTRE_LIRE');
  const db = getDb();

  let lignes;
  let entrees;
  try {
    lignes = await lireRegistre(db, acteur, { centreId, engagementId });
    entrees = await historique(db, acteur, centreId, engagementId);
  } catch (e) {
    if (e instanceof ErreurVerification) notFound();
    throw e;
  }
  const ligne = lignes[0];
  const centre = await db.centre.findUnique({ where: { id: centreId } });
  const engagement = await db.engagement.findUnique({ where: { id: engagementId } });
  if (!ligne || !centre || !engagement) notFound();

  const ref = { id: centre.id, regionId: centre.regionId, type: centre.type };
  const peutEcrire = peut(acteur, 'VERIFICATION_ECRIRE', { centre: ref });
  const peutAnnuler = peut(acteur, 'VERIFICATION_ANNULER', { centre: ref });
  // Contexte simple (sans tâche assignée) : un collaborateur, qui ne dépose que pour ses tâches, n'a pas le lien.
  const peutDeposer = peut(acteur, 'FICHIER_DEPOSER', { centre: ref });

  const indicateurs = await indicateursExigence(db, centre.id, cleExigence(engagement.libelle));

  const maintenant = new Date();
  const aujourdhui = jour(maintenant);
  const minimum = jour(new Date(maintenant.getTime() - 30 * JOUR_MS));

  // `listerDocuments` ne rend que les documents que l'acteur peut ouvrir (`canAccessDocument`).
  const documents: DocumentChoisissable[] = [];
  if (peutEcrire) {
    for (const d of await listerDocuments(db, acteur, ref)) {
      const version = d.versions[0];
      if (d.engagementId !== engagementId || d.statut === 'REFUSE' || !version) continue;
      documents.push({
        versionId: version.id,
        libelle: `${d.titre} (v${version.numero})`,
        echeance: d.echeance ? jour(d.echeance) : null,
        echu: d.echeance ? jour(d.echeance) < aujourdhui : false,
      });
    }
  }

  const annuleurs = new Map(
    (
      await db.utilisateur.findMany({
        where: { id: { in: entrees.flatMap((v) => (v.annuleePar ? [v.annuleePar] : [])) } },
        select: { id: true, nom: true, prenom: true },
      })
    ).map((u) => [u.id, nom(u)]),
  );

  return (
    <>
      <header className={styles.entetePage}>
        <h1>{engagement.libelle}</h1>
        <span className={styles.sousTitre}>
          {centre.nom} ·{' '}
          <Link href={`/controles?vue=centre&centre=${centre.id}`}>Retour aux contrôles</Link>
        </span>
      </header>

      <section aria-label="Statut courant">
        <h2>Statut courant</h2>
        <p>
          <PastilleStatut statut={ligne.statut} />
          {ligne.derniere
            ? ` Vérifié le ${date(ligne.derniere.verifieLe)} · échéance le ${date(ligne.derniere.echeance)}`
            : ''}
        </p>
      </section>
      {indicateurs.length ? (
        <section aria-label="Ce que disent les données">
          <h2>Ce que disent les données</h2>
          <ul className={controles.indicateurs}>
            {indicateurs.map((ind) => (
              <li key={ind.libelle} className={ind.ecart ? controles.indicateurEcart : undefined}>
                <span>{ind.libelle}</span>
                <strong>{ind.valeur}</strong>
                <small>{ind.detail}</small>
              </li>
            ))}
          </ul>
          <p className={styles.note}>
            Calculé à partir des données saisies dans l’application. Ce chiffre éclaire la
            vérification mais ne change pas son statut.
          </p>
        </section>
      ) : null}

      {peutEcrire && ligne.statut !== 'NON_APPLICABLE' ? (
        <section aria-label="Nouvelle vérification">
          <h2>Enregistrer une vérification</h2>
          <FormulaireVerification
            centreId={centre.id}
            engagementId={engagement.id}
            documents={documents}
            peutDeposer={peutDeposer}
            dureeValiditeMois={engagement.dureeValiditeMois}
            aujourdhui={aujourdhui}
            minimum={minimum}
          />
        </section>
      ) : null}

      <section aria-label="Historique">
        <h2>Historique</h2>
        {entrees.length === 0 ? (
          <p className={styles.note}>Aucune vérification enregistrée.</p>
        ) : (
          <ul>
            {entrees.map((v) => (
              <li key={v.id}>
                <div className={v.annuleeLe ? controles.annulee : undefined}>
                  {date(v.verifieLe)} · {nom(v.verificateur)} · échéance {date(v.echeance)} ·{' '}
                  <Preuve sansPreuve={v.sansPreuve} preuve={v.preuve} avecVersion />
                  {v.commentaire ? ` · ${v.commentaire}` : ''}
                </div>
                {v.annuleeLe ? (
                  <p className={styles.note}>
                    Annulée le {date(v.annuleeLe)}
                    {v.annuleePar
                      ? ` par ${annuleurs.get(v.annuleePar) ?? 'un utilisateur'}`
                      : ''}{' '}
                    : {v.motifAnnulation}
                  </p>
                ) : peutAnnuler ? (
                  <FormulaireAnnulation
                    verificationId={v.id}
                    centreId={centre.id}
                    engagementId={engagement.id}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
