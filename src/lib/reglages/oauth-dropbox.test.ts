import { describe, expect, it, vi } from 'vitest';
import { CompteDropboxVerrouille } from './dropbox';
import {
  compteCourant,
  creerEtat,
  DUREE_ETAT_SECONDES,
  echangerCode,
  traiterRetour,
  URL_RETOUR,
  urlAutorisation,
} from './oauth-dropbox';

const SECRET = 's'.repeat(40);
const CONFIG = { appKey: 'cle-app', appSecret: 'secret-app' };
const REDIRECT = `http://localhost:3000${URL_RETOUR}`;

function reponse(status: number, corps: unknown): Response {
  return new Response(JSON.stringify(corps), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Faux Dropbox : échange du code, renouvellement du jeton, compte courant. */
function fauxDropbox(options: { echange?: number; compte?: number } = {}) {
  return vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    if (u.endsWith('/oauth2/token')) {
      const corps = new URLSearchParams(String(init?.body));
      if (corps.get('grant_type') === 'authorization_code') {
        if (options.echange) return reponse(options.echange, { error: 'invalid_grant' });
        return reponse(200, {
          access_token: 'acces-1',
          refresh_token: 'renouvellement-secret',
          account_id: 'dbid:abc',
          expires_in: 14400,
        });
      }
      return reponse(200, { access_token: 'acces-2', expires_in: 14400 });
    }
    if (u.endsWith('/2/users/get_current_account')) {
      if (options.compte) return reponse(options.compte, { error: 'x' });
      return reponse(200, { account_id: 'dbid:abc', email: 'compte@exemple.fr' });
    }
    return reponse(404, {});
  }) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
}

async function etatValide(maintenant = new Date()) {
  return creerEtat(SECRET, maintenant);
}

describe('urlAutorisation', () => {
  it('urlAutorisation contient offline et les quatre portées', () => {
    const u = new URL(urlAutorisation('cle-app', 'etat-1', REDIRECT));
    expect(u.origin + u.pathname).toBe('https://www.dropbox.com/oauth2/authorize');
    expect(u.searchParams.get('client_id')).toBe('cle-app');
    expect(u.searchParams.get('response_type')).toBe('code');
    expect(u.searchParams.get('token_access_type')).toBe('offline');
    expect(u.searchParams.get('state')).toBe('etat-1');
    expect(u.searchParams.get('redirect_uri')).toBe(REDIRECT);
    expect(u.searchParams.get('scope')).toBe(
      'files.metadata.read files.metadata.write files.content.read files.content.write',
    );
  });
});

describe('échange avec Dropbox', () => {
  it('echangerCode renvoie le jeton de renouvellement et le compte', async () => {
    const http = fauxDropbox();
    expect(await echangerCode('code-1', REDIRECT, CONFIG, http)).toEqual({
      jeton: 'renouvellement-secret',
      accountId: 'dbid:abc',
    });
    const corps = new URLSearchParams(String(http.mock.calls[0]![1]!.body));
    expect(corps.get('grant_type')).toBe('authorization_code');
    expect(corps.get('code')).toBe('code-1');
    expect(corps.get('redirect_uri')).toBe(REDIRECT);
  });

  it('echangerCode refuse une réponse sans jeton de renouvellement, sans divulguer le code', async () => {
    const http = vi.fn(async () =>
      reponse(200, { access_token: 'a', account_id: 'dbid:abc' }),
    ) as unknown as typeof fetch;
    await expect(echangerCode('code-1', REDIRECT, CONFIG, http)).rejects.toThrow(/Dropbox/);
    await expect(echangerCode('code-1', REDIRECT, CONFIG, http)).rejects.not.toThrow(/code-1/);
  });

  it('compteCourant lit le compte avec le jeton de renouvellement', async () => {
    const http = fauxDropbox();
    expect(await compteCourant('renouvellement-secret', CONFIG, http)).toEqual({
      accountId: 'dbid:abc',
      email: 'compte@exemple.fr',
    });
  });
});

describe('retour OAuth', () => {
  function deps(cookie: string | undefined, http = fauxDropbox(), maintenant = new Date()) {
    const enregistrer = vi.fn(async () => {});
    return {
      enregistrer,
      http,
      d: {
        cookie,
        secret: SECRET,
        config: CONFIG,
        redirectUri: REDIRECT,
        http,
        enregistrer,
        maintenant,
      },
    };
  }

  it('refuse un state invalide (absent, différent, expiré) sans enregistrer', async () => {
    const { state, cookie } = await etatValide();
    const cas: Array<[string | undefined, string | null, Date | undefined]> = [
      [undefined, state, undefined], // cookie absent
      [cookie, null, undefined], // paramètre absent
      [cookie, 'autre-etat', undefined], // différent
      [cookie, state, new Date(Date.now() + (DUREE_ETAT_SECONDES + 5) * 1000)], // expiré
      ['cookie-forge', state, undefined], // cookie non signé
    ];
    const autre = await creerEtat('t'.repeat(40));
    cas.push([autre.cookie, autre.state, undefined]); // signé avec un autre secret
    for (const [c, s, quand] of cas) {
      const { d, enregistrer, http } = deps(c, fauxDropbox(), quand);
      const params = new URLSearchParams({ code: 'code-1' });
      if (s !== null) params.set('state', s);
      expect(await traiterRetour(params, d)).toBe('/administration?dropbox=erreur&motif=state');
      expect(enregistrer).not.toHaveBeenCalled();
      expect(http).not.toHaveBeenCalled();
    }
  });

  it('échange réussi → enregistrement avec accountId et email', async () => {
    const { state, cookie } = await etatValide();
    const { d, enregistrer } = deps(cookie);
    const cible = await traiterRetour(new URLSearchParams({ code: 'code-1', state }), d);
    expect(cible).toBe('/administration?dropbox=ok');
    expect(enregistrer).toHaveBeenCalledWith({
      jeton: 'renouvellement-secret',
      accountId: 'dbid:abc',
      compteEmail: 'compte@exemple.fr',
    });
  });

  it('refus de l’utilisateur → motif refus', async () => {
    const { state, cookie } = await etatValide();
    const { d, enregistrer, http } = deps(cookie);
    const p = new URLSearchParams({ error: 'access_denied', state });
    expect(await traiterRetour(p, d)).toBe('/administration?dropbox=erreur&motif=refus');
    expect(enregistrer).not.toHaveBeenCalled();
    expect(http).not.toHaveBeenCalled();
  });

  it('erreur Dropbox → redirection motif', async () => {
    for (const http of [fauxDropbox({ echange: 400 }), fauxDropbox({ compte: 401 })]) {
      const { state, cookie } = await etatValide();
      const { d, enregistrer } = deps(cookie, http);
      const cible = await traiterRetour(new URLSearchParams({ code: 'code-1', state }), d);
      expect(cible).toBe('/administration?dropbox=erreur&motif=echange');
      expect(cible).not.toMatch(/code-1|renouvellement/);
      expect(enregistrer).not.toHaveBeenCalled();
    }
  });

  it('compte verrouillé → motif compte_verrouille ; autre refus → motif enregistrement', async () => {
    const { state, cookie } = await etatValide();
    const v = deps(cookie);
    v.enregistrer.mockRejectedValueOnce(new CompteDropboxVerrouille('verrouillé'));
    expect(await traiterRetour(new URLSearchParams({ code: 'c', state }), v.d)).toBe(
      '/administration?dropbox=erreur&motif=compte_verrouille',
    );
    const a = deps(cookie);
    a.enregistrer.mockRejectedValueOnce(new Error('autre'));
    expect(await traiterRetour(new URLSearchParams({ code: 'c', state }), a.d)).toBe(
      '/administration?dropbox=erreur&motif=enregistrement',
    );
  });

  it('state sans code → motif echange, sans appel à Dropbox', async () => {
    const { state, cookie } = await etatValide();
    const { d, http } = deps(cookie);
    expect(await traiterRetour(new URLSearchParams({ state }), d)).toBe(
      '/administration?dropbox=erreur&motif=echange',
    );
    expect(http).not.toHaveBeenCalled();
  });
});
