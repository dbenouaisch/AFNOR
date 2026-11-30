import { describe, expect, it } from 'vitest';
import { CourrierMemoire } from '../courrier/memoire';
import { creerCourrier, urlApplication } from '../courrier';
import { envoyerCourrierInvitation, envoyerCourrierInvitationSiege } from './courrier-invitation';

describe('e-mail d’invitation', () => {
  it('contient le lien, le rôle et les centres, et échappe le HTML', async () => {
    const c = new CourrierMemoire();
    await envoyerCourrierInvitation(c, {
      a: 'x@exemple.fr',
      jeton: 'abc_DEF-123',
      urlApp: 'https://cockpit.exemple.fr',
      role: 'COLLABORATEUR',
      centres: ['Lyon <script>'],
      inviteParNom: 'Léa Martin',
      nomClient: 'Client B',
      expireLe: new Date('2026-12-05T00:00:00Z'),
    });
    const m = c.envoyes[0]!;
    expect(m.texte).toContain('https://cockpit.exemple.fr/invitation/abc_DEF-123');
    expect(m.texte).toContain('collaborateur');
    expect(m.html).not.toContain('<script>');
  });
  it('utilise le nom du client', async () => {
    const c = new CourrierMemoire();
    await envoyerCourrierInvitation(c, {
      a: 'x@exemple.fr',
      jeton: 'j',
      urlApp: 'https://cockpit.exemple.fr',
      role: 'COLLABORATEUR',
      centres: ['Lyon'],
      inviteParNom: 'Léa Martin',
      nomClient: 'Client B',
      expireLe: new Date('2026-12-05T00:00:00Z'),
    });
    expect(c.envoyes[0]!.texte).toContain('Client B');
    expect(c.envoyes[0]!.texte).not.toContain('Idéal');
  });
  it('échappe le nom du client dans le courriel HTML', async () => {
    const c = new CourrierMemoire();
    await envoyerCourrierInvitationSiege(c, {
      a: 'x@exemple.fr',
      jeton: 'j',
      urlApp: 'https://cockpit.exemple.fr',
      role: 'ADMIN',
      inviteParNom: 'Léa Martin',
      nomClient: "L'Oreille & Co",
      expireLe: new Date('2026-12-05T00:00:00Z'),
    });
    expect(c.envoyes[0]!.html).toContain('L&#39;Oreille &#38; Co');
  });
});

describe('configuration de la messagerie', () => {
  it('refuse l’absence de messagerie en production', () => {
    expect(() => creerCourrier({ NODE_ENV: 'production' })).toThrow(/obligatoire/);
  });
  it('refuse une configuration incomplète', () => {
    expect(() => creerCourrier({ MAIL_SMTP_URL: 'smtp://x' })).toThrow(/incomplète/);
  });
  it('accepte le mode développement sans configuration', () => {
    expect(() => creerCourrier({ NODE_ENV: 'development' })).not.toThrow();
  });
  it('exige APP_URL en production', () => {
    expect(() => urlApplication({ NODE_ENV: 'production' })).toThrow();
    expect(urlApplication({ APP_URL: 'https://a.fr/' })).toBe('https://a.fr');
  });
});
