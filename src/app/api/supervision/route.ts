import { getDb } from '@/lib/db';
import { etatSupervision, jetonValide } from '@/lib/supervision';

export const dynamic = 'force-dynamic';

/**
 * Sonde de supervision détaillée : `Authorization: Bearer <SUPERVISION_JETON>`. Sans la variable, la route n'existe pas.
 * Répond 503 quand un traitement de nuit est en panne, pour que l'outil de supervision alerte.
 */
export async function GET(requete: Request) {
  const attendu = process.env.SUPERVISION_JETON;
  if (!attendu) return new Response('Not found', { status: 404 });
  const fourni = requete.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null;
  if (!jetonValide(fourni, attendu)) return new Response('Unauthorized', { status: 401 });
  const etat = await etatSupervision(getDb());
  return Response.json(etat, {
    status: etat.statut === 'ok' ? 200 : 503,
    headers: { 'Cache-Control': 'no-store' },
  });
}
