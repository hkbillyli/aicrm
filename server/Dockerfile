# ---- build stage ----
# NPM_REGISTRY defaults to a mirror that is reliably reachable from cloud
# servers with flaky routes to registry.npmjs.org. Override via the
# NPM_REGISTRY env var (see docker-compose.prod.yml / .env).
FROM node:22-bookworm-slim AS build
ARG NPM_REGISTRY=https://registry.npmmirror.com
# Force IPv4: broken IPv6 routes on some clouds cause hangs/resets.
ENV NODE_OPTIONS=--dns-result-order=ipv4first
# openssl is needed for Prisma engine detection on slim images
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
RUN npm config set registry "${NPM_REGISTRY}"
# Prisma engines are fetched from the same mirror family (default: npmjs,
# which is unreachable from some cloud networks).
ENV PRISMA_ENGINES_MIRROR=https://registry.npmmirror.com/-/binary/prisma
WORKDIR /app
COPY package*.json ./
COPY prisma ./prisma
RUN npm ci --no-audit --no-fund --fetch-retries=8 --fetch-retry-mintimeout=20000 --fetch-retry-maxtimeout=120000 --fetch-timeout=600000
RUN npx prisma generate
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# ---- runtime: zero network access needed ----
# node_modules is copied from the build stage and pruned offline, so the
# server never downloads packages at runtime-image build time twice.
FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
COPY package*.json ./
COPY prisma ./prisma
COPY --from=build /app/node_modules ./node_modules
RUN npm prune --omit=dev
COPY --from=build /app/dist ./dist
EXPOSE 3001
# apply pending migrations, then start the API
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/index.js"]