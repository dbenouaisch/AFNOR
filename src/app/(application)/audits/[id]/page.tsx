import Link from 'next/link';
import { notFound } from 'next/navigation';
import { exigerSession } from '@/lib/acces/garde';
import { LIBELLE_CONSTAT, LIBELLE_STATUT_AUDIT } from '@/lib/audits/regles';
import { lireAudit } from '@/lib/audits/service';
import { getDb } from '@/lib/db';
import { peut } from '@/lib/droits';
import { Pastille, type VariantePastille } from '@/ui/pastille';
import styles from '../../coquille.module.css';
import { annuler, cloturer, ouvrir } from '../actions';
import { DepotRapport, FormulaireNote, FormulairePoint, FormulaireRapport } from './formulaires';

export const metadata = { title: 'Audit · Idéal Audition Qualité' };

const VARIANTE: Record<string, VariantePastille> = {
  CONFORME: 'ok',
  A_SURVEILLER: 'attention',
  ECART: 'danger',
  A_TRAITER: 'neutre',
};

export default async function PageAudit({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const acteur = await exigerSession();
  const db = getDb();
  const vue = await lireAudit(db, acteur, id);
  if (!vue) notFound();
  const { audit, notes, constats } = vue;
  const date = (d: Date) => d.toLocaleDateString('fr-FR', { timeZone: 'UTC' });
  const estControleur = peut(acteur, 'AUDIT_MENER') && audit.controleurId === acteur.id;
  const peutPlanifier = peut(acteur, 'AUDIT_PLANIFIER');
  const peutRapport =
    (estControleur || peutPlanifier) && ['EN_COURS', 'CLOTURE'].includes(audit.statut);
  const documentsCentre = peutRapport
    ? await db.document.findMany({
        where: { centreId: audit.centre.id, supprimeLe: null },
        orderBy: { updatedAt: 'desc' },
        select: { id: true, titre: true },
      })
    : [];
  const rapport =
    audit.rapportDocumentId && acteur.roleGlobal
      ? await db.document.findUnique({
          where: { id: audit.rapportDocumentId },
          select: { titre: true },
        })
      : null;
  const modifiable = estControleur && audit.statut === 'EN_COURS';

  const parEngagement = new Map<
    string,
    { libelle: string; ordre: number; points: (typeof constats)[number][] }
  >();
  for (const c of constats) {
    const e = c.pointAudit.engagement;
    const g = parEngagement.get(e.id) ?? { libelle: e.libelle, ordre: e.ordre, points: [] };
    g.points.push(c);
    parEngagement.set(e.id, g);
  }
  const groupes = [...parEngagement.entries()].sort((a, b) => a[1].ordre - b[1].ordre);
  const traites = groupes.filter(([, g]) => g.points.every((p) => p.statut !== 'A_TRAITER')).length;
  const pointsOrdonnes = groupes.flatMap(([, g]) =>
    [...g.points]
      .sort((a, b) => a.pointAudit.ordre - b.pointAudit.ordre)
      .map((c) => c.pointAuditId),
  );
  const nomEngagement = new Map(groupes.map(([i, g]) => [i, g.libelle]));

  return (
    <>
      <header className={styles.entetePage}>
        <h1>
          Audit du {date(audit.dateAudit)} · {audit.centre.nom}
        </h1>
        <span className={styles.sousTitre}>
          {audit.type === 'CIBLE' ? 'Audit ciblé' : 'Audit programmé'} · contrôleur{' '}
          {audit.controleur.prenom} {audit.controleur.nom}{' '}
          <Pastille variante="info">{LIBELLE_STATUT_AUDIT[audit.statut]}</Pastille>
        </span>
      </header>
      <p>
        <Link href="/audits">Retour aux audits</Link>
      </p>

      {estControleur && audit.statut === 'PLANIFIE' ? (
        <form action={ouvrir.bind(null, audit.id)}>
          <p className={styles.note}>
            Ouvrir l’audit vous donne accès aux fichiers du centre jusqu’à la clôture.
          </p>
          <button type="submit" className={styles.bouton}>
            Ouvrir l’audit
          </button>
        </form>
      ) : null}
      {peutPlanifier && audit.statut === 'PLANIFIE' ? (
        <form action={annuler.bind(null, audit.id)}>
          <button type="submit" className={styles.boutonSecondaire}>
            Annuler l’audit
          </button>
        </form>
      ) : null}
      {estControleur && audit.statut === 'EN_COURS' ? (
        <form action={cloturer.bind(null, audit.id)}>
          <p className={styles.note}>Clôturer ferme votre accès aux fichiers du centre.</p>
          <button type="submit" className={styles.bouton}>
            Clôturer l’audit
          </button>
        </form>
      ) : null}

      {groupes.length > 0 ? (
        <>
          <h2>
            Engagements · {traites} sur {groupes.length} traités
          </h2>
          {groupes.map(([engId, g]) => (
            <section key={engId} aria-label={g.libelle}>
              <h3>{g.libelle}</h3>
              {g.points
                .sort((a, b) => a.pointAudit.ordre - b.pointAudit.ordre)
                .map((c) => (
                  <div key={c.id} id={`point-${c.pointAuditId}`}>
                    <p>
                      <Pastille variante={VARIANTE[c.statut] ?? 'neutre'}>
                        {LIBELLE_CONSTAT[c.statut]}
                      </Pastille>{' '}
                      {c.preRempliPar ? <small>Pré-rempli : {c.preRempliPar}</small> : null}
                    </p>
                    <FormulairePoint
                      auditId={audit.id}
                      pointId={c.pointAuditId}
                      libelle={c.pointAudit.libelle}
                      statut={c.statut}
                      tacheLibelle={c.tacheLibelle ?? ''}
                      tacheEcheance={c.tacheEcheance?.toISOString().slice(0, 10) ?? ''}
                      modifiable={modifiable}
                      suivantId={
                        pointsOrdonnes[pointsOrdonnes.indexOf(c.pointAuditId) + 1]
                          ? `point-${pointsOrdonnes[pointsOrdonnes.indexOf(c.pointAuditId) + 1]}`
                          : undefined
                      }
                    />
                  </div>
                ))}
              {modifiable ? (
                <FormulaireNote auditId={audit.id} engagementId={engId} libelle={g.libelle} />
              ) : null}
            </section>
          ))}
        </>
      ) : null}

      <h2>Rapport d’audit</h2>
      {rapport ? (
        <p>
          Rapport rattaché : <strong>{rapport.titre}</strong>
        </p>
      ) : (
        <p className={styles.note}>Aucun rapport rattaché.</p>
      )}
      {peutRapport ? (
        <>
          <h3>Déposer le rapport</h3>
          <p className={styles.note}>
            Sans nom de patient. Le centre pourra consulter ce document dans ses fichiers.
          </p>
          <DepotRapport auditId={audit.id} />
        </>
      ) : null}
      {peutRapport && documentsCentre.length > 0 ? (
        <h3>Ou rattacher un document déjà déposé</h3>
      ) : null}
      {peutRapport && documentsCentre.length > 0 ? (
        <FormulaireRapport auditId={audit.id} documents={documentsCentre} />
      ) : null}

      <h2>{constats.length > 0 ? 'Notes de cet audit' : 'Points à corriger'}</h2>
      {notes.length === 0 ? (
        <p className={styles.note}>Aucune note.</p>
      ) : (
        <ul>
          {notes.map((n) => (
            <li key={n.id}>
              {n.texte}{' '}
              <small>
                {nomEngagement.get(n.engagementId) ?? ''} ·{' '}
                {n.visibilite === 'PARTAGEE' ? 'Partagée avec le centre' : 'Privée qualité'}
              </small>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
