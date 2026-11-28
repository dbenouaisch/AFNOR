// Détection du format sur le contenu (SPEC 6.4) : l'extension annoncée doit correspondre à ce que le fichier est vraiment.

export const TAILLE_MAX_PREUVE = 25 * 1024 * 1024;

export interface FormatDetecte {
  typeMime: string;
  extension: string;
}

const octets = (b: Buffer, ...v: number[]) => v.every((x, i) => b[i] === x);

export function estTexteUtf8(b: Buffer): boolean {
  if (b.includes(0)) return false;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(b);
    return true;
  } catch {
    return false;
  }
}

/** Un fichier Office est une archive ZIP dont le contenu nomme `word/` (docx) ou `xl/` (xlsx). */
function formatOffice(b: Buffer): FormatDetecte | null {
  const t = b.toString('latin1');
  if (t.includes('word/document.xml')) {
    return {
      typeMime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      extension: 'docx',
    };
  }
  if (t.includes('xl/workbook.xml')) {
    return {
      typeMime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      extension: 'xlsx',
    };
  }
  return null;
}

export function extensionDe(nom: string): string {
  const i = nom.lastIndexOf('.');
  return i < 0 ? '' : nom.slice(i + 1).toLowerCase();
}

/** Renvoie le format réel d'un fichier de preuve, ou `null` s'il n'est pas dans la liste blanche. */
export function detecterFormatPreuve(contenu: Buffer, nomFichier: string): FormatDetecte | null {
  const ext = extensionDe(nomFichier);
  let reel: FormatDetecte | null = null;
  if (contenu.subarray(0, 5).toString('latin1') === '%PDF-')
    reel = { typeMime: 'application/pdf', extension: 'pdf' };
  else if (octets(contenu, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))
    reel = { typeMime: 'image/png', extension: 'png' };
  else if (octets(contenu, 0xff, 0xd8, 0xff))
    reel = { typeMime: 'image/jpeg', extension: ext === 'jpeg' ? 'jpeg' : 'jpg' };
  else if (octets(contenu, 0x50, 0x4b, 0x03, 0x04)) reel = formatOffice(contenu);
  else if (ext === 'csv' && estTexteUtf8(contenu))
    reel = { typeMime: 'text/csv', extension: 'csv' };
  if (!reel || reel.extension !== ext) return null;
  return reel;
}
