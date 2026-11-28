import type { PrismaClient } from '@/generated/prisma/client';
import { JOUR_MS, jourUtc } from './calcul';

// Jeu de données SIMULÉ pour le développement : tant que la chaîne d'import (lot 5) n'existe pas, il fait
// vivre l'évaluation et les écrans. Les lignes sont marquées `simulee` et le code refuse la production.

/** Générateur pseudo-aléatoire déterministe (mulberry32) : mêmes données à chaque rejeu. */
function graine(texte: string): () => number {
  let h = 1779033703 ^ texte.length;
  for (let i = 0; i < texte.length; i++) {
    h = Math.imul(h ^ texte.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export async function genererMesuresSimulees(
  db: PrismaClient,
  options: { jours: number; fin?: Date; sansDonneesRecentes?: string[] },
): Promise<number> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Les mesures simulées sont interdites en production.');
  }
  const fin = jourUtc(options.fin ?? new Date());
  const [centres, regles] = await Promise.all([
    db.centre.findMany({ where: { actif: true }, select: { id: true, nom: true } }),
    db.regle.findMany({ where: { actif: true }, select: { id: true } }),
  ]);
  const lignes: {
    regleId: string;
    centreId: string;
    jour: Date;
    numerateur: number;
    denominateur: number;
    simulee: boolean;
  }[] = [];
  for (const c of centres) {
    const alea = graine(c.nom);
    // Niveau de base du centre : de 55 % à 98 %, avec une pente (amélioration ou dérive) sur la période.
    const base = 55 + alea() * 43;
    const pente = (alea() - 0.5) * 0.1;
    const stop = options.sansDonneesRecentes?.includes(c.nom) ? 6 : 0;
    for (const r of regles) {
      const a = graine(`${c.nom}|${r.id}`);
      const ecart = (a() - 0.5) * 16;
      for (let k = options.jours - 1; k >= stop; k--) {
        const jour = new Date(fin.getTime() - k * JOUR_MS);
        const niveau = Math.max(5, Math.min(100, base + ecart + pente * (options.jours - k)));
        const den = 2 + Math.floor(a() * 6);
        let num = 0;
        for (let i = 0; i < den; i++) if (a() * 100 < niveau) num++;
        lignes.push({
          regleId: r.id,
          centreId: c.id,
          jour,
          numerateur: num,
          denominateur: den,
          simulee: true,
        });
      }
    }
  }
  await db.mesure.deleteMany({ where: { simulee: true } });
  for (let i = 0; i < lignes.length; i += 5000) {
    await db.mesure.createMany({ data: lignes.slice(i, i + 5000) });
  }
  return lignes.length;
}
