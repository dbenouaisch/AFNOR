import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { InMemoryStorageService } from '../src/lib/stockage/memoire';
import { viderEspace } from './vider-stockage';

const SCRIPT = join(__dirname, 'instance.sh');

let instances: string;

beforeEach(() => {
  instances = mkdtempSync(join(tmpdir(), 'cockpit-instances-'));
});
afterEach(() => {
  rmSync(instances, { recursive: true, force: true });
});

function lancer(args: string[], entree = '', env: Record<string, string> = {}) {
  const r = spawnSync('bash', [SCRIPT, ...args], {
    input: entree,
    encoding: 'utf8',
    // Environnement minimal : aucune variable du shell de test (CLIENT_ID…) ne doit fuiter.
    env: {
      NODE_ENV: 'test',
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      DRY_RUN: '1',
      COCKPIT_INSTANCES: instances,
      COCKPIT_FILEVAULT_CMD: 'echo FileVault is On.',
      ...env,
    },
  });
  const sortie = `${r.stdout}\n${r.stderr}`;
  return {
    code: r.status,
    sortie,
    lignesDocker: sortie.split('\n').filter((l) => /\bdocker\b/.test(l) && /\bcompose\b/.test(l)),
  };
}

// CLIENT_NOM, APP_URL, DROPBOX_APP_KEY, DROPBOX_APP_SECRET, DROPBOX_REFRESH_TOKEN, MAIL_SMTP_URL,
// MAIL_EXPEDITEUR, TUNNEL_TOKEN
const ENTREES =
  [
    'Idéal Audition',
    'https://ideal-test.exemple.fr',
    'cle-app',
    'secret-app',
    'jeton-rafraichissement',
    'smtp://utilisateur:mdp@smtp.exemple.fr:587',
    'Cockpit <cockpit@exemple.fr>',
    'jeton-tunnel',
  ].join('\n') + '\n';

function creer(nom: string) {
  const r = lancer(['creer', nom], ENTREES);
  expect(r.code, r.sortie).toBe(0);
  return r;
}

describe('instance.sh', () => {
  it('refuse un nom d’instance invalide', () => {
    for (const nom of ['../x', 'Ideal-test', 'ideal', '', 'ideal-test/../autre-test', 'a-test']) {
      for (const commande of ['creer', 'deployer', 'admin', 'sauvegarder', 'reinitialiser']) {
        const r = lancer([commande, nom], ENTREES);
        expect(r.code, `${commande} « ${nom} »`).not.toBe(0);
        expect(r.lignesDocker).toEqual([]);
      }
    }
  });

  it('refuse une instance inconnue', () => {
    const r = lancer(['deployer', 'ideal-test']);
    expect(r.code).not.toBe(0);
    expect(r.sortie).toMatch(/inconnue/);
    expect(r.sortie).not.toMatch(/git /);
    expect(r.lignesDocker).toEqual([]);
  });

  it('creer écrit un instance.env en 600 avec CLIENT_ID et ENVIRONNEMENT tirés du nom', () => {
    const r = creer('ideal-test');
    const fichier = join(instances, 'ideal-test', 'instance.env');
    expect(statSync(fichier).mode & 0o777).toBe(0o600);
    expect(statSync(join(instances, 'ideal-test')).mode & 0o777).toBe(0o700);
    const contenu = readFileSync(fichier, 'utf8');
    expect(contenu).toMatch(/^CLIENT_ID='ideal'$/m);
    expect(contenu).toMatch(/^ENVIRONNEMENT='test'$/m);
    expect(contenu).toMatch(/^CLIENT_NOM='Idéal Audition'$/m);
    expect(contenu).toMatch(/^APP_URL='https:\/\/ideal-test\.exemple\.fr'$/m);
    expect(contenu).toMatch(/^TUNNEL_TOKEN='jeton-tunnel'$/m);
    expect(contenu).toMatch(/^POSTGRES_PASSWORD='[0-9a-f]{64}'$/m);
    for (const cle of ['SESSION_SECRET', 'PSEUDONYMISATION_CLE', 'SAUVEGARDE_CLE']) {
      expect(contenu).toMatch(new RegExp(`^${cle}='[A-Za-z0-9+/=]{48,}'$`, 'm'));
    }
    expect(r.sortie).toMatch(/gestionnaire de mots de passe/);
    expect(r.lignesDocker).toEqual([]);
  });

  it('creer refuse une instance existante sans toucher son instance.env', () => {
    creer('ideal-test');
    const fichier = join(instances, 'ideal-test', 'instance.env');
    const avant = readFileSync(fichier, 'utf8');
    const r = lancer(['creer', 'ideal-test'], ENTREES);
    expect(r.code).not.toBe(0);
    expect(readFileSync(fichier, 'utf8')).toBe(avant);
  });

  it('creer refuse sans FileVault, sauf --sans-filevault avec avertissement', () => {
    const sans = { COCKPIT_FILEVAULT_CMD: 'echo FileVault is Off.' };
    const r = lancer(['creer', 'ideal-test'], ENTREES, sans);
    expect(r.code).not.toBe(0);
    expect(r.sortie).toMatch(/FileVault/);
    const r2 = lancer(['creer', 'ideal-test', '--sans-filevault'], ENTREES, sans);
    expect(r2.code, r2.sortie).toBe(0);
    expect(r2.sortie).toMatch(/AVERTISSEMENT/);
  });

  it('creer refuse une réponse vide et ne laisse aucun dossier', () => {
    const r = lancer(['creer', 'ideal-test'], '\n');
    expect(r.code).not.toBe(0);
    expect(() => statSync(join(instances, 'ideal-test'))).toThrow();
  });

  it('refuse un instance.env dont CLIENT_ID/ENVIRONNEMENT ne correspondent pas au nom', () => {
    creer('ideal-test');
    mkdirSync(join(instances, 'autre-test'), { mode: 0o700 });
    const copie = join(instances, 'autre-test', 'instance.env');
    writeFileSync(copie, readFileSync(join(instances, 'ideal-test', 'instance.env')), {
      mode: 0o600,
    });
    const r = lancer(['deployer', 'autre-test']);
    expect(r.code).not.toBe(0);
    expect(r.lignesDocker).toEqual([]);
  });

  it('refuse un instance.env lisible par d’autres', () => {
    creer('ideal-test');
    const fichier = join(instances, 'ideal-test', 'instance.env');
    spawnSync('chmod', ['644', fichier]);
    const r = lancer(['deployer', 'ideal-test']);
    expect(r.code).not.toBe(0);
    expect(r.lignesDocker).toEqual([]);
  });

  it('n’agit que sur -p cockpit-<instance>', () => {
    creer('ideal-test');
    creer('autre-prod');
    const lignes = [
      lancer(['deployer', 'ideal-test']),
      lancer(['admin', 'ideal-test', 'a.b@exemple.fr', 'Anne', 'De Bois']),
      lancer(['sauvegarder', 'ideal-test']),
      lancer(['reinitialiser', 'ideal-test'], 'ideal-test\n'),
    ].flatMap((r) => {
      expect(r.code, r.sortie).toBe(0);
      return r.lignesDocker;
    });
    expect(lignes.length).toBeGreaterThanOrEqual(7);
    for (const l of lignes) {
      expect(l).toContain('-p cockpit-ideal-test ');
      expect([...l.matchAll(/(?:^|\s)-p\s+(\S+)/g)].map((m) => m[1])).toEqual([
        'cockpit-ideal-test',
      ]);
      expect(l).toContain(join(instances, 'ideal-test', 'instance.env'));
      expect(l).not.toContain('autre');
    }
  });

  it('deployer met à jour la branche puis lance up -d --build', () => {
    creer('ideal-test');
    const r = lancer(['deployer', 'ideal-test'], '', { COCKPIT_BRANCHE: 'essai' });
    expect(r.code, r.sortie).toBe(0);
    expect(r.sortie).toMatch(/git -C \S+ fetch/);
    expect(r.sortie).toMatch(/git -C \S+ checkout essai/);
    expect(r.sortie).toMatch(/git -C \S+ pull --ff-only/);
    expect(r.lignesDocker.at(-1)).toMatch(/ up -d --build$/);
  });

  it('admin et réinitialisation passent par le conteneur migrate éphémère', () => {
    creer('ideal-test');
    const a = lancer(['admin', 'ideal-test', 'a.b@exemple.fr', 'Anne', 'De Bois']);
    expect(a.lignesDocker).toHaveLength(1);
    expect(a.lignesDocker[0]).toMatch(
      / run --rm --no-deps migrate pnpm admin:creer a\.b@exemple\.fr Anne De\\ Bois$/,
    );
    const r = lancer(['reinitialiser', 'ideal-test'], 'ideal-test\n');
    const ordre = r.lignesDocker.map((l) =>
      / exec -T sauvegarde sauvegarder\.sh$/.test(l)
        ? 'sauvegarder'
        : / cp sauvegarde:\/sauvegardes\/\. /.test(l)
          ? 'copier'
          : / run --rm --no-deps migrate pnpm stockage:vider ideal\/test$/.test(l)
            ? 'vider'
            : / down -v$/.test(l)
              ? 'down'
              : / up -d --build$/.test(l)
                ? 'up'
                : l,
    );
    expect(ordre).toEqual(['sauvegarder', 'copier', 'vider', 'down', 'up']);
  });

  it('refuse si la confirmation ne correspond pas exactement', () => {
    creer('ideal-test');
    for (const reponse of ['ideal-tes\n', 'IDEAL-TEST\n', ' ideal-test\n', '']) {
      const r = lancer(['reinitialiser', 'ideal-test'], reponse);
      expect(r.code).not.toBe(0);
      expect(r.sortie).not.toMatch(/down -v/);
      expect(r.lignesDocker).toEqual([]);
    }
  });

  it('etat liste les instances avec APP_URL', () => {
    creer('ideal-test');
    const r = lancer(['etat']);
    expect(r.code, r.sortie).toBe(0);
    expect(r.sortie).toContain('ideal-test');
    expect(r.sortie).toContain('https://ideal-test.exemple.fr');
    expect(r.lignesDocker).toHaveLength(1);
    expect(r.lignesDocker[0]).toMatch(/-p cockpit-ideal-test .* ps --format/);
  });

  it('refuse un dossier d’instances dans le dépôt', () => {
    const r = lancer(['creer', 'ideal-test'], ENTREES, {
      COCKPIT_INSTANCES: join(__dirname, '..', '.instances-essai'),
    });
    expect(r.code).not.toBe(0);
    expect(() => statSync(join(__dirname, '..', '.instances-essai'))).toThrow();
  });
});

describe('vider-stockage', () => {
  const meta = { size: 1, contentType: 'text/plain', sha256: 'x' };

  it('refuse un espace sans client', async () => {
    const s = new InMemoryStorageService();
    await s.put('/cockpit-nf518/ideal/test/a', Buffer.from('a'), meta);
    for (const espace of ['', '/', 'ideal', '/test', 'ideal/', 'ideal/test/x', '../test']) {
      await expect(viderEspace(s, espace), espace).rejects.toThrow();
    }
    expect(await s.exists('/cockpit-nf518/ideal/test/a')).toBe(true);
  });

  it('ne supprime que les objets de l’espace', async () => {
    const s = new InMemoryStorageService();
    for (const k of [
      '/cockpit-nf518/ideal/test/documents/1/a',
      '/cockpit-nf518/ideal/test/imports/b',
      '/cockpit-nf518/ideal/prod/a',
      '/cockpit-nf518/ideal/test2/a',
      '/cockpit-nf518/idealx/test/a',
    ])
      await s.put(k, Buffer.from('a'), meta);
    expect(await viderEspace(s, 'ideal/test')).toBe(2);
    const restants: string[] = [];
    for await (const o of s.list('/')) restants.push(o.key);
    expect(restants.sort()).toEqual([
      '/cockpit-nf518/ideal/prod/a',
      '/cockpit-nf518/ideal/test2/a',
      '/cockpit-nf518/idealx/test/a',
    ]);
  });
});
