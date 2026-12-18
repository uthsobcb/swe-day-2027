# Deployment

The app is one Next.js service plus MongoDB. It runs on **Vercel with MongoDB Atlas** or on **a Node.js server (VPS) with a MongoDB replica set**. Either way the app keeps nothing on local disk. Tickets, PDFs and certificates are generated on request, and uploads stay off until object storage exists.

## 1. Requirements

- Node.js 22 or newer and npm.
- MongoDB 7 or newer running as a **replica set**. Transactions need one; an Atlas cluster always is one. On a VPS, a single-node replica set works (`--replSet rs0` and `rs.initiate()` once).
- HTTPS in production. Vercel provides it. On a VPS, put a TLS-terminating proxy (Caddy or nginx) in front. Auth.js uses `__Secure-` cookies over HTTPS, and `Strict-Transport-Security` is sent in production.
- A sending domain verified with Resend, to send real email.

## 2. Environment

Copy `.env.example`. On a server, set the variables in the host's secret store, never in git. `server/config/env.ts` validates them at startup and refuses to start when something is wrong.

| Variable | Notes |
|---|---|
| `NODE_ENV` | `production`. |
| `APP_URL` | The public origin, e.g. `https://sweday.example.edu.bd`. Used in email links, verification links and the CSRF origin check. |
| `MONGODB_URI`, `MONGODB_DB_NAME` | Replica-set URI. Use a database user limited to this database. |
| `AUTH_SECRET` | `openssl rand -base64 32`. |
| `TICKET_ENCRYPTION_KEY` | `openssl rand -base64 32` (exactly 32 bytes). Encrypts ticket QR credentials and certificate verification tokens. **Never rotate it after tickets are issued**; existing QR codes and certificate links would stop decrypting. |
| `CRON_SECRET` | `openssl rand -base64 32`. Must differ from every other secret; startup checks this. |
| `RESEND_API_KEY`, `EMAIL_FROM` | Both or neither. Without them, production fails email jobs instead of pretending they were sent. |
| `ENABLE_CERTIFICATES` | `true` only when organizers are ready to issue certificates. |
| `ENABLE_PAYMENTS` | Keep `false` until fees are confirmed. Manual verification works without a provider. Online providers need `PAYMENT_*`. |
| `ENABLE_FILE_UPLOADS` | Keep `false`. Uploads need object storage (`STORAGE_*`), which isn't implemented. |
| `ENABLE_DEMO_MODE`, `NEXT_PUBLIC_DEMO_MODE` | Must be `false`. Production refuses to start with them on, and live builds leave the demo service and its fictional data out of the bundle. |

## 3. Database setup (once per environment)

Run from a machine that can reach the database, with the production environment loaded:

```
npm ci
npm run db:indexes                 # production runs with autoIndex off; creates missing indexes, never drops
npm run db:migrate                 # applies pending migrations; destructive ones need --confirm-destructive
npm run db:seed                    # event, venues, segments, schedule from config/*; registration stays closed
ADMIN_PASSWORD='…' npm run admin:create -- --email admin@… --name "…"
```

Run `db:indexes` and `db:migrate` again on every deployment that changes models. Both are idempotent.

After seeding, an administrator signs in and checks every event fact before opening registration: date, venue, fees, capacities, deadlines and segments. The seed never invents dates, fees or prizes; unknown values stay empty.

## 4. Build and run

**Vercel:** import the repository, set the environment variables for Production (and Preview, against a separate database), and deploy. The default build command `next build` is correct.

**VPS:**

```
npm ci && npm run build
NODE_ENV=production npm start      # port 3000 behind the TLS proxy; run under systemd or pm2
```

### CI/CD (GitHub Actions → VPS)

`.github/workflows/ci.yml` runs typecheck, lint and the test suite on every pull request and push. A push to `main` that passes is deployed:

1. The runner connects over SSH with a deploy-only key (`DEPLOY_SSH_KEY`, host pinned by `DEPLOY_KNOWN_HOSTS`, plus `DEPLOY_HOST`/`DEPLOY_USER`).
2. On the server that key is listed in `~/.ssh/authorized_keys` as `command="/home/uthsob/swe-day-2027/deploy/deploy.sh",restrict …`. It can run that script and nothing else: no shell, no forwarding.
3. `deploy/deploy.sh` resets the checkout to `origin/main`, builds the image, runs `db:indexes` and `db:migrate`, starts the new `app` container next to the old one, and removes the old one once the new one is healthy, so visitors see no downtime. If the new container never turns healthy it is removed, the old one keeps serving, and the job fails.
4. The workflow then checks `/api/v1/health/readiness` through the public URL.

Secrets stay in `deploy/.env` on the server (untracked, so the reset keeps it). To rotate the deploy key: generate a new one, replace the line in `authorized_keys`, and update `DEPLOY_SSH_KEY` with `gh secret set`.

## 5. Background jobs

Jobs are HTTP endpoints protected by `Authorization: Bearer $CRON_SECRET`. Each one is lease-based or conditional, so overlapping or retried runs are safe.

| Job | Endpoint | Suggested schedule |
|---|---|---|
| Email outbox | `GET /api/v1/cron/outbox` | every minute |
| Scheduled announcements | `GET /api/v1/cron/announcements` | every 5 minutes |
| Expired seat reservations | `GET /api/v1/cron/reservations` | hourly |

- **Vercel:** Vercel Cron sends `Authorization: Bearer $CRON_SECRET` automatically. Add a `crons` entry in `vercel.json` per job. Every-minute schedules need a paid plan; on Hobby, use an external scheduler.
- **VPS or any external scheduler:** `curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://…/api/v1/cron/outbox` from cron or systemd timers.

## 6. Health and monitoring

- `GET /api/v1/health`: liveness, no dependencies.
- `GET /api/v1/health/readiness`: `200 ready` or `503 unavailable` after pinging the database. Point the load balancer or uptime monitor here.
- Logs are structured JSON lines on stdout/stderr, with a `requestId` per request (returned as the `x-request-id` header and `meta.requestId`). Secrets and personal fields are redacted. Forward stdout to the platform's log drain.
- Alert on: 5xx rate, readiness failures, `outbox job failed` and `dead` jobs, `request denied` spikes (401/403/429), and Atlas or replica-set alerts.
- No error-monitoring provider is integrated. Add one only with scrubbing that keeps participant data and tokens out.

## 7. Security checklist before going live

- [ ] HTTPS only; `APP_URL` uses `https://`.
- [ ] Each secret is unique and random, and only the deployment platform holds it.
- [ ] Database user is limited to this database. Network access is limited to the app (Atlas IP access list or VPC peering).
- [ ] `db:indexes` has run (uniqueness constraints are part of correctness, not only speed).
- [ ] Exactly the intended super administrators exist (`/admin/staff`).
- [ ] Demo mode is off (startup enforces this).
- [ ] Payments, uploads and certificates are enabled only when their configuration is real.
- [ ] Backups are scheduled and one restore has been tested (see operations.md).
- [ ] `/api/v1/openapi` is reachable only by staff in production (it is, via `audit.read`).

## 8. Load expectations

The design limits are: participant registration is a few writes per person in a transaction; check-in is one conditional insert per scan; rate limits share counters through MongoDB across instances. No load test has been run against a deployed instance. Run one on staging before the event. Use k6 or autocannon against `/api/v1/check-ins/confirm` with real staff sessions, and against `/api/v1/public/*`, at about three times the expected gate throughput. Watch p95 latency and Atlas CPU.
