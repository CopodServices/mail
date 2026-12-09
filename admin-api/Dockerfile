# cPOD Mail admin API. Build from the repository root (it is a workspace member):
#   docker build -f admin-api/Dockerfile -t copod-mail-admin-api .

FROM rust:1-slim-bookworm AS builder

WORKDIR /app

COPY . .

RUN cargo build --release --locked --bin admin-api

FROM debian:bookworm-slim AS runtime

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY --from=builder /app/target/release/admin-api /usr/local/bin/admin-api

EXPOSE 8090

# Migrates the admin database on start; `admin-api migrate` only migrates.
CMD ["admin-api"]
