# Production/Docker release build of motivebox-server
# IMPORTANT: `dev-cli-providers` is NEVER enabled here.
FROM rust:1.97-bookworm AS chef
RUN cargo install cargo-chef --locked
WORKDIR /app/backend

FROM chef AS planner
COPY backend/ ./
RUN cargo chef prepare --recipe-path recipe.json

# The dependencies are a layer of their own, so a change in our code does not compile them again.
FROM chef AS builder
COPY --from=planner /app/backend/recipe.json ./
RUN cargo chef cook --release --locked --recipe-path recipe.json
COPY backend/ ./
RUN cargo build --release --locked --bin motivebox-server

FROM debian:bookworm-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl && rm -rf /var/lib/apt/lists/*
RUN useradd -m -u 10001 motivebox && mkdir -p /data/media /app/config && chown -R motivebox:motivebox /data/media /app
WORKDIR /app
COPY --from=builder /app/backend/target/release/motivebox-server /usr/local/bin/motivebox-server
COPY config/ /app/config/
COPY assets/audio/ /app/assets/audio/
COPY assets/cast/ /app/assets/cast/
COPY assets/examples/ /app/assets/examples/
USER motivebox
EXPOSE 8080
ENTRYPOINT ["motivebox-server"]
CMD ["--mode", "all"]
