import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { entetes, type ReglagesMessagerie } from '@/lib/reglages/messagerie';
import type { EtatDropbox } from '@/lib/reglages/dropbox';
import { Carte } from '../carte';
import { apercuEntetes } from './apercu';
import { CarteDropbox, messageRetourDropbox } from './dropbox';
import { CarteMessagerie } from './messagerie';

const reglagesDropbox = {
  accountId: 'dbid:1',
  compteEmail: 'qualite@exemple.fr',
  sousDossier: 'preuves',
  actif: true,
  dernierTest: {
    le: '2026-11-30T09:00:00.000Z',
    ok: true,
    message: 'Écriture, lecture et suppression réussies.',
  },
};

const etatDropbox = (e: Partial<EtatDropbox> = {}): EtatDropbox => ({
  source: 'base',
  statut: 'connecte',
  reglages: reglagesDropbox,
  verrouille: false,
  ...e,
});

const champSousDossier = (html: string) =>
  html.match(/<input[^>]*name="sousDossier"[^>]*>/)?.[0] ?? '';

describe('Carte', () => {
  it('section titrée par son h2, avec une phrase de description', () => {
    const html = renderToStaticMarkup(
      <Carte id="essai" titre="Titre" description="Une phrase.">
        <p>contenu</p>
      </Carte>,
    );
    expect(html).toContain('<section');
    expect(html).toContain('aria-labelledby="essai-titre"');
    expect(html).toContain('<h2 id="essai-titre">Titre</h2>');
    expect(html).toContain('Une phrase.');
    expect(html).toContain('<p>contenu</p>');
  });
});

describe('carte Dropbox', () => {
  it('sous-dossier désactivé quand verrouillé, avec une explication', () => {
    const html = renderToStaticMarkup(
      <CarteDropbox etat={etatDropbox({ verrouille: true })} oauthDisponible retour={null} />,
    );
    expect(champSousDossier(html)).toMatch(/disabled=""/);
    expect(html).toContain('Des documents sont déjà enregistrés');
  });

  it('sous-dossier modifiable tant que rien n’est enregistré', () => {
    const html = renderToStaticMarkup(
      <CarteDropbox etat={etatDropbox()} oauthDisponible retour={null} />,
    );
    expect(champSousDossier(html)).not.toMatch(/disabled/);
    expect(champSousDossier(html)).toContain('value="preuves"');
  });

  it('statut, compte, dernier test et bouton « Connecter Dropbox » en POST', () => {
    const html = renderToStaticMarkup(
      <CarteDropbox etat={etatDropbox()} oauthDisponible retour={null} />,
    );
    expect(html).toContain('Connecté');
    expect(html).toContain('qualite@exemple.fr');
    expect(html).toContain('Écriture, lecture et suppression réussies.');
    expect(html).toMatch(
      /<form[^>]*method="post"[^>]*action="\/administration\/dropbox\/connecter"|<form[^>]*action="\/administration\/dropbox\/connecter"[^>]*method="post"/,
    );
    expect(html).toContain('Connecter Dropbox');
    expect(html).toContain('Tester la connexion');
    expect(html).toContain('Déconnecter');
    expect(html).toContain('Revenir à la configuration du serveur');
  });

  it('affiche les statuts en français', () => {
    for (const [statut, texte] of [
      ['non_connecte', 'Non connecté'],
      ['inactif', 'Inactif'],
      ['en_erreur', 'En erreur'],
      ['a_redefinir', 'À redéfinir'],
    ] as const) {
      const html = renderToStaticMarkup(
        <CarteDropbox etat={etatDropbox({ statut })} oauthDisponible retour={null} />,
      );
      expect(html).toContain(texte);
    }
  });

  it('application Dropbox absente du serveur : bouton désactivé avec explication', () => {
    const html = renderToStaticMarkup(
      <CarteDropbox etat={etatDropbox()} oauthDisponible={false} retour={null} />,
    );
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Connecter Dropbox/);
    expect(html).toContain('DROPBOX_APP_KEY');
  });

  it('message de retour de connexion dans la carte', () => {
    const html = renderToStaticMarkup(
      <CarteDropbox
        etat={etatDropbox()}
        oauthDisponible
        retour={messageRetourDropbox('erreur', 'refus')}
      />,
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain('refusée');
  });
});

describe('messageRetourDropbox', () => {
  it('succès', () => {
    expect(messageRetourDropbox('ok', undefined)).toEqual({
      ok: true,
      texte: 'Dropbox est connecté.',
    });
  });
  it('un message clair pour chaque motif', () => {
    const textes = new Set<string>();
    for (const m of [
      'state',
      'refus',
      'echange',
      'compte_verrouille',
      'enregistrement',
      'configuration',
    ]) {
      const r = messageRetourDropbox('erreur', m);
      expect(r?.ok).toBe(false);
      textes.add(r!.texte);
    }
    expect(textes.size).toBe(6);
  });
  it('motif inconnu : message générique ; rien sans paramètre', () => {
    expect(messageRetourDropbox('erreur', '<script>')?.texte).toContain(
      'La connexion à Dropbox a échoué',
    );
    expect(messageRetourDropbox(undefined, undefined)).toBeNull();
    expect(messageRetourDropbox('autre', undefined)).toBeNull();
  });
});

const reglagesMessagerie: ReglagesMessagerie = {
  hote: 'smtp.exemple.fr',
  port: 587,
  chiffrement: 'STARTTLS',
  identifiant: 'cockpit',
  adresseExpediteur: 'no-reply@exemple.fr',
  nomExpediteur: 'Cockpit "NF518"',
  adresseReponse: 'aide@exemple.fr',
};

describe('carte E-mails', () => {
  it('mot de passe jamais prérempli : « défini le … » et « Remplacer »', () => {
    const html = renderToStaticMarkup(
      <CarteMessagerie
        etat={{
          source: 'base',
          reglages: reglagesMessagerie,
          motDePasseDefini: true,
          aRedefinir: false,
          modifieLe: new Date('2026-11-29T10:00:00Z'),
        }}
      />,
    );
    expect(html).toContain('Défini le 29/11/2026');
    expect(html).toContain('Remplacer');
    expect(html).not.toMatch(/<input[^>]*type="password"[^>]*value=/);
    expect(html).toContain('value="smtp.exemple.fr"');
    expect(html).toContain('Enregistrer');
    expect(html).toContain('Envoyer un e-mail de test');
    expect(html).toContain('Revenir à la configuration du serveur');
    expect(html).toContain('Réglages enregistrés dans l’application');
  });

  it('source serveur : chiffrement à vérifier, pas de retour au serveur', () => {
    const html = renderToStaticMarkup(
      <CarteMessagerie
        etat={{
          source: 'serveur',
          reglages: reglagesMessagerie,
          motDePasseDefini: true,
          aRedefinir: false,
          modifieLe: null,
        }}
      />,
    );
    expect(html).toContain('configuration du serveur');
    expect(html).toContain('vérifiez le chiffrement');
    expect(html).not.toContain('Revenir à la configuration du serveur');
    expect(html).toMatch(/<option[^>]*value="STARTTLS"[^>]*selected=""/);
  });

  it('aucune source : formulaire vide, mot de passe à saisir', () => {
    const html = renderToStaticMarkup(
      <CarteMessagerie
        etat={{
          source: 'aucune',
          reglages: null,
          motDePasseDefini: false,
          aRedefinir: false,
          modifieLe: null,
        }}
      />,
    );
    expect(html).toContain('Aucune messagerie configurée');
    expect(html).toMatch(/<input[^>]*type="password"/);
    expect(html).not.toContain('Remplacer');
  });

  it('réglage illisible : « À redéfinir »', () => {
    const html = renderToStaticMarkup(
      <CarteMessagerie
        etat={{
          source: 'base',
          reglages: null,
          motDePasseDefini: false,
          aRedefinir: true,
          modifieLe: new Date(),
        }}
      />,
    );
    expect(html).toContain('À redéfinir');
    expect(html).toContain('Revenir à la configuration du serveur');
  });

  it('aperçu From / Reply-To dans la carte', () => {
    const html = renderToStaticMarkup(
      <CarteMessagerie
        etat={{
          source: 'base',
          reglages: { ...reglagesMessagerie, adresseReponse: null },
          motDePasseDefini: false,
          aRedefinir: false,
          modifieLe: null,
        }}
      />,
    );
    expect(html).toContain('From');
    expect(html).toContain('réponses vers l’expéditeur');
  });
});

describe('apercuEntetes', () => {
  it('identique aux en-têtes réellement envoyés', () => {
    for (const r of [
      reglagesMessagerie,
      { ...reglagesMessagerie, nomExpediteur: 'A\\B', adresseReponse: null },
    ]) {
      expect(apercuEntetes(r)).toEqual(entetes(r));
    }
  });
  it('réponse vide : pas de Reply-To', () => {
    expect(
      apercuEntetes({ nomExpediteur: 'X', adresseExpediteur: 'x@y.fr', adresseReponse: '' })
        .replyTo,
    ).toBeNull();
  });
});
