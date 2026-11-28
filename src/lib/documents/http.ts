import type { CodeErreurDocument } from './service';

export const STATUT_HTTP: Record<CodeErreurDocument, number> = {
  INTROUVABLE: 404,
  DROIT_REFUSE: 403,
  DONNEES_INVALIDES: 400,
  FORMAT_REFUSE: 415,
  TROP_VOLUMINEUX: 413,
  VIRUS: 422,
  TRANSITION_INTERDITE: 409,
};

/** Nom de fichier sûr pour l'en-tête : version ASCII, plus la forme encodée UTF-8 (RFC 5987). */
function contenuDisposition(type: 'inline' | 'attachment', nom: string): string {
  const ascii = nom.replace(/[^\x20-\x7e]/g, '_').replace(/["\;]/g, '_');
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nom)}`;
}

/**
 * En-têtes de lecture (SPEC 6.5). `nosniff` et `CSP: sandbox` empêchent un fichier ouvert dans le navigateur
 * d'exécuter du script avec les droits de l'application ; `no-store` évite tout cache d'un document.
 */
export function enTetesLecture(
  mode: 'view' | 'download',
  nom: string,
  typeMime: string,
  taille: number,
): Headers {
  return new Headers({
    'Content-Type': typeMime,
    'Content-Length': String(taille),
    'Content-Disposition': contenuDisposition(mode === 'view' ? 'inline' : 'attachment', nom),
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': 'sandbox',
    'Cache-Control': 'private, no-store',
  });
}

/** Une requête qui modifie des données doit venir de notre propre origine (en plus du cookie SameSite=Lax). */
export function origineValide(requete: Request): boolean {
  const origine = requete.headers.get('origin');
  if (!origine) return true; // appel hors navigateur : le cookie de session reste exigé
  const hote = requete.headers.get('x-forwarded-host') ?? requete.headers.get('host');
  try {
    return new URL(origine).host === hote;
  } catch {
    return false;
  }
}

export const TAILLE_MAX_REQUETE = 26 * 1024 * 1024;
