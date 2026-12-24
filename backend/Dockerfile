# Production/Docker release build of motivebox-server
# IMPORTANT: `dev-cli-providers` is NEVER enabled here.
FROM rust:1.97-bookworm AS builder
WORKDIR /app/backend
COPY backend/ ./
# The caches keep an update from compiling every dependency again. They are not part of the image.
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    --mount=type=cache,target=/app/backend/target \
    cargo build --release --locked --bin motivebox-server \
 && cp target/release/motivebox-server /usr/local/bin/motivebox-server

FROM debian:bookworm-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl && rm -rf /var/lib/apt/lists/*
RUN useradd -m -u 10001 motivebox && mkdir -p /data/media /app/config && chown -R motivebox:motivebox /data/media /app
WORKDIR /app
COPY --from=builder /usr/local/bin/motivebox-server /usr/local/bin/motivebox-server
COPY config/ /app/config/
COPY assets/audio/ /app/assets/audio/
COPY assets/cast/ /app/assets/cast/
USER motivebox
EXPOSE 8080
ENTRYPOINT ["motivebox-server"]
CMD ["--mode", "all"]
