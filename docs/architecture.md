# SWE-DAY 2027 backend architecture

A modular monolith inside the existing Next.js app. There are no extra services: MongoDB (replica set) is the only stateful dependency, and Resend and S3 are optional adapters.

## Layout

```
app/api/auth/[...nextauth]/   Auth.js sign-in / sign-out / session (CSRF-protected by Auth.js)
app/api/v1/**/route.ts        thin REST handlers: parse → authorize → call service → return data
server/
  config/       env.ts (zod, validated on first use), permissions.ts (roles → permissions)
  database/     connection.ts (pooled, hot-reload safe), transaction.ts
  models/       Mongoose schemas + indexes, one file per collection
  modules/      business services per domain (auth, audit, …); no HTTP here
  security/     authentication (Auth.js + getActor), authorization, csrf, rate-limit, token, password
  integrations/ email (Resend REST), queue (transactional outbox)
  utils/        errors, response (route wrapper), logger, identifiers, pagination
scripts/        db:indexes, admin:create
tests/          unit/ (pure), integration/ (real replica set via mongodb-memory-server)
```

`server/**` must never be imported from client components. Modules that touch secrets or the DB import `server-only`.

## Request lifecycle

`route()` in `server/utils/response.ts` wraps every v1 handler:

1. Request ID (accepts a well-formed inbound `x-request-id`, otherwise generates one).
2. CSRF: for non-GET requests, `Origin` (or `Sec-Fetch-Site`) must match `APP_URL`. Cron and webhooks opt out and authenticate with secrets.
3. `connectDb()`: one pooled connection per process, cached on `globalThis`.
4. Handler: `c.actor()` → guard (`requirePermission`, `requireOwnership`, …) → `c.body(strictSchema)` → service.
5. Envelope `{ success, data, meta: { requestId } }`, or `{ success: false, error: { code, message, details } }`. `Cache-Control: private, no-store` by default.

Every thrown value goes through `toAppError`. Duplicate key → 409, Zod → 422, cast → 400, Mongo network → 503, anything else → a generic 500. Stack traces and driver messages stay in the logs.

## Authentication

- Auth.js v5 Credentials provider with JWT sessions in an HttpOnly, SameSite=Lax cookie (Secure and `__Secure-` prefixed over HTTPS).
- Passwords: Argon2id (m=19 MiB, t=2, p=1). An unknown email still runs one verify, so response timing doesn't reveal which accounts exist.
- The JWT carries only `uid` and `sv` (session version). `getActor()` re-reads the user and their role assignments from MongoDB on every request. Suspension, a password change, "sign out everywhere", or a revoked or expired role takes effect on the next request. Stale role claims are never trusted.
- Email verification, password reset and activation tokens are 256-bit random values. Only their SHA-256 is stored. They are single-use (atomic `findOneAndUpdate` on `usedAt: null`) and short-lived, and a TTL index removes them after expiry.
- Recovery endpoints (`forgot-password`, `resend-verification`) return 202 whether or not the account exists.
- Login is rate-limited per IP and per account. The other auth endpoints are limited per IP, and per account where an email is given.

## Authorization

`server/config/permissions.ts` maps each role to its permissions and a scope (`global`, `segment` or `checkpoint`). A user's `RoleAssignment` documents turn into grants. `can(actor, permission, { segmentId | checkpointId })` is deny-by-default: a scoped grant matches only when the requested resource is inside its scope, and an empty scope list grants nothing. Ownership failures return 404, so they don't reveal that other people's records exist. `assertCanGrant` blocks privilege escalation: only a super admin grants `superAdmin` or `eventAdmin`, and nobody grants a permission they don't hold.

## Reliability

- Transactions (`withTransaction`) wrap every multi-document change. The callback may be retried, so side effects go through the **outbox** inside the same transaction.
- The outbox worker (`/api/v1/cron/outbox`, `Authorization: Bearer $CRON_SECRET`) leases jobs atomically and retries with exponential backoff up to `maxAttempts`, then marks them `dead`. Payloads that carry one-time links are scrubbed after delivery. Without `RESEND_API_KEY`, development logs emails; production fails the job rather than pretend it sent.
- Rate limits live in MongoDB (one atomic upsert per hit, TTL cleanup), so every instance shares them. No Redis needed.
- Human-readable references (`SWE-P-000001`) come from atomic counters. They are labels, never credentials.

## Frontend integration plan

The UI already depends only on `EventService` (`services/contracts.ts`). Today `services/index.ts` exports `mockService`, which runs against a localStorage store. Integration means adding `services/http.ts`, which implements the same interface with `fetch('/api/v1/…')`, switching `services/index.ts` to it, and replacing `useSession`/`useServiceQuery`'s dependency on the demo store with a session query plus an explicit invalidation counter. Methods that exist only for the demo (`switchDemoUser`, `simulateApproval`) stay behind `ENABLE_DEMO_MODE`.

Role names differ: the frontend `Role` (`admin`, `coordinator`, `volunteer`, `team_leader`) is a UI concept. The backend uses the roles in `permissions.ts`, and the HTTP adapter maps between them. `team_leader` is derived from team leadership, not granted.

| EventService group | Backend endpoints | Phase |
|---|---|---|
| auth: `login`, `logout`, `getSession`, `requestPasswordReset`, `resetPassword`, `changePassword`, `verifyEmail` | Auth.js `signIn`/`signOut`, `/api/v1/auth/*` | 1 (API done), UI in 2 |
| `registerParticipant` | `/auth/register` + `/registrations` | 2 |
| participant profile, segments, notifications, favourites | `/participants/me/*`, `/segments/*`, `/notifications/*` | 2, 4, 7 |
| tickets, `verifyTicket`, `checkInParticipant`, `listCheckIns` | `/tickets/*`, `/check-ins/*`, `/admin/tickets/*` | 3 |
| teams, submission forms, submissions | `/teams/*`, `/submissions/*`, `/admin/forms/*` | 4 |
| admin registrations, payments, participants, staff, audit | `/admin/*` | 5 |
| judges, rubrics, evaluations, results | `/admin/judges`, `/judge/*`, `/admin/rubrics/*`, results | 6 |
| announcements, schedule, certificates, analytics | `/admin/announcements`, `/admin/schedule`, `/certificates/*`, `/admin/analytics/*` | 7 |

## Phase status

**Phase 1 (done):** env validation, connection, core models (User, Participant, RoleAssignment, AuditLog, Counter, AuthToken, RateLimitBucket, Outbox, EventSettings), index script, admin bootstrap, error/response/logging utilities, Auth.js authentication, authorization helpers, auth API, health endpoints, outbox and email, security headers.

**Known gaps, deliberately deferred:**
- `requireTeamMembership`, `requireJudgeAssignment` and `requireEventScope` arrive with the Team, JudgeAssignment and multi-event models (phases 4, 6). The `requireOwnership` pattern they build on is in place.
- The frontend still runs on the mock service. The auth API is ready, but switching only the login screen would split the session between two systems, so the swap happens with the HTTP `EventService` in Phase 2.
- The verify-email screen collects a 6-digit code, while the backend sends a link token. Phase 2 makes the screen read `?token=`.
- "Email me a sign-in link" sign-up is implemented as an activation link that sets a password. True magic-link login is not built.
- Google sign-in is not wired. It's optional, and safe account linking needs a verified-email flow.
- The CSP covers framing, base URI, form action and objects only. A full script-src policy needs nonces for GSAP and Next inline scripts.
- `db:seed` and `db:migrate` arrive in Phase 2, when there is event data to seed.
