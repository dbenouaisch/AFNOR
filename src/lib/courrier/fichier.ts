import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Courrier, ServiceCourrier } from './types';

/**
 * Développement sans serveur de messagerie : le message est écrit dans un fichier texte du dossier
 * `.courriers-dev/` (ignoré par git) et résumé dans la console du serveur.
 */
export class CourrierFichier implements ServiceCourrier {
  constructor(private readonly dossier: string) {}

  async envoyer(c: Courrier): Promise<void> {
    await mkdir(this.dossier, { recursive: true });
    const fichier = join(this.dossier, `${Date.now()}-${randomUUID().slice(0, 8)}.txt`);
    await writeFile(fichier, `À : ${c.a}\nObjet : ${c.objet}\n\n${c.texte}\n`, 'utf8');
    console.info(`[courrier-dev] message pour ${c.a} écrit dans ${fichier}`);
  }
}
