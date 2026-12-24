# Production/Docker release build of motivebox-server
# IMPORTANT: `dev-cli-providers` is NEVER enabled here.
FROM rust:1.88-bookworm AS chef
RUN cargo install cargo-chef --locked
WORKDIR /app

FROM chef AS planner
COPY backend/ ./backend/
WORKDIR /app/backend
RUN cargo chef prepare --recipe-path recipe.json

FROM chef AS builder
COPY --from=planner /app/backend/recipe.json /app/backend/recipe.json
WORKDIR /app/backend
RUN cargo chef cook --release --recipe-path recipe.json
COPY backend/ /app/backend/
RUN cargo build --release --bin motivebox-server

FROM debian:bookworm-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl && rm -rf /var/lib/apt/lists/*
RUN useradd -m -u 10001 motivebox && mkdir -p /data/media /app/config && chown -R motivebox:motivebox /data/media /app
WORKDIR /app
COPY --from=builder /app/backend/target/release/motivebox-server /usr/local/bin/motivebox-server
COPY config/ /app/config/
COPY assets/audio/ /app/assets/audio/
COPY assets/cast/ /app/assets/cast/
USER motivebox
EXPOSE 8080
ENTRYPOINT ["motivebox-server"]
CMD ["--mode", "all"]
