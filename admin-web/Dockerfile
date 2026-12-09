# syntax=docker/dockerfile:1

# cPOD Mail admin panel: a static, client-rendered SolidStart site served by nginx, which
# also reverse-proxies /api/* to the admin API. There is no Node server.

# Vite runs on Node (SolidStart v2 needs >= 24; the prerender step fails under Bun's
# HTTP client). Bun is only the package manager that reads bun.lock.
FROM node:24-slim AS deps
RUN npm install -g bun@1.4.2
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

FROM node:24-slim AS build
RUN npm install -g bun@1.4.2
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN bun run build

FROM nginx:1.27-alpine AS runtime
COPY --from=build /app/.output/public /usr/share/nginx/html
# Substituted into the config template when the container starts, so the API
# can move without rebuilding the bundle. A bare origin, no trailing slash.
ENV ADMIN_API_URL=http://admin-api:8090
ENV NGINX_ENVSUBST_FILTER="^ADMIN_API_URL$"
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
RUN rm -f /etc/nginx/conf.d/default.conf
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1
