# ---- build stage ----
# NPM_REGISTRY defaults to a mirror that is reliably reachable from cloud
# servers with flaky routes to registry.npmjs.org.
#
# NOTE: the build context is the REPOSITORY ROOT (see docker-compose.prod.yml)
# so the git metadata is available and the footer can embed the commit hash.
FROM node:22-bookworm-slim AS build
ARG NPM_REGISTRY=https://registry.npmmirror.com
# git reads the commit hash baked into the footer (vite.config.ts)
RUN apt-get update -y && apt-get install -y --no-install-recommends git && rm -rf /var/lib/apt/lists/*
RUN npm config set registry "${NPM_REGISTRY}"
WORKDIR /app
COPY client/package*.json ./
# --loglevel=http makes the install visibly move in the build log
RUN npm ci --no-audit --no-fund --loglevel=http --fetch-retries=8 --fetch-retry-mintimeout=20000 --fetch-retry-maxtimeout=120000 --fetch-timeout=600000
COPY client/ ./
COPY .git ./.git
# commit hash for the footer; falls back to "unknown" outside a git checkout
RUN git rev-parse --short HEAD > .git-hash 2>/dev/null || echo unknown > .git-hash
RUN npm run build

# ---- runtime: serve the SPA and proxy the API ----
FROM nginx:1.27-alpine
COPY client/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80