import { ajouterJours } from '../scores/calcul';

// LECTEUR PROVISOIRE des exports Cosium et Wizzville (ADR 0007). Les vrais exports n'ont pas encore été
// fournis : ce format est un FORMAT D'ÉCHANGE défini par le projet, pas celui des logiciels. Quand des
// exemples réels arriveront, seul ce fichier sera remplacé ; contrôles, statuts, pseudonymisation et mesures
// restent. Une ligne = un dossier, un jour, une règle, un résultat (1 = conforme, 0 = non conforme).
//
//   ref_dossier;date;regle;resultat
//   A12345;2026-11-27;OTOSCOPIE;1
//
// Le fichier est « à liste blanche » : toute autre colonne (nom, prénom, naissance, adresse…) fait rejeter
// tout le fichier. Les messages ne reprennent JAMAIS le contenu d'une ligne (qui pourrait être un nom).

export const COLONNES_ATTENDUES = ['ref_dossier', 'date', 'regle', 'resultat'] as const;
export const LIGNES_MAX = 200_000;
/** Un export couvre au plus ce nombre de jours avant la période. */
export const JOURS_MAX_AVANT_PERIODE = 92;
const ERREURS_CONSERVEES = 20;

export type CodeRejet =
  | 'COLONNE_IDENTIFIANTE'
  | 'COLONNES'
  | 'IDENTITE_DANS_DONNEES'
  | 'LIGNES_INVALIDES'
  | 'VIDE'
  | 'TROP_DE_LIGNES';

export interface LigneLue {
  ref: string;
  jour: Date;
  code: string;
  conforme: boolean;
}

export interface ErreurLigne {
  /** Numéro de ligne dans le fichier (l'en-tête est la ligne 1). */
  ligne: number;
  motif: string;
}

export type ResultatLecture =
  | { ok: true; lignes: LigneLue[] }
  | { ok: false; code: CodeRejet; message: string; erreurs: ErreurLigne[] };

const COLONNE_IDENTIFIANTE =
  /nom|prenom|naissance|adresse|tel|phone|mail|secu|nir|patient|civilite|postal|ville|assure/;
const EMAIL = /@/;
const TELEPHONE = /^\+?[\d .\-/]{9,}$/;
const NIR = /^[12]\d{12,14}$/;
const REFERENCE = /^[A-Za-z0-9_-]{3,40}$/;

/** Une référence de dossier a des chiffres et ne ressemble ni à un nom, ni à un e-mail, ni à un numéro de téléphone ou de sécurité sociale. */
function motifReferenceInvalide(ref: string): 'IDENTITE' | 'FORMAT' | null {
  const compact = ref.replace(/[ .\-/]/g, '');
  if (EMAIL.test(ref) || TELEPHONE.test(ref) || NIR.test(compact)) return 'IDENTITE';
  if (!REFERENCE.test(ref) || !/\d/.test(ref)) return 'FORMAT';
  return null;
}

function lireJour(texte: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texte)) return null;
  const d = new Date(`${texte}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== texte ? null : d;
}

export interface ContexteLecture {
  periode: Date;
  /** Codes de règles que cette source a le droit de renseigner. */
  codesAutorises: ReadonlySet<string>;
}

export function lireExport(contenu: Buffer, ctx: ContexteLecture): ResultatLecture {
  const texte = new TextDecoder('utf-8').decode(contenu).replace(/^﻿/, '');
  const lignes = texte.split(/\r?\n/);
  while (lignes.length > 0 && lignes[lignes.length - 1]!.trim() === '') lignes.pop();
  if (lignes.length === 0) {
    return { ok: false, code: 'VIDE', message: 'Le fichier est vide.', erreurs: [] };
  }
  if (lignes.length - 1 > LIGNES_MAX) {
    return {
      ok: false,
      code: 'TROP_DE_LIGNES',
      message: `Le fichier dépasse ${LIGNES_MAX.toLocaleString('fr-FR')} lignes.`,
      erreurs: [],
    };
  }

  const entetes = lignes[0]!.split(';').map((c) => c.trim().toLowerCase());
  if (entetes.some((c) => COLONNE_IDENTIFIANTE.test(c))) {
    return {
      ok: false,
      code: 'COLONNE_IDENTIFIANTE',
      message:
        'Le fichier contient une colonne qui semble identifier un patient. Retirez-la avant le dépôt : aucun nom ne doit transiter par l’application.',
      erreurs: [],
    };
  }
  if (entetes.join(';') !== COLONNES_ATTENDUES.join(';')) {
    return {
      ok: false,
      code: 'COLONNES',
      message: `Colonnes attendues, dans cet ordre : ${COLONNES_ATTENDUES.join(' ; ')}.`,
      erreurs: [],
    };
  }

  const debut = ajouterJours(ctx.periode, -JOURS_MAX_AVANT_PERIODE);
  const lues = new Map<string, LigneLue>();
  const erreurs: ErreurLigne[] = [];
  let invalides = 0;
  const signaler = (ligne: number, motif: string) => {
    invalides++;
    if (erreurs.length < ERREURS_CONSERVEES) erreurs.push({ ligne, motif });
  };

  for (let i = 1; i < lignes.length; i++) {
    const brut = lignes[i]!;
    if (brut.trim() === '') continue;
    const n = i + 1;
    const cellules = brut.split(';').map((c) => c.trim());
    if (cellules.length !== 4) {
      signaler(n, 'Nombre de colonnes incorrect.');
      continue;
    }
    const [ref, date, code, resultat] = cellules as [string, string, string, string];
    const probleme = motifReferenceInvalide(ref);
    if (probleme === 'IDENTITE') {
      // Une seule suffit : on arrête et on ne garde rien.
      return {
        ok: false,
        code: 'IDENTITE_DANS_DONNEES',
        message: `La ligne ${n} contient une valeur qui ressemble à une donnée d’identité (e-mail, téléphone, numéro de sécurité sociale). Fichier refusé.`,
        erreurs: [],
      };
    }
    if (probleme) {
      signaler(n, 'Référence de dossier invalide (chiffres attendus, sans espaces).');
      continue;
    }
    const jour = lireJour(date);
    if (!jour) {
      signaler(n, 'Date invalide (format AAAA-MM-JJ attendu).');
      continue;
    }
    if (jour > ctx.periode || jour < debut) {
      signaler(n, 'Date hors de la période déclarée.');
      continue;
    }
    if (!ctx.codesAutorises.has(code)) {
      signaler(n, 'Règle inconnue ou non fournie par ce logiciel.');
      continue;
    }
    if (resultat !== '0' && resultat !== '1') {
      signaler(n, 'Résultat invalide (0 ou 1 attendu).');
      continue;
    }
    // Même dossier, même jour, même règle : la dernière ligne l'emporte.
    lues.set(`${ref}|${date}|${code}`, { ref, jour, code, conforme: resultat === '1' });
  }

  if (invalides > 0) {
    return {
      ok: false,
      code: 'LIGNES_INVALIDES',
      message: `${invalides} ligne${invalides > 1 ? 's' : ''} invalide${invalides > 1 ? 's' : ''} sur ${lignes.length - 1}. Corrigez le fichier puis déposez-le de nouveau.`,
      erreurs,
    };
  }
  if (lues.size === 0) {
    return {
      ok: false,
      code: 'VIDE',
      message: 'Le fichier ne contient aucune ligne de données.',
      erreurs: [],
    };
  }
  return { ok: true, lignes: [...lues.values()] };
}

/** Agrège en comptages par règle et par jour : c'est tout ce que la base garde (jamais de ligne de patient). */
export function agreger(lignes: readonly LigneLue[]) {
  const m = new Map<
    string,
    { code: string; jour: Date; numerateur: number; denominateur: number }
  >();
  for (const l of lignes) {
    const cle = `${l.code}|${l.jour.getTime()}`;
    const a = m.get(cle) ?? { code: l.code, jour: l.jour, numerateur: 0, denominateur: 0 };
    a.denominateur++;
    if (l.conforme) a.numerateur++;
    m.set(cle, a);
  }
  return [...m.values()];
}
