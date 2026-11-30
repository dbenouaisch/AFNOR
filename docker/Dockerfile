# Image de l'application (Next.js, sortie « standalone »). Trois cibles :
#   runner   (défaut) : l'application, utilisateur non root, sans outils de build
#   migrator           : applique les migrations Prisma (job unique au déploiement)
#   worker             : traitements de nuit (surveillance des imports, évaluation des scores)
# Construire depuis la racine du dépôt : docker build -f docker/Dockerfile .

ARG NODE_VERSION=22
ARG PNPM_VERSION=12.23.0

FROM node:${NODE_VERSION}-alpine AS base
ARG PNPM_VERSION
RUN npm install -g pnpm@${PNPM_VERSION}
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Variable factice : `prisma generate` et le build n'ouvrent aucune connexion à la base.
ENV DATABASE_URL="postgresql://build:build@localhost:5432/build" \
    NEXT_TELEMETRY_DISABLED=1
RUN pnpm build

FROM build AS migrator
# Migrations, puis mise à jour idempotente du référentiel NF 518 (critères, engagements, paramètres par défaut).
CMD ["sh", "-c", "pnpm exec prisma migrate deploy && pnpm referentiel:maj"]

FROM build AS worker
ENV NODE_ENV=production \
    WORKER_BATTEMENT=/tmp/worker-battement
RUN addgroup -S app && adduser -S app -G app && chown -R app:app /app
USER app
# Sain tant que le worker a fini un tour (une minute) dans les trois dernières minutes.
HEALTHCHECK --interval=60s --timeout=5s --start-period=90s --retries=3 \
  CMD find /tmp/worker-battement -mmin -3 | grep -q . || exit 1
CMD ["pnpm", "exec", "tsx", "src/worker/index.ts"]

FROM node:${NODE_VERSION}-alpine AS runner
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
WORKDIR /app
RUN addgroup -S app && adduser -S app -G app
COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
COPY --from=build --chown=app:app /app/public ./public
USER app
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD wget -q -O /dev/null http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "server.js"]
