import { type Server, createServer } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { AntivirusClamd, creerAntivirus } from './clamav';
import { AntivirusSimule } from './antivirus';

// Faux clamd : lit un flux INSTREAM et répond selon le contenu reçu.
function fauxClamd(): Promise<{ serveur: Server; port: number; recu: Buffer[] }> {
  const recu: Buffer[] = [];
  const serveur = createServer((s) => {
    let tampon = Buffer.alloc(0);
    s.on('data', (d) => {
      tampon = Buffer.concat([tampon, d]);
      if (!tampon.subarray(0, 10).equals(Buffer.from('zINSTREAM\0'))) return;
      let pos = 10;
      const contenu: Buffer[] = [];
      while (pos + 4 <= tampon.length) {
        const n = tampon.readUInt32BE(pos);
        if (n === 0) {
          const tout = Buffer.concat(contenu);
          recu.push(tout);
          s.end(tout.includes('VIRUS') ? 'stream: Eicar-Test-Signature FOUND\0' : 'stream: OK\0');
          return;
        }
        if (pos + 4 + n > tampon.length) return;
        contenu.push(tampon.subarray(pos + 4, pos + 4 + n));
        pos += 4 + n;
      }
    });
  });
  return new Promise((r) =>
    serveur.listen(0, '127.0.0.1', () =>
      r({ serveur, port: (serveur.address() as { port: number }).port, recu }),
    ),
  );
}

describe('ClamAV (protocole INSTREAM)', () => {
  let serveur: Server | undefined;
  afterEach(() => new Promise<void>((r) => (serveur ? serveur.close(() => r()) : r())));

  it('accepte un fichier sain, y compris plus grand qu’un bloc', async () => {
    const f = await fauxClamd();
    serveur = f.serveur;
    const gros = Buffer.alloc(200_000, 'a');
    expect(await new AntivirusClamd('127.0.0.1', f.port).analyser(gros)).toEqual({ sain: true });
    expect(f.recu[0]!.length).toBe(200_000);
  });
  it('refuse un fichier infecté', async () => {
    const f = await fauxClamd();
    serveur = f.serveur;
    const r = await new AntivirusClamd('127.0.0.1', f.port).analyser(Buffer.from('xx VIRUS xx'));
    expect(r.sain).toBe(false);
    expect(r.motif).toContain('infecté');
  });
  it('refuse le fichier si le démon est injoignable (échec fermé)', async () => {
    const r = await new AntivirusClamd('127.0.0.1', 1, 500).analyser(Buffer.from('a'));
    expect(r.sain).toBe(false);
    expect(r.motif).toContain('indisponible');
  });
  it('choisit l’antivirus selon l’environnement', () => {
    expect(creerAntivirus({ NODE_ENV: 'development' })).toBeInstanceOf(AntivirusSimule);
    expect(creerAntivirus({ NODE_ENV: 'production', CLAMAV_HOST: 'clamav' })).toBeInstanceOf(
      AntivirusClamd,
    );
    expect(() => creerAntivirus({ NODE_ENV: 'production' })).toThrow(/ClamAV/);
  });
});
