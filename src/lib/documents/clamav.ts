import { connect } from 'node:net';
import { z } from 'zod';
import { type Antivirus, AntivirusSimule } from './antivirus';

// Client du démon ClamAV (clamd) par le protocole INSTREAM, sans dépendance : le conteneur `clamav` de la pile de
// production reçoit le fichier en blocs et répond « OK » ou « <signature> FOUND ». Si le démon est injoignable,
// le fichier est REFUSÉ (échec fermé) : un dépôt non analysé ne passe jamais.

const BLOC = 64 * 1024;

export class AntivirusClamd implements Antivirus {
  constructor(
    private readonly hote: string,
    private readonly port = 3310,
    private readonly delaiMs = 30_000,
  ) {}

  analyser(contenu: Buffer): Promise<{ sain: boolean; motif?: string }> {
    return new Promise((resoudre) => {
      const reponse: Buffer[] = [];
      let fini = false;
      const terminer = (r: { sain: boolean; motif?: string }) => {
        if (fini) return;
        fini = true;
        socket.destroy();
        resoudre(r);
      };
      const indisponible = () =>
        terminer({
          sain: false,
          motif: 'Analyse antivirus indisponible : réessayez dans un instant.',
        });

      const socket = connect({ host: this.hote, port: this.port });
      socket.setTimeout(this.delaiMs, indisponible);
      socket.on('error', indisponible);
      socket.on('data', (d) => reponse.push(d));
      socket.on('close', () => {
        const texte = Buffer.concat(reponse).toString('utf8').replace(/\0/g, '').trim();
        if (texte.endsWith('OK')) return terminer({ sain: true });
        if (texte.includes('FOUND'))
          return terminer({ sain: false, motif: 'Fichier infecté détecté.' });
        indisponible();
      });
      socket.on('connect', () => {
        socket.write('zINSTREAM\0');
        for (let i = 0; i < contenu.length; i += BLOC) {
          const morceau = contenu.subarray(i, i + BLOC);
          const taille = Buffer.alloc(4);
          taille.writeUInt32BE(morceau.length);
          socket.write(taille);
          socket.write(morceau);
        }
        socket.write(Buffer.alloc(4)); // bloc de longueur 0 : fin du flux
      });
    });
  }
}

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  CLAMAV_HOST: z.string().min(1).optional(),
  CLAMAV_PORT: z.coerce.number().int().positive().optional(),
});

/** ClamAV si `CLAMAV_HOST` est défini ; antivirus simulé en développement ; refus de démarrer en production sans ClamAV. */
export function creerAntivirus(
  source: Record<string, string | undefined> = process.env,
): Antivirus {
  const e = schema.parse(source);
  if (e.CLAMAV_HOST) return new AntivirusClamd(e.CLAMAV_HOST, e.CLAMAV_PORT);
  if (e.NODE_ENV === 'production') {
    throw new Error('En production, ClamAV est obligatoire (variable CLAMAV_HOST).');
  }
  return new AntivirusSimule();
}
