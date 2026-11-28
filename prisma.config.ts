import { defineConfig } from 'prisma/config';

// Prisma 7 ne charge plus .env tout seul : on le lit ici si le fichier existe (développement local).
try {
  process.loadEnvFile('.env');
} catch {
  // Pas de .env (CI, Docker) : DATABASE_URL vient de l'environnement.
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url: process.env.DATABASE_URL,
  },
});
