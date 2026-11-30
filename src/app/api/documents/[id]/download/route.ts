import { Readable } from 'node:stream';
import { sessionCourante } from '@/lib/auth/session';
import { depsDocuments } from '@/lib/documents/contexte';
import { enTetesLecture } from '@/lib/documents/http';
import { ouvrirDocument } from '@/lib/documents/service';

export const dynamic = 'force-dynamic';

export async function GET(requete: Request, { params }: { params: Promise<{ id: string }> }) {
  const acteur = await sessionCourante();
  if (!acteur) return Response.json({ erreur: 'Non connecté' }, { status: 401 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id))
    return Response.json({ erreur: 'Introuvable' }, { status: 404 });
  const v = new URL(requete.url).searchParams.get('v');
  const version = v && /^\d{1,4}$/.test(v) ? Number(v) : undefined;

  const doc = await ouvrirDocument(await depsDocuments(), acteur, id, 'TELECHARGER', version);
  // Document inconnu et document interdit : même réponse.
  if (!doc) return Response.json({ erreur: 'Introuvable' }, { status: 404 });
  return new Response(Readable.toWeb(doc.stream) as ReadableStream, {
    headers: enTetesLecture('download', doc.nomFichier, doc.typeMime, doc.taille),
  });
}
