import { garderApi } from '@/lib/acces/garde';
import { origineValide, TAILLE_MAX_REQUETE } from '@/lib/documents/http';
import { depsImports } from '@/lib/imports/contexte';
import { deposerImport, ErreurImport, STATUT_HTTP_IMPORT } from '@/lib/imports/service';
import { StockageInactif } from '@/lib/stockage';

export const dynamic = 'force-dynamic';

const champ = (f: FormData, nom: string) => {
  const v = f.get(nom);
  return typeof v === 'string' ? v : '';
};

/** Dépôt manuel d'un export (multipart) : un fichier par requête. Réservé au siège qualité et à l'administrateur. */
export async function POST(requete: Request) {
  if (!origineValide(requete)) return Response.json({ erreur: 'Origine refusée' }, { status: 403 });
  const garde = await garderApi('IMPORTS_DEPOT_MANUEL');
  if ('reponse' in garde) return garde.reponse;
  const taille = Number(requete.headers.get('content-length') ?? '0');
  if (taille > TAILLE_MAX_REQUETE) {
    return Response.json({ erreur: 'Fichier trop volumineux (25 Mo maximum).' }, { status: 413 });
  }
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
    const r = await deposerImport(await depsImports(), garde.acteur, {
      source: champ(formulaire, 'source'),
      centreId: champ(formulaire, 'centreId'),
      periode: champ(formulaire, 'periode'),
      nomFichier: fichier.name,
      contenu: Buffer.from(await fichier.arrayBuffer()),
    });
    return Response.json(r, { status: 201 });
  } catch (e) {
    if (e instanceof StockageInactif)
      return Response.json({ erreur: e.message, code: 'STOCKAGE_INACTIF' }, { status: 503 });
    if (e instanceof ErreurImport)
      return Response.json(
        { erreur: e.message, code: e.code },
        { status: STATUT_HTTP_IMPORT[e.code] },
      );
    throw e;
  }
}
