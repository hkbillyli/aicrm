# ---- build stage ----
# NPM_REGISTRY defaults to a mirror that is reliably reachable from cloud
# servers with flaky routes to registry.npmjs.org.
FROM node:22-bookworm-slim AS build
ARG NPM_REGISTRY=https://registry.npmmirror.com
# Force IPv4: broken IPv6 routes on some clouds cause hangs/resets.
ENV NODE_OPTIONS=--dns-result-order=ipv4first
RUN npm config set registry "${NPM_REGISTRY}"
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund --fetch-retries=8 --fetch-retry-mintimeout=20000 --fetch-retry-maxtimeout=120000 --fetch-timeout=600000
COPY . .
RUN npm run build

# ---- runtime: serve the SPA and proxy the API ----
FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80