import { describe, expect, it } from 'vitest';
import type { Acteur, CentreRef } from '../droits';
import { AntivirusSimule, CHAINE_EICAR } from './antivirus';
import { canAccessDocument, contexteOuverture, type Visibilite } from './droits';
import { detecterFormatPreuve } from './format';
import {
  aRenouveler,
  apresEnvoiAuSiege,
  apresNouvelleVersion,
  apresRefus,
  apresValidation,
  TransitionInterdite,
} from './statuts';

const centre: CentreRef = { id: 'c1', regionId: 'r1', type: 'SUCCURSALE' };
const autreCentre: CentreRef = { id: 'c2', regionId: 'r2', type: 'FRANCHISE' };
const base = { actif: true, affectations: [] as Acteur['affectations'] };

const acteurs: Record<string, Acteur> = {
  gerant: { ...base, id: 'g', affectations: [{ centreId: 'c1', role: 'GERANT' }] },
  responsable: { ...base, id: 'r', affectations: [{ centreId: 'c1', role: 'RESPONSABLE' }] },
  collabAuteur: {
    ...base,
    id: 'u-auteur',
    affectations: [{ centreId: 'c1', role: 'COLLABORATEUR' }],
  },
  collabAutre: {
    ...base,
    id: 'u-autre',
    affectations: [{ centreId: 'c1', role: 'COLLABORATEUR' }],
  },
  gerantAilleurs: { ...base, id: 'ga', affectations: [{ centreId: 'c2', role: 'GERANT' }] },
  siege: { ...base, id: 's', roleGlobal: 'SIEGE_QUALITE' },
  referent: { ...base, id: 'rf', roleGlobal: 'REFERENT_QUALITE' },
  controleur: { ...base, id: 'ct', roleGlobal: 'CONTROLEUR' },
  directeurRegion: { ...base, id: 'd1', roleGlobal: 'DIRECTEUR_REGIONAL', regionId: 'r1' },
  directeurAutre: { ...base, id: 'd2', roleGlobal: 'DIRECTEUR_REGIONAL', regionId: 'r2' },
  admin: { ...base, id: 'a', roleGlobal: 'ADMIN' },
  desactive: { ...base, id: 'x', actif: false, roleGlobal: 'SIEGE_QUALITE' },
};

const doc = (visibilite: Visibilite, c = centre) => ({
  centre: c,
  visibilite,
  deposePar: 'u-auteur',
});

// Matrice attendue, écrite à la main : qui peut ouvrir un document du centre c1 selon sa visibilité.
const ATTENDU: Record<Visibilite, string[]> = {
  CENTRE: ['gerant', 'responsable', 'collabAuteur'],
  RESEAU_QUALITE: [
    'gerant',
    'responsable',
    'siege',
    'referent',
    'controleur',
    'directeurRegion',
    'admin',
  ],
  PRIVE_QUALITE: ['siege', 'referent', 'admin'],
};

describe('canAccessDocument', () => {
  for (const v of ['CENTRE', 'RESEAU_QUALITE', 'PRIVE_QUALITE'] as const) {
    it(`visibilité ${v} : exactement les rôles attendus`, () => {
      const autorises = Object.keys(acteurs).filter((k) => canAccessDocument(acteurs[k]!, doc(v)));
      expect(autorises.sort()).toEqual([...ATTENDU[v]].sort());
    });
  }

  it('un collaborateur ne voit que ses propres dépôts', () => {
    expect(canAccessDocument(acteurs.collabAuteur!, doc('CENTRE'))).toBe(true);
    expect(canAccessDocument(acteurs.collabAutre!, doc('CENTRE'))).toBe(false);
  });

  it('ne donne jamais un document à un autre centre ni à une autre région', () => {
    for (const v of ['CENTRE', 'RESEAU_QUALITE', 'PRIVE_QUALITE'] as const) {
      expect(canAccessDocument(acteurs.gerantAilleurs!, doc(v))).toBe(false);
      expect(canAccessDocument(acteurs.directeurAutre!, doc(v))).toBe(false);
    }
  });

  it('un directeur régional ne voit pas une franchise de sa région', () => {
    const franchiseDeSaRegion = { id: 'c3', regionId: 'r1', type: 'FRANCHISE' as const };
    expect(
      canAccessDocument(acteurs.directeurRegion!, doc('RESEAU_QUALITE', franchiseDeSaRegion)),
    ).toBe(false);
  });

  it('le contrôleur ne lit les fichiers « Centre » que pendant un audit en cours', () => {
    expect(canAccessDocument(acteurs.controleur!, doc('CENTRE'))).toBe(false);
    expect(canAccessDocument(acteurs.controleur!, doc('CENTRE'), { auditEnCours: true })).toBe(
      true,
    );
    expect(
      canAccessDocument(acteurs.controleur!, doc('PRIVE_QUALITE'), { auditEnCours: true }),
    ).toBe(false);
  });

  it('un compte désactivé n’a accès à rien', () => {
    for (const v of ['CENTRE', 'RESEAU_QUALITE', 'PRIVE_QUALITE'] as const) {
      expect(canAccessDocument(acteurs.desactive!, doc(v))).toBe(false);
    }
  });

  it('un document d’un autre centre reste fermé à un gérant même en visibilité réseau', () => {
    expect(canAccessDocument(acteurs.gerant!, doc('RESEAU_QUALITE', autreCentre))).toBe(false);
  });

  it('preuve d’un engagement : tout le centre la lit, collaborateur compris, mais pas au-delà', () => {
    const preuve = (v: Visibilite, c = centre) => ({ ...doc(v, c), engagementId: 'e1' });
    for (const v of ['CENTRE', 'RESEAU_QUALITE'] as const) {
      expect(canAccessDocument(acteurs.collabAutre!, preuve(v))).toBe(true);
      expect(canAccessDocument(acteurs.collabAutre!, preuve(v, autreCentre))).toBe(false);
    }
    // « Privé qualité » reste fermé au centre, même rattaché à un engagement.
    expect(canAccessDocument(acteurs.collabAutre!, preuve('PRIVE_QUALITE'))).toBe(false);
    expect(canAccessDocument(acteurs.gerant!, preuve('PRIVE_QUALITE'))).toBe(false);
    // Le siège ne gagne rien : une preuve « Centre » reste fermée hors du centre.
    expect(canAccessDocument(acteurs.siege!, preuve('CENTRE'))).toBe(false);
    expect(canAccessDocument(acteurs.desactive!, preuve('CENTRE'))).toBe(false);
  });
});

describe('contexte d’ouverture', () => {
  it('distingue espace du centre, envoi au siège et audit', () => {
    expect(contexteOuverture(acteurs.gerant!, doc('CENTRE'))).toBe('ESPACE_CENTRE');
    expect(contexteOuverture(acteurs.siege!, doc('RESEAU_QUALITE'))).toBe('ENVOYE_SIEGE');
    expect(contexteOuverture(acteurs.controleur!, doc('CENTRE'), { auditEnCours: true })).toBe(
      'PENDANT_AUDIT',
    );
  });
});

describe('machine à états du document', () => {
  const brouillon = { statut: 'BROUILLON', visibilite: 'CENTRE' } as const;

  it('suit le cycle brouillon, à valider, validé', () => {
    const av = apresEnvoiAuSiege(brouillon);
    expect(av).toEqual({ statut: 'A_VALIDER', visibilite: 'RESEAU_QUALITE' });
    expect(apresValidation(av).statut).toBe('VALIDE');
  });

  it('un refus doit être motivé, et un nouveau dépôt repart en brouillon visibilité Centre', () => {
    const av = apresEnvoiAuSiege(brouillon);
    expect(() => apresRefus(av, '   ')).toThrow();
    const refuse = apresRefus(av, 'Document illisible');
    expect(refuse.statut).toBe('REFUSE');
    expect(apresNouvelleVersion(refuse)).toEqual(brouillon);
    expect(apresNouvelleVersion({ statut: 'VALIDE', visibilite: 'RESEAU_QUALITE' })).toEqual(
      brouillon,
    );
  });

  it('interdit les transitions hors cycle', () => {
    expect(() => apresValidation(brouillon)).toThrow(TransitionInterdite);
    expect(() => apresRefus(brouillon, 'x')).toThrow(TransitionInterdite);
    expect(() => apresEnvoiAuSiege({ statut: 'VALIDE', visibilite: 'RESEAU_QUALITE' })).toThrow(
      TransitionInterdite,
    );
    expect(() =>
      apresNouvelleVersion({ statut: 'A_VALIDER', visibilite: 'RESEAU_QUALITE' }),
    ).toThrow(TransitionInterdite);
  });

  it('dérive « à renouveler » de l’échéance (échue ou sous 60 jours)', () => {
    const maintenant = new Date('2026-11-28');
    expect(aRenouveler(null, maintenant)).toBe(false);
    expect(aRenouveler(new Date('2027-01-27'), maintenant)).toBe(true);
    expect(aRenouveler(new Date('2027-02-15'), maintenant)).toBe(false);
    expect(aRenouveler(new Date('2026-01-01'), maintenant)).toBe(true);
  });
});

describe('format détecté sur le contenu', () => {
  const pdf = Buffer.from('%PDF-1.7\n...');
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
  const docx = Buffer.concat([
    Buffer.from([0x50, 0x4b, 0x03, 0x04]),
    Buffer.from('....word/document.xml....'),
  ]);
  const xlsx = Buffer.concat([
    Buffer.from([0x50, 0x4b, 0x03, 0x04]),
    Buffer.from('....xl/workbook.xml....'),
  ]);

  it('accepte les formats de la liste blanche quand l’extension correspond', () => {
    expect(detecterFormatPreuve(pdf, 'certificat.PDF')?.typeMime).toBe('application/pdf');
    expect(detecterFormatPreuve(png, 'a.png')?.typeMime).toBe('image/png');
    expect(detecterFormatPreuve(jpg, 'a.jpg')?.typeMime).toBe('image/jpeg');
    expect(detecterFormatPreuve(jpg, 'a.jpeg')?.typeMime).toBe('image/jpeg');
    expect(detecterFormatPreuve(docx, 'a.docx')?.extension).toBe('docx');
    expect(detecterFormatPreuve(xlsx, 'a.xlsx')?.extension).toBe('xlsx');
    expect(detecterFormatPreuve(Buffer.from('a;b\n1;2\n'), 'a.csv')?.typeMime).toBe('text/csv');
  });

  it('refuse un fichier dont le contenu ne correspond pas à l’extension annoncée', () => {
    expect(detecterFormatPreuve(Buffer.from('MZ\x90\x00 programme'), 'virus.pdf')).toBeNull();
    expect(detecterFormatPreuve(png, 'image.pdf')).toBeNull();
    expect(detecterFormatPreuve(docx, 'tableur.xlsx')).toBeNull();
    expect(detecterFormatPreuve(Buffer.from([0x50, 0x4b, 0x03, 0x04, 1, 2]), 'a.docx')).toBeNull();
    expect(detecterFormatPreuve(Buffer.from([0, 1, 2, 3]), 'a.csv')).toBeNull();
    expect(detecterFormatPreuve(Buffer.from('#!/bin/sh'), 'a.sh')).toBeNull();
    expect(detecterFormatPreuve(pdf, 'sans-extension')).toBeNull();
  });
});

describe('antivirus simulé', () => {
  it('détecte la chaîne EICAR et laisse passer le reste', async () => {
    const av = new AntivirusSimule();
    expect((await av.analyser(Buffer.from(CHAINE_EICAR))).sain).toBe(false);
    expect((await av.analyser(Buffer.from('%PDF-1.7 propre'))).sain).toBe(true);
  });
});
