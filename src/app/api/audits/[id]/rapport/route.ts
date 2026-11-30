import { ErreurAudit, deposerRapportAudit } from '@/lib/audits/service';
import { sessionCourante } from '@/lib/auth/session';
import { depsDocuments } from '@/lib/documents/contexte';
import { origineValide, STATUT_HTTP, TAILLE_MAX_REQUETE } from '@/lib/documents/http';
import { ErreurDocument } from '@/lib/documents/service';
import { StockageInactif } from '@/lib/stockage';

export const dynamic = 'force-dynamic';

/** Dépôt direct du rapport d'audit (multipart, un fichier). */
export async function POST(requete: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!origineValide(requete)) return Response.json({ erreur: 'Origine refusée' }, { status: 403 });
  const acteur = await sessionCourante();
  if (!acteur) return Response.json({ erreur: 'Non connecté' }, { status: 401 });
  const taille = Number(requete.headers.get('content-length') ?? '0');
  if (taille > TAILLE_MAX_REQUETE) {
    return Response.json({ erreur: 'Fichier trop volumineux (25 Mo maximum).' }, { status: 413 });
  }
  const { id } = await params;
  let formulaire: FormData;
  try {
    formulaire = await requete.formData();
  } catch {
    return Response.json({ erreur: 'Requête invalide.' }, { status: 400 });
  }
  const fichier = formulaire.get('fichier');
  if (!(fichier instanceof File))
    return Response.json({ erreur: 'Aucun fichier reçu.' }, { status: 400 });
  const titre = formulaire.get('titre');
  try {
    const r = await deposerRapportAudit(await depsDocuments(), acteur, id, {
      nomFichier: fichier.name,
      contenu: Buffer.from(await fichier.arrayBuffer()),
      titre: typeof titre === 'string' ? titre : undefined,
    });
    return Response.json(r, { status: 201 });
  } catch (e) {
    if (e instanceof StockageInactif)
      return Response.json({ erreur: e.message, code: 'STOCKAGE_INACTIF' }, { status: 503 });
    if (e instanceof ErreurAudit) return Response.json({ erreur: e.message }, { status: 404 });
    if (e instanceof ErreurDocument)
      return Response.json({ erreur: e.message, code: e.code }, { status: STATUT_HTTP[e.code] });
    throw e;
  }
}
