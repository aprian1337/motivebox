# Isolated Motivebox Remotion + FFmpeg Renderer Container
# Zero database credentials, zero AI API keys, non-root user.
FROM node:22-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    chromium \
    ffmpeg \
    fonts-noto-core \
    ca-certificates \
  && rm -rf /var/lib/apt/lists/*

RUN corepack enable && corepack prepare pnpm@12.21.0 --activate

WORKDIR /app
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/contracts/ packages/contracts/
COPY packages/compositions/ packages/compositions/
COPY workers/renderer/ workers/renderer/
COPY assets/audio/ assets/audio/

RUN pnpm install --frozen-lockfile \
  && pnpm --filter @motivebox/contracts run build \
  && pnpm --filter @motivebox/compositions run build \
  && pnpm --filter @motivebox/renderer run build

RUN useradd -m -u 10002 renderer && chown -R renderer:renderer /app
USER renderer

ENV PORT=4001
ENV MAX_CONCURRENT_RENDERS=1
ENV CHROME_EXECUTABLE_PATH=/usr/bin/chromium
ENV AUDIO_ASSETS_DIR=/app/assets/audio

EXPOSE 4001
CMD ["node", "workers/renderer/dist/server.js"]
