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
// MAIL_EXPEDITEUR, TUNNEL_TOKEN, puis les quatre réponses facultatives de la copie hors du PC (vides ici) :
// SAUVEGARDE_COPIE_CMD, RCLONE_CONFIG_HORS_ENDPOINT, RCLONE_CONFIG_HORS_ACCESS_KEY_ID,
// RCLONE_CONFIG_HORS_SECRET_ACCESS_KEY
const OBLIGATOIRES = [
  'Idéal Audition',
  'https://ideal-test.exemple.fr',
  'cle-app',
  'secret-app',
  'jeton-rafraichissement',
  'smtp://utilisateur:mdp@smtp.exemple.fr:587',
  'Cockpit <cockpit@exemple.fr>',
  'jeton-tunnel',
];
const ENTREES = [...OBLIGATOIRES, '', '', '', ''].join('\n') + '\n';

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
    // Copie des sauvegardes hors du PC : facultative, vide si non renseignée.
    for (const cle of [
      'SAUVEGARDE_COPIE_CMD',
      'RCLONE_CONFIG_HORS_ENDPOINT',
      'RCLONE_CONFIG_HORS_ACCESS_KEY_ID',
      'RCLONE_CONFIG_HORS_SECRET_ACCESS_KEY',
    ]) {
      expect(contenu).toMatch(new RegExp(`^${cle}=''$`, 'm'));
    }
  });

  it('creer écrit la copie des sauvegardes hors du PC quand elle est renseignée', () => {
    const entrees =
      [
        ...OBLIGATOIRES,
        'rclone copyto --s3-no-check-bucket',
        'https://s3.gra.io.cloud.ovh.net',
        'cle-acces-s3',
        'secret-s3',
      ].join('\n') + '\n';
    const r = lancer(['creer', 'ideal-test'], entrees);
    expect(r.code, r.sortie).toBe(0);
    const contenu = readFileSync(join(instances, 'ideal-test', 'instance.env'), 'utf8');
    expect(contenu).toMatch(/^SAUVEGARDE_COPIE_CMD='rclone copyto --s3-no-check-bucket'$/m);
    expect(contenu).toMatch(
      /^RCLONE_CONFIG_HORS_ENDPOINT='https:\/\/s3\.gra\.io\.cloud\.ovh\.net'$/m,
    );
    expect(contenu).toMatch(/^RCLONE_CONFIG_HORS_ACCESS_KEY_ID='cle-acces-s3'$/m);
    expect(contenu).toMatch(/^RCLONE_CONFIG_HORS_SECRET_ACCESS_KEY='secret-s3'$/m);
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
    // Noms proches : ideal-test-test et ideal-prod partagent un préfixe avec ideal-test.
    creer('ideal-test');
    creer('ideal-prod');
    creer('ideal-test-test');
    const lignes = [
      lancer(['deployer', 'ideal-test']),
      lancer(['admin', 'ideal-test', 'a.b@exemple.fr', 'Anne', 'De Bois']),
      lancer(['sauvegarder', 'ideal-test']),
      lancer(['reinitialiser', 'ideal-test'], 'ideal-test\n'),
    ].flatMap((r) => {
      expect(r.code, r.sortie).toBe(0);
      return r.lignesDocker;
    });
    expect(lignes.length).toBeGreaterThanOrEqual(8);
    for (const l of lignes) {
      expect([...l.matchAll(/(?:^|\s)-p\s+(\S+)/g)].map((m) => m[1])).toEqual([
        'cockpit-ideal-test',
      ]);
      expect(l.split(' -p cockpit-ideal-test ')).toHaveLength(2);
      expect([...l.matchAll(/--env-file\s+(\S+)/g)].map((m) => m[1])).toEqual([
        join(instances, 'ideal-test', 'instance.env'),
      ]);
      expect(l).not.toMatch(/ideal-prod|ideal-test-test/);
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

  it('deployer choisit la branche selon l’environnement de l’instance', () => {
    for (const [nom, branche] of [
      ['ideal-prod', 'prod'],
      ['ideal-test', 'test'],
      ['ideal-dev', 'test'],
    ] as const) {
      creer(nom);
      const r = lancer(['deployer', nom]);
      expect(r.code, r.sortie).toBe(0);
      expect(r.sortie).toMatch(new RegExp(`git -C \\S+ checkout ${branche}\\n`));
    }
  });

  it('admin et réinitialisation passent par le conteneur migrate éphémère', () => {
    creer('ideal-test');
    const a = lancer(['admin', 'ideal-test', 'a.b@exemple.fr', 'Anne', 'De Bois']);
    expect(a.lignesDocker).toHaveLength(1);
    expect(a.lignesDocker[0]).toMatch(
      / run --rm --no-deps --build migrate pnpm admin:creer a\.b@exemple\.fr Anne De\\ Bois$/,
    );
    const r = lancer(['reinitialiser', 'ideal-test'], 'ideal-test\n');
    expect(r.code, r.sortie).toBe(0);
    const etapes: [string, RegExp][] = [
      ['git', /^\[dry-run\] git /],
      ['ps', / ps --status running --services$/],
      ['sauvegarder', / exec -T sauvegarde sauvegarder\.sh$/],
      ['copier', / cp sauvegarde:\/sauvegardes\/\. /],
      ['arreter', / stop app worker$/],
      ['vider', / run --rm --no-deps --build migrate pnpm stockage:vider ideal\/test$/],
      ['down', / down -v$/],
      ['up', / up -d --build$/],
    ];
    const ordre = r.sortie
      .split('\n')
      .map((l) => etapes.find(([, re]) => re.test(l))?.[0])
      .filter(Boolean);
    // Le dépôt est mis à jour avant tout effacement, et pas après.
    expect(ordre).toEqual([
      'git',
      'git',
      'git',
      'ps',
      'sauvegarder',
      'copier',
      'arreter',
      'vider',
      'down',
      'up',
    ]);
  });

  it('refuse DRY_RUN autre que 0 ou 1', () => {
    creer('ideal-test');
    for (const valeur of ['yes', 'true', 'on', '2']) {
      const r = lancer(['deployer', 'ideal-test'], '', { DRY_RUN: valeur });
      expect(r.code, valeur).not.toBe(0);
      expect(r.sortie).toMatch(/DRY_RUN doit valoir 0 ou 1/);
      expect(r.lignesDocker).toEqual([]);
    }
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

describe('conteneur migrate de l’instance', () => {
  // stockage:vider et stockage:verifier lisent le réglage Dropbox en base (jeton chiffré avec SESSION_SECRET).
  it('reçoit DATABASE_URL et SESSION_SECRET (obligatoire)', () => {
    const yml = readFileSync(
      join(__dirname, '..', 'docker', 'docker-compose.instance.yml'),
      'utf8',
    );
    const migrate = /\n {2}migrate:\n([\s\S]*?)\n {2}\S/.exec(yml)?.[1] ?? '';
    expect(migrate).toMatch(
      /DATABASE_URL: postgresql:\/\/cockpit:\$\{POSTGRES_PASSWORD\}@db:5432\/cockpit/,
    );
    expect(migrate).toMatch(/SESSION_SECRET: \$\{SESSION_SECRET:\?/);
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

// Exécution réelle (DRY_RUN=0) contre des faux docker et git qui journalisent leurs arguments.
describe('instance.sh reinitialiser, ordre et arrêt sur échec', () => {
  const FAUX_DOCKER = `#!/bin/bash
echo "docker $*" >>"$JOURNAL"
case " $* " in
  *" ps --status running --services"*) [ "$ECHEC" = ps ] || echo sauvegarde ;;
  *" exec "*)
    [ "$ECHEC" = exec ] && exit 1
    echo "Sauvegarde terminée : /sauvegardes/cockpit-20261130-120000.dump.enc (2048 octets)" ;;
  *" cp "*)
    [ "$ECHEC" = cp ] && exit 1
    dest="\${@: -1}"
    [ "$ECHEC" = cp-vide ] || head -c 2048 /dev/zero >"$dest/cockpit-20261130-120000.dump.enc"
    [ "$ECHEC" = cp-ancienne ] && mv "$dest/cockpit-20261130-120000.dump.enc" "$dest/cockpit-20261129-120000.dump.enc"
    ;;
  *" stop "*) [ "$ECHEC" = stop ] && exit 1 ;;
  *" run "*) [ "$ECHEC" = run ] && exit 1 ;;
esac
exit 0
`;
  const FAUX_GIT = `#!/bin/bash
echo "git $*" >>"$JOURNAL"
[ "$ECHEC" = git ] && exit 1
exit 0
`;
  let bin: string;
  let journal: string;
  beforeEach(() => {
    bin = mkdtempSync(join(tmpdir(), 'faux-bin-'));
    journal = join(bin, 'journal');
    writeFileSync(join(bin, 'docker'), FAUX_DOCKER, { mode: 0o755 });
    writeFileSync(join(bin, 'git'), FAUX_GIT, { mode: 0o755 });
  });
  afterEach(() => rmSync(bin, { recursive: true, force: true }));

  function reinitialiser(echec: string) {
    creer('ideal-test');
    const r = lancer(['reinitialiser', 'ideal-test'], 'ideal-test\n', {
      DRY_RUN: '0',
      PATH: `${bin}:${process.env.PATH}`,
      JOURNAL: journal,
      ECHEC: echec,
    });
    let appels: string[] = [];
    try {
      appels = readFileSync(journal, 'utf8').trim().split('\n');
    } catch {
      // aucun appel
    }
    return { ...r, appels };
  }

  it('enchaîne git, sauvegarde, copie vérifiée, arrêt, vidage, down -v puis up', () => {
    const r = reinitialiser('');
    expect(r.code, r.sortie).toBe(0);
    const resume = r.appels.map((a) =>
      a.startsWith('git ') ? 'git' : (/ (ps|exec|cp|stop|run|down|up) /.exec(`${a} `)?.[1] ?? a),
    );
    expect(resume).toEqual(['git', 'git', 'git', 'ps', 'exec', 'cp', 'stop', 'run', 'down', 'up']);
  });

  for (const [echec, attendu] of [
    ['git', /./],
    ['ps', /doit être démarrée/],
    ['exec', /./],
    ['cp', /./],
    ['cp-vide', /n'a pas été copiée/],
    ['cp-ancienne', /n'a pas été copiée/],
    ['stop', /./],
    ['run', /./],
  ] as const) {
    it(`s’arrête sans down -v si « ${echec} » échoue`, () => {
      const r = reinitialiser(echec);
      expect(r.code).not.toBe(0);
      expect(r.sortie).toMatch(attendu);
      expect(r.appels.filter((a) => / down/.test(a))).toEqual([]);
      if (echec !== 'run') expect(r.appels.filter((a) => / run /.test(a))).toEqual([]);
      // Les services ne sont arrêtés qu'après la copie vérifiée des sauvegardes.
      if (!['stop', 'run'].includes(echec))
        expect(r.appels.filter((a) => / stop /.test(a))).toEqual([]);
    });
  }
});
