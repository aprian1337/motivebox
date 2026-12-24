# Studio and the operations console as static files behind Caddy, which also gets the certificates.
FROM node:22-bookworm-slim AS build
RUN corepack enable && corepack prepare pnpm@12.21.0 --activate
WORKDIR /app
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/ packages/
COPY apps/ apps/
COPY assets/ assets/
RUN pnpm install --frozen-lockfile \
  && pnpm --filter @motivebox/contracts run build \
  && pnpm --filter @motivebox/compositions run build \
  && pnpm --filter @motivebox/studio run build \
  && pnpm --filter @motivebox/admin run build

FROM caddy:2-alpine
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/apps/studio/dist /srv/studio
COPY --from=build /app/apps/admin/dist /srv/admin
