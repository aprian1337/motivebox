# Isolated Motivebox Remotion + FFmpeg Renderer Container
# Zero database credentials, zero AI API keys, non-root user.
FROM node:22-bookworm-slim AS build

RUN corepack enable && corepack prepare pnpm@12.21.0 --activate

WORKDIR /app
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/contracts/ packages/contracts/
COPY packages/compositions/ packages/compositions/
COPY workers/renderer/ workers/renderer/

# Only what the renderer needs, first with the build tools and then without them.
RUN pnpm install --frozen-lockfile --filter "@motivebox/renderer..." \
  && pnpm --filter "@motivebox/renderer..." run build \
  && rm -rf node_modules packages/*/node_modules workers/*/node_modules \
  && pnpm install --frozen-lockfile --prod --offline --filter "@motivebox/renderer..." \
  && cd node_modules/.pnpm/onnxruntime-node@*/node_modules/onnxruntime-node/bin/napi-v6 \
  && rm -rf darwin win32 "linux/$(node -p 'process.arch === "x64" ? "arm64" : "x64"')"

# The license of the built-in voice travels with it.
ADD https://huggingface.co/Supertone/supertonic-3/raw/main/LICENSE workers/renderer/voice/LICENSE
RUN chmod 644 workers/renderer/voice/LICENSE && grep -qi "attachment a" workers/renderer/voice/LICENSE

FROM node:22-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    chromium \
    ffmpeg \
    fonts-noto-core \
    ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && useradd -m -u 10002 renderer \
  && mkdir /work && chown renderer /work

WORKDIR /app
# Owned by root, so the renderer cannot change its own code.
COPY --from=build /app/ ./
COPY assets/audio/ assets/audio/
USER renderer

ENV PORT=4001
ENV MAX_CONCURRENT_RENDERS=1
ENV CHROME_EXECUTABLE_PATH=/usr/bin/chromium
ENV AUDIO_ASSETS_DIR=/app/assets/audio

EXPOSE 4001
CMD ["node", "workers/renderer/dist/server.js"]
