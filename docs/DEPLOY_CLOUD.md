# Run Motivebox for other people

This puts Studio, the operations console, the server, the renderer and PostgreSQL on one server with
HTTPS. Media goes to Cloudflare R2. It is enough for the private beta.

You need a Linux server, two DNS names, and an R2 bucket. With 4 CPU cores and 8 GB of memory exports are quick. With
2 cores and 2 GB it works too: the install script then gives the renderer less memory and 4 GB of swap, and exports
take longer.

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

## Voice

Narration works without any key: the renderer carries Supertonic 3, a voice for 31 languages. A minute of
speech takes about 40 seconds on 2 cores and 330 MB of memory, which it gives back afterwards. Creators pick
it under Identity as "Motivebox, free". Its license allows paid hosting and asks that its use restrictions
reach your users, see `workers/renderer/VOICE-NOTICE.md`. Put them in your terms of service.

## 3. Install from GitHub Actions

`.github/workflows/package.yml` builds the images, installs them on a clean machine, makes a video there, and on
`main` puts the same images on your server. The server never builds anything.

1. On the new server, as root, paste the contents of `scripts/prepare-server.sh`. It installs Docker, adds swap,
   makes a user `motivebox` for the deployments, and prints two secrets. Use a plain terminal: assistants built
   into some terminals hide private keys.
2. On GitHub, under Settings, Secrets and variables, Actions, add:
   `SERVER_KNOWN_HOSTS`, `SERVER_SSH_KEY` (both printed by the script), `R2_ACCESS_KEY_ID`,
   `R2_SECRET_ACCESS_KEY` and `TUNNEL_TOKEN`. The last one is on the page of your tunnel in the Cloudflare
   dashboard: the long text after `--token` in the install command. Nothing else is needed here:
   AI, payments and email are set up in the console, see step 5. Until then everything works except the AI, which
   says so and charges nothing.
   A workspace invited with its own AI keys does not need yours: its owner presses Connect under Connections in Studio.
3. Set your domains and R2 bucket in the `deploy` job of the workflow. Only port 22 must be open.
4. Run the workflow "Package and deploy" on `main`. From then on every push does it.

The server makes the other secrets itself and keeps them in `/opt/motivebox/.env.cloud`. `VAULT_KEY` locks the provider keys that creators saved, so keep a copy:
on the server, `sed -n 's/^VAULT_KEY=//p' /opt/motivebox/.env.cloud` shows it, and it goes into a GitHub secret named
`VAULT_KEY`. Each deployment says whether the copy matches. A new server takes it over; a server that has a key always
keeps its own.

Visitors arrive through a Cloudflare Tunnel (`docker-compose.tunnel.yml`), so other programs can keep the ports 80 and
443. The tunnel sends both domains to `http://web:80`. Without `TUNNEL_TOKEN` the web container takes the ports
80 and 443 itself and gets its own certificates; then point both domains at the server.

Without GitHub Actions, copy the repository to the server and run `bash scripts/install-server.sh` there. It asks for
the settings and builds the images itself, which needs about 8 GB of memory.

## 4. The first operator

On the server, as root:

```bash
bash /opt/motivebox/scripts/operator-link.sh you@example.com "Your name"
```

Open the link, choose a password, and scan the code with an authenticator app. The link works once. Invite
creators from the Invitations page. Once Resend is set up (section 5) the console can email them the link;
until then, pass on each link yourself.

A forgotten password is replaced from the sign-in page of the console, by email. That needs Resend and an
authenticator that still works. If either is missing, run the command above again with the same address: that link
replaces the password and the authenticator.

## 5. AI, email, payments and sign-up

A super admin sets these up in the console, under Services. Each page lists the steps, checks what you enter with
the service itself, and stores it encrypted with `VAULT_KEY`. It works at once, on every server, without a
restart. Keys are never shown again, only their last four signs, and the audit log says who changed what.

What was set in `.env.cloud` (`OPENROUTER_API_KEY`, `ELEVENLABS_API_KEY`, `RESEND_API_KEY`, `EMAIL_FROM`,
`MIDTRANS_*`, `DODO_*`, `PEXELS_API_KEY`, `PIXABAY_API_KEY`, `FOOTAGE_CONTACT`, `MOTIVEBOX_SIGNUP`) still counts
until something is saved in the console. The domains, the bucket, the tunnel and the server's own secrets stay in the
file: the server needs them before it can open the database.

**OpenRouter** carries all the AI of workspaces that pay with credits. Under **AI models** there
are four levels (Saver, Balanced, Smart, Best). You pick the model behind each, and the level each step starts at.
Creators can choose another level for a step, which moves its credits. The level you start a step at always costs
the normal credits, so look at the Money page after a change.

With the settings so far only people you invite can come in. To sell credits and Studio Passes, add Resend and at
least one of the two payment services, then open **Sign-up**.

**Resend** sends invitations, confirmation links, receipts and reminders. Verify a domain there first. Sign-up
stays closed without it.

**Midtrans** takes QRIS and bank transfers:

1. Create an account and save the *sandbox* server key in test mode.
2. In the Midtrans dashboard, under Settings, Payment, set the notification URL to
   `https://studio.example.com/api/v1/webhooks/midtrans`.
3. Buy a pack in Studio and pay it with the Midtrans payment simulator. The
   credits must arrive, and the payment must show as paid on the console's Payments page.
4. When Midtrans has approved your business, save the production key in live mode. Set the notification URL in the production dashboard too.

**Dodo Payments** takes cards in dollars, for customers outside Indonesia. Dodo is the seller there: it
adds the sales tax, sends the invoice and pays out to you.

1. Create an account. Under Products, add one product for a single payment with "Pay what you want" on
   and a minimum of $1. Motivebox sends the price with each order. Copy its id.
2. Create an API key in test mode and copy it.
3. Add a webhook to `https://studio.example.com/api/v1/webhooks/dodo` for the payment, refund and
   dispute events, and copy its signing secret (`whsec_...`).
4. Leave "Adaptive pricing" off. A payment in another currency cannot be matched to its order.
5. Save all three in the console and buy a pack in US dollars with one of Dodo's test cards. When Dodo has
   approved your business, replace the key, the product and the secret with the live ones in live mode.

Buyers see rupiah or dollars, whichever suits where they are, and can switch when both are set up.

The server also asks Midtrans and Dodo about every open payment by itself, so a lost notification only delays the
credits. A payment that does not match its order is never paid out: it waits under "Needs a look" in the
console. Refunds are made in the Midtrans or Dodo dashboard, then recorded in the console.

The Services page of the console shows what is set up and what is missing. The Money page shows the
margin per month, plan and pack. Look at it before you change a price.

## 6. Google: sign-in and YouTube

Optional. One OAuth client lets people sign in with Google and connect their YouTube channel. Without it
neither button shows. In the console, open Services, then Google: the page lists the steps with your exact
addresses, checks the client with Google and stores its secret encrypted. It works at once, without a
restart. `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in the server's settings do the same, and a client
from the console comes first.

Signing in asks only for the name and email, which needs no review by Google. For YouTube, turn on "YouTube
Data API v3" in the same project and pass Google's verification of `youtube.upload` and `youtube.readonly`
before you offer it to customers. Until then a warning shows and at most 100 people can connect. An app that
is still in testing also loses each YouTube permission after 7 days, so publish it.

Google allows 100 uploads per day for one Google Cloud project, all workspaces together.

## 7. Camera footage

Works without any key: clips and photos come from Wikimedia Commons, and photos of space and the Earth from
NASA. Creators are never asked for a key. Only files that may be used to earn money and may be changed are
shown (public domain, CC0, CC BY and NASA's own pictures).

Wikimedia asks programs to say who runs them, and slows down or blocks those that don't. Put an email address
or a page of yours there, in the console under Services, Pexels and Pixabay (with GitHub Actions it also
stands in `package.yml` as `FOOTAGE_CONTACT`). It is sent with
each request to Wikimedia, and to nobody else.

Two stock libraries find more, each with a free key for the whole server:

1. Create a free account at https://www.pexels.com/api/ and copy the key.
2. Create a free account at https://pixabay.com/api/docs/ and copy the key shown there.
3. Save both on the same page of the console.

Pexels allows 200 requests an hour and 20,000 a month, Pixabay 100 a minute, all workspaces together. Ask
Pexels for more before you invite many people. Results are kept for 24 hours, as Pixabay asks.

## 8. Messages about problems

In the console, open Services, then Telegram, and follow the three steps. The bot writes when a job is stuck, exports
fail, the storage or the server does not answer, AI costs several times a usual day, a payment does not add up, or the
daily copy of the database is missing. With Resend set up, super admins and ops get the same by email.

`.github/workflows/uptime.yml` checks both addresses from outside every half hour. Change them there when yours are
different. GitHub sends its email about a failed run to whoever last changed the schedule.

## 9. Backups

Every day at 20:17, by the clock of the server, the database is saved twice: in `backups` on the server, which keeps
two weeks, and in the R2 bucket as `backups/database-<day>.sql.gz`. There is one name for each day of the month, so R2
keeps a month and nothing has to be cleaned up. The copy is read back and compared. `backups/last-run.log` says how
the last one went, and the console says so when there is no copy from the last two days. Each update makes one too.
To make one now, run `bash scripts/backup-offsite.sh`.

To go back, run `bash scripts/restore-offsite.sh <day>`, for example `07`. It saves what is there now, stops the
server, puts the copy in place and starts the server again. 
After losing a server, prepare a new one as in part 3, replace the secrets `SERVER_SSH_KEY` and `SERVER_KNOWN_HOSTS`,
and run "Package and deploy". Then run the workflow "Restore the database" with the day you want. Do both on the same
day: from the next night on the new server saves its own copies. The secret `VAULT_KEY` has to be there before the
first deployment. Without it everything comes back except the provider keys that creators saved, which they then enter
again.

Keep the bucket private: no public address and no domain of its own. The copies hold the email addresses of everybody
who signed up. The media files are only in R2 and are not copied anywhere else.

## Long videos

The renderer makes an episode in parts of about 15 seconds and keeps finished parts on disk, in the volume
`renderer_work`. After a small change only the parts that changed are made again, and an export that was
interrupted goes on where it stopped. `RENDER_PARTS_MB` says how much room they may take: 1024 is about 30
minutes of video, and 0 keeps none. Exports take turns between parts, so a short one does not wait for a long
one to end.

## Several servers

One server is enough for a long time: exports are the heavy part, and they run in the renderer. For
more room, or so that a crash of one server goes unnoticed, set `MOTIVEBOX_SERVERS=2` and start again.
The web container finds all of them by itself. Each works on up to `MOTIVEBOX_WORKER_CONCURRENCY` jobs
and holds ten more connections to PostgreSQL than that, which allows 100 in all.

Valkey tells every server about the progress of jobs. It stores nothing. When it is down, PostgreSQL
does the same work.

To use more than one machine, point `DATABASE_URL` and `VALKEY_URL` (`rediss://` for TLS) at shared
services and give all servers the same secrets, the same `.env.cloud` and the same R2 bucket.

## Updates

Push to `main`. Jobs that were running continue from their last saved step.

## Try it first on your computer

`pnpm dev:cloud` runs the same mode with stand-ins for R2, the AI provider, Midtrans and
Resend. `PG_ADMIN_URL=... pnpm
test:cloud` checks that workspaces cannot reach each other, and `PG_ADMIN_URL=... pnpm test:commerce` checks
that every credit and payment adds up.
