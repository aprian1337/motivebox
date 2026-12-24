# Run Motivebox for other people

This puts Studio, the operations console, the server, the renderer and PostgreSQL on one server with
HTTPS. Media goes to Cloudflare R2. It is enough for the private beta.

You need a Linux server with Docker, 4 CPU cores and 8 GB of memory, two DNS names, and an R2 bucket.

## 1. Domains

Point two names at the server, for example `studio.example.com` and `ops.example.com`. The console
needs a name of its own. In Cloudflare, set both to "DNS only": the server gets its own certificates
and counts sign-in attempts per visitor address.

`motivebox.aprian1337.dev` now shows the demo from Cloudflare Workers. You can keep it as the public
page and use another name for the real Studio.

## 2. R2

Create a bucket and an API token that can read and write only that bucket. Then add this CORS policy to
the bucket, so the timeline can draw the voice:

```json
[{ "AllowedOrigins": ["https://studio.example.com"], "AllowedMethods": ["GET"], "AllowedHeaders": ["*"] }]
```

## 3. Settings and start

```bash
cp .env.cloud.example .env.cloud    # fill it in
docker compose --env-file .env.cloud -f docker-compose.cloud.yml up -d --build
```

Keep a copy of `VAULT_KEY` somewhere safe and apart from the database backups. Without it nobody can
open the provider keys that creators saved.

## 4. The first operator

```bash
docker compose --env-file .env.cloud -f docker-compose.cloud.yml exec motivebox-server \
  motivebox-server admin-link --email you@example.com --name "Your name"
```

Open the link, choose a password, and scan the code with an authenticator app. The link works once. Invite
creators from the Invitations page and send each of them their link.

## 5. Backups

```bash
bash scripts/backup-local.sh --database-only
```

Run it every day with cron and copy the folder to another place. Files in R2 are not part of it. To
restore, stop `motivebox-server`, then run `bash scripts/restore-local.sh --database-only <folder>`.

## Updates

```bash
git pull
docker compose --env-file .env.cloud -f docker-compose.cloud.yml up -d --build
```

Jobs that were running continue from their last saved step.

## Try it first on your computer

`pnpm dev:cloud` runs the same mode with stand-ins for R2 and the AI provider. `PG_ADMIN_URL=... pnpm
test:cloud` checks that workspaces cannot reach each other.
