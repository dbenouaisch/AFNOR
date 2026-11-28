import { SignJWT } from 'jose';
import { getDb } from '../src/lib/db';

// Test de charge léger (développement ou recette, jamais production) : environ 90 utilisateurs simultanés sur
// les écrans les plus lourds. Usage : pnpm charge [URL] [secondes] [simultanés]
//   ex. pnpm build && pnpm start, puis pnpm charge http://127.0.0.1:3000 20 30
// Les sessions sont fabriquées avec SESSION_SECRET pour des comptes qui n'ont pas besoin du double facteur
// (MFA_OBLIGATOIRE=0 en développement). Les latences sont celles d'un serveur local : à rejouer sur le VPS.

const base = process.argv[2] ?? 'http://127.0.0.1:3000';
const secondes = Number(process.argv[3] ?? '20');
const simultanes = Number(process.argv[4] ?? '30');

async function main() {
  if (process.env.NODE_ENV === 'production') throw new Error('Interdit en production.');
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error('SESSION_SECRET manquant (charger .env).');
  const db = getDb();
  const utilisateurs = await db.utilisateur.findMany({
    where: { actif: true, email: { endsWith: '@demo.test' } },
    select: { id: true, versionJeton: true, roleGlobal: true },
  });
  await db.$disconnect();
  if (utilisateurs.length === 0) throw new Error('Aucun compte de démonstration (pnpm db:seed).');
  const cle = new TextEncoder().encode(secret);
  const sessions = await Promise.all(
    utilisateurs.map(async (u) => ({
      u,
      cookie: `session=${await new SignJWT({ v: u.versionJeton })
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(u.id)
        .setIssuedAt()
        .setExpirationTime('1h')
        .sign(cle)}`,
    })),
  );
  // Contrôleur, référent, directeur régional : pas de double facteur obligatoire, donc pas de redirection vers /securite.
  const globaux = sessions.filter(
    (s) => s.u.roleGlobal && !['ADMIN', 'SIEGE_QUALITE'].includes(s.u.roleGlobal),
  );
  const pages = [
    '/reseau',
    '/centres',
    '/imports',
    '/mes-centres',
    '/notifications',
    '/api/health',
  ];

  const mesures = new Map<string, number[]>();
  let erreurs = 0;
  const redirections = new Map<string, number>();
  const fin = Date.now() + secondes * 1000;
  async function travailleur(i: number) {
    while (Date.now() < fin) {
      const s = (globaux.length ? globaux : sessions)[i % (globaux.length || sessions.length)]!;
      const page = pages[Math.floor(Math.random() * pages.length)]!;
      const t = performance.now();
      try {
        const r = await fetch(base + page, { headers: { cookie: s.cookie }, redirect: 'manual' });
        await r.arrayBuffer();
        if (r.status >= 500) erreurs++;
        // 3xx : redirection normale (accès refusé à une page que ce rôle ne voit pas) ; 307 vers /connexion = session invalide.
        if (r.status >= 300 && r.status < 500) {
          const loc = r.headers.get('location') ?? '';
          redirections.set(
            `${page} → ${r.status} ${loc}`,
            (redirections.get(`${page} → ${r.status} ${loc}`) ?? 0) + 1,
          );
        }
        (mesures.get(page) ?? mesures.set(page, []).get(page)!).push(performance.now() - t);
      } catch {
        erreurs++;
      }
      await new Promise((r) => setTimeout(r, 200 + Math.random() * 800)); // temps de lecture
    }
  }
  await Promise.all(Array.from({ length: simultanes }, (_, i) => travailleur(i)));

  const pct = (a: number[], p: number) =>
    [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))]!;
  let total = 0;
  console.log(`Charge : ${simultanes} utilisateurs simultanés pendant ${secondes} s sur ${base}`);
  for (const [page, m] of [...mesures].sort()) {
    total += m.length;
    console.log(
      `${page.padEnd(16)} ${String(m.length).padStart(5)} requêtes  p50 ${pct(m, 0.5).toFixed(0)} ms  p95 ${pct(m, 0.95).toFixed(0)} ms`,
    );
  }
  for (const [k, n] of [...redirections].sort()) console.log(`  redirection : ${k} (${n} fois)`);
  console.log(`Total : ${total} requêtes, ${erreurs} erreur(s) 5xx ou réseau.`);
  if (erreurs > 0) process.exit(1);
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
