import { sessionCourante } from '@/lib/auth/session';
import { depsDocuments } from '@/lib/documents/contexte';
import { origineValide, STATUT_HTTP, TAILLE_MAX_REQUETE } from '@/lib/documents/http';
import { deposerDocument, ErreurDocument } from '@/lib/documents/service';
import { StockageInactif } from '@/lib/stockage';

export const dynamic = 'force-dynamic';

const champ = (f: FormData, nom: string) => {
  const v = f.get(nom);
  return typeof v === 'string' && v !== '' ? v : undefined;
};

/** Dépôt d'un fichier (multipart) : un fichier par requête, pour une barre de progression par fichier. */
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

  try {
    const r = await deposerDocument(await depsDocuments(), acteur, {
      centreId: id,
      nomFichier: fichier.name,
      contenu: Buffer.from(await fichier.arrayBuffer()),
      titre: champ(formulaire, 'titre'),
      engagementId: champ(formulaire, 'engagementId'),
      echeance: champ(formulaire, 'echeance'),
      documentId: champ(formulaire, 'documentId'),
      actionId: champ(formulaire, 'actionId'),
      visibilite: champ(formulaire, 'visibilite') === 'PRIVE_QUALITE' ? 'PRIVE_QUALITE' : 'CENTRE',
    });
    return Response.json(r, { status: 201 });
  } catch (e) {
    if (e instanceof StockageInactif)
      return Response.json({ erreur: e.message, code: 'STOCKAGE_INACTIF' }, { status: 503 });
    if (e instanceof ErreurDocument)
      return Response.json({ erreur: e.message, code: e.code }, { status: STATUT_HTTP[e.code] });
    throw e;
  }
}
