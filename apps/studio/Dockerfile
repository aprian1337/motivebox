FROM node:22-bookworm-slim AS base
RUN corepack enable && corepack prepare pnpm@12.21.0 --activate
WORKDIR /app

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/contracts/ packages/contracts/
COPY packages/compositions/ packages/compositions/
COPY packages/ui/ packages/ui/
COPY apps/studio/ apps/studio/

RUN pnpm install --frozen-lockfile \
  && pnpm --filter @motivebox/contracts run build \
  && pnpm --filter @motivebox/compositions run build

EXPOSE 5173
ENV VITE_API_PROXY_TARGET=http://motivebox-server:8080
CMD ["pnpm", "--filter", "@motivebox/studio", "run", "dev"]
