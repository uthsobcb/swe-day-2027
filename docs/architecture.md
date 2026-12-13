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
- Human-readable references (`SWE-P-711953`) come from atomic counters, scrambled by a fixed permutation so they don't reveal registration counts. They are labels, never credentials.

## Frontend integration plan

The UI already depends only on `EventService` (`services/contracts.ts`). Today `services/index.ts` exports `mockService`, which runs against a localStorage store. Integration means adding `services/http.ts`, which implements the same interface with `fetch('/api/v1/…')`, switching `services/index.ts` to it, and replacing `useSession`/`useServiceQuery`'s dependency on the demo store with a session query plus an explicit invalidation counter. Methods that exist only for the demo (`switchDemoUser`, `simulateApproval`) stay behind `ENABLE_DEMO_MODE`.

Role names differ: the frontend `Role` (`admin`, `coordinator`, `volunteer`, `team_leader`) is a UI concept. The backend uses the roles in `permissions.ts`, and the HTTP adapter maps between them. `team_leader` is derived from team leadership, not granted.

| EventService group | Backend endpoints | Phase |
|---|---|---|
| auth: `login`, `logout`, `getSession`, `requestPasswordReset`, `resetPassword`, `changePassword`, `verifyEmail` | Auth.js `signIn`/`signOut`, `/api/v1/auth/*` | 1 (API done), UI in 2 |
| `registerParticipant` | `/auth/register` + `/registrations` | 2 |
| participant profile, segments, notifications, favourites | `/participants/me/*`, `/segments/*`, `/notifications/*` | 2, 4, 7 |
| tickets, `verifyTicket`, `checkInParticipant`, `listCheckIns` | `/tickets/*`, `/check-ins/*`, `/admin/tickets/*` | 3 |
| teams, submission forms, submissions, rule acknowledgement | `/teams/*`, `/submissions/*`, `/segments/:slug/acknowledge-rules`, `/admin/forms/*`, `/admin/teams/*`, `/admin/submissions/*` | 4 |
| admin segments, payments, participants, staff, audit | `/admin/segments/*`, `/admin/payments/*`, `/payments/*`, `/admin/participants/:id/*`, `/admin/staff/*`, `/admin/permissions`, `/admin/audit-logs/*` | 5 |
| judges, rubrics, evaluations, results | `/admin/rubrics/*`, `/admin/judges/*`, `/admin/evaluations/*`, `/admin/results/*`, `/judge/*`, `/results/me`, `/public/results` | 6 |
| announcements, schedule, certificates, analytics | `/admin/announcements`, `/admin/schedule`, `/certificates/*`, `/admin/analytics/*` | 7 |

## Registration model (phase 2)

- **One active registration** per participant and event, enforced by a partial unique index on `{eventId, participantId}` for `draft|pending|confirmed`.
- **State machine** (`TRANSITIONS` in `registration.service.ts`): `draft → pending` (submit), `pending → confirmed | rejected`, `draft|pending|confirmed → cancelled`. A correction request keeps `pending` and sets `verificationStatus = correctionRequested`. The participant resubmits through the same `/submit` endpoint. Every transition is a conditional `findOneAndUpdate` on the expected current status, appends to `statusHistory`, and writes an audit record in the same transaction. PATCH can only change a draft's segment selection.
- **Status fields are independent:** `registrationStatus`, `paymentStatus` (`notRequired|pending|verified|waived|rejected|refunded`) and `verificationStatus`.
- **Confirmation** requires: pending status, no outstanding correction, payment `notRequired|verified|waived`, a verified email (if the event requires one), and an active account. With `manualApprovalRequired = false` it happens automatically on submit or on email verification. Otherwise a `registration.approve` holder confirms it. Segment registrations whose segment needs no approval are approved with it, and a confirmation email is queued.
- **Capacity:** `EventSettings.reservedCount` and `Segment.reservedCount` change only by conditional `$inc` (`reservedCount < limit`) inside the transaction, so concurrent requests can never overbook. Drafts hold nothing. Submitting reserves the event seat and segment seats. Reject and cancel release them. An unpaid pending registration releases its seat after `reservationHoldHours` (default 72) via `/api/v1/cron/reservations`.
- **Windows:** registration is open only when the switch is on **and** server time is inside the configured `opensAt/closesAt`. A segment additionally needs `publicationStatus = published` and `lifecycleStatus = registrationOpen`, so a stale status can never extend a deadline.
- **Fees** come only from `EventSettings.feeConfiguration.byCategory` (integer minor units, BDT default). They are snapshotted on submit. Nothing is configured yet, so every registration is currently free (`notRequired`).
- **Profile:** participants can edit contact and preference fields at any time. Identity fields (`fullName`, `studentId`, `university`, `participantCategory`) lock once organizers verify the registration.

## Tickets and check-in (phase 3)

- **Issuance:** `confirmRegistration` issues the ticket in the same transaction, after every precondition has passed. A unique index on `registrationId` allows one ticket per registration. Cancelling a confirmed registration revokes its ticket.
- **Credential:** a 256-bit random token. The QR carries `SWE27:<token>`. The database holds `sha256(token)` for lookup and an AES-256-GCM copy, bound to the ticket id and version, under `TICKET_ENCRYPTION_KEY`, so the owner can print it again. Only the owner's `/tickets/me` returns the payload, and only while the ticket is active. Staff responses never include the token, its hash or the ciphertext.
- **Reissue** rotates the credential on the same ticket and bumps `credentialVersion`. The old hash moves to `previousCredentialHashes`, so an old print scans as `REVOKED_TICKET`. Check-ins and entitlements are keyed by registration, so a reissue can't reset lunch or a T-shirt.
- **Verify, then confirm:** `/check-ins/verify` runs every rule and records nothing. It returns one of these codes:
  - `VALID`, `ALREADY_CHECKED_IN`, `ALREADY_COLLECTED`
  - `INVALID_TICKET`, `REVOKED_TICKET` (also covers suspended tickets), `EXPIRED_TICKET`
  - `REGISTRATION_PENDING`, `NOT_ELIGIBLE`, `CHECKPOINT_CLOSED`
  - `CHECKPOINT_ACCESS_DENIED` is returned as HTTP 403.

  `/check-ins/confirm` re-runs the same rules inside a transaction, then records the check-in. A refused confirm returns 409 with the code in `details[0].message`.
- **Duplicate prevention:**
  - Single-use checkpoints rely on a unique index on `CheckIn {registrationId, checkpointId, useNumber}`.
  - Resource checkpoints use `Entitlement.consumedQuantity`, which only moves by a conditional `$inc` below `allocatedQuantity`. The allocation is the checkpoint's `maximumUses`, or 1.
  - A client-supplied `idempotencyKey` makes retries return the original record.
  - Concurrency tests cover six simultaneous scans at entry and at lunch: exactly one succeeds.
- **Manual entry:** staff may type a ticket reference (`SWE-T-…`) or a participant reference (`SWE-P-…`). The check-in is recorded with method `manual`. Name search (`/check-ins/search`) is open to checkpoint staff only and returns a minimal card.
- **Checkpoints** are seeded: main entry, competition venue, lunch, T-shirt and concert. Organizers manage them through `/admin/checkpoints`, which needs the new `checkpoint.manage` permission. Volunteers are scoped to the checkpoints in their role assignment.
- **Network failure:** the scanner shows "could not verify, do not admit" and never assumes success. There is no offline mode.

## Teams and submissions (phase 4)

- **Team segments:** teams exist only where organizers set `teamRequired` or a participation type of `team` or `both`. There is no team size limit unless `maximumTeamSize` is configured; the platform never invents one.
- **One team per segment:** `SegmentRegistration.teamId` is the source of truth. Joining is a conditional update on `teamId: null`, so two simultaneous joins to different teams can't both succeed. `Team.members` is kept in step in the same transaction.
- **Capacity:** adding a member is a single conditional `$push` that requires `members.<max-1>` not to exist. Concurrency tests run four simultaneous joins for two places: exactly two succeed. Pending invitations count toward the size when inviting.
- **Joining:** by invitation (email or `SWE-P-…` reference) or by join code (`JOIN-` plus 8 symbols, 40 bits). Code preview and join are rate-limited per account. If the joiner isn't registered for the segment yet, they're registered first through the normal path (eligibility, window and capacity apply). The join code is shown only to members.
- **Access:** `requireTeamMembership` (in `team.service.ts`) admits members, and staff with `team.manage` in that segment. Everyone else gets 404. Leader-only actions (invite, remove, rename, transfer, disband) add a 403 for non-leaders. Transfer is conditional on the leader that was read, so two racing transfers can't both apply.
- **Freeze:** membership changes stop when the team is `locked`, when the segment's submission deadline has passed, or when the segment is completed. A team with a non-draft submission can't be disbanded. When a registration is cancelled, rejected or expires, its owner leaves every team: a departing leader hands over to the longest-standing member, and an emptied team is disbanded.
- **Forms:** one per segment. Coordinators with `segment.update` save drafts and publish. Each publish appends an immutable snapshot. Editing a published form starts the next version, while participants keep seeing the last published one. Publishing refuses file fields while `ENABLE_FILE_UPLOADS` is off. Conditions (`showIf`) may only point at earlier fields.
- **Submissions:** the owner is the participant's team if they have one, otherwise the participant. Segments that require a team refuse individual submissions. Answers are validated server-side against the published fields by `submission.rules.ts`, which checks types, options, URL and repository hosts, lengths and unknown keys. Drafts may leave required fields empty; submitting may not. Consecutive draft saves collapse into one version entry, and each submission appends one. Submit is conditional on `updatedAt`, so a teammate's save in between returns 409 instead of submitting answers nobody reviewed. Edits saved after submitting stay a working copy: staff responses carry the last submitted version's answers, and participants see `unsubmittedChanges` until they resubmit.
- **Review:** staff with `submission.review` move submissions to `underReview`, `changesRequested`, `accepted` or `rejected` along `REVIEW_TRANSITIONS`. Changes requested and rejected need a reason. Internal notes are returned to staff only. `evaluated` belongs to judging (phase 6).
- **Flags:** staff with `team.manage` flag a team with a reason (`/admin/teams/:id/flag`, audited). Flags are returned to staff only.
- **Emails:** an invitation queues a `teamInvitation` email to the invitee, and each submit queues a `submissionReceived` receipt to the person who submitted. Both go through the outbox in the same transaction.
- **Participant detail:** `/admin/teams` and `/admin/submissions` accept `participantId`, so the admin participant page lists that person's teams and submissions within the viewer's segment scope.

## Administration (phase 5)

- **Segments:** `/admin/segments` lists every segment the caller may configure (`segment.update` scope), drafts and archived included. `segment.create` holders create and duplicate; a duplicate copies configuration and the form's fields as a draft, never registrations, dates or fees. `PATCH /admin/segments/:id` applies only the fields that differ from the current state, so the settings page can send its whole form; every change except publishing needs a reason. Publishing, unpublishing and archiving also need `segment.publish`. `POST /admin/segments/:id/{publish|unpublish|archive|restore|duplicate|registration/open|registration/close|submissions/open|submissions/close}` are shortcuts for the same update. Capacity can't drop below the seats already held (conditional on `reservedCount`). A window can't be opened once its deadline has passed. Closing submissions sets the deadline to now, which also freezes team membership. Coordinators and judges are assigned on the staff page, not here. Every change clears the public cache.
- **Participants:** `POST /admin/participants/:id/{suspend|reactivate|notes|segments}` need `participant.update`. Suspending ends every session. Accounts with staff roles, and your own account, are refused (use the staff page). Notes live in `Participant.staffNotes` (`select: false`), so no participant-facing query returns them, and the audit log records only that a note was added. Assigning a segment goes through the normal registration path, so eligibility, window and capacity apply. The participant detail's activity log now includes account and participant actions.
- **Payments:** a `Payment` (`SWE-PAY-…`) is created in the same transaction as a registration submit that owes a fee. The amount comes from the server's fee snapshot. Provider `manual` only. The participant reports the method and transaction ID (`POST /payments/:id/evidence`, rate-limited). That queues it for finance staff and stops the unpaid seat hold from expiring; it never marks anything paid. A transaction ID is unique across payments. Staff `verify` and `reject` pending payments, `waive` pending or rejected ones (`payment.verify`), and `refund` verified ones only after the registration is cancelled (`payment.refund`). Everything but verify needs a reason. Nobody can decide on their own payment. The registration's `paymentStatus` mirrors the payment in the same transaction, and verify or waive confirms the registration when nothing else is outstanding.
- **Staff:** `/admin/staff` (needs `staff.manage`) lists people with active role assignments. `invite` creates the account and emails a one-time activation link, or adds the role to an existing account without touching its password. `POST /admin/staff/:id/roles` grants a role (`replace: true` revokes the others in the same transaction). `DELETE …/roles/:assignmentId` revokes one. `revoke-access` revokes all and signs the person out. Rules: `assertCanGrant` (no permission you don't hold; superAdmin and eventAdmin only by a superAdmin), segment and checkpoint roles need a non-empty scope, nobody changes their own access, and the last active super administrator can't be removed. That last check writes a shared guard document, so two admins revoking each other at once conflict instead of both succeeding. Role permissions are code (`server/config/permissions.ts`); `GET /admin/permissions` shows the matrix, and the admin matrix is read-only outside demo mode.
- **Audit:** `GET /admin/audit-logs/:id` returns one record with its redacted before and after states. There is no update or delete API.

## Judging and results (phase 6)

- **Rubrics:** one per segment, like forms: a working copy plus immutable published snapshots. Coordinators with `segment.update` edit and publish. Publishing needs at least one criterion and weights that add up to exactly 100. Editing a published rubric starts the next version.
- **Scoring (`server/modules/judging/scoring.ts`):** for each evaluation, weighted = Σ (awarded ÷ maximum) × weight, which runs 0–100, and raw = Σ awarded. Per submission, the result is `weighted_mean` = mean(weighted), `mean` = mean(raw) or `sum` = Σ raw, plus any manual adjustments. Every step rounds to 2 decimals, half away from zero. Points are 0 to the maximum, with at most 2 decimals. The server computes every total; the browser never sends one.
- **Assignments:** `judge.assign` holders (coordinators, in their segments) assign judges to submitted work, all or nothing. A judge needs an active judge role for that segment and can't judge their own or their team's work. Each active pair exists once (partial unique index). An assignment records the submitted version the judge reviews and moves the submission to `underReview`. Removing an assignment waives that judge and voids their evaluation.
- **Judges:** `/judge/assignments` returns only the caller's active assignments in segments their role still covers. Each has the submitted copy's answers, with no participant or team identity, and the judge's own evaluation, never anyone else's. Saving re-pins the draft to the latest published rubric. Submitting validates every criterion and required feedback against it, then locks the evaluation. The evaluation deadline, if set, is enforced. When every active assignment of a submission is submitted, the submission becomes `evaluated`.
- **Corrections:** reopening (with a reason) keeps the submitted revision in `revisions`, bumps `revision` and sends the submission back to `underReview`. Voiding lets the judge start again.
- **Results:** `ResultSet` holds the rules (aggregation, tie rule, minimum evaluations, awards, adjustments, feedback release) and the publication pointer. The admin view is a live calculation and never leaves staff APIs (`result.approve`). Approving requires every submission to have at least the minimum number of judges with all their evaluations submitted. It writes an immutable snapshot of `Result` rows under a new `calculationVersion`. Publishing (`result.publish`) is one conditional write that points `publishedVersion` at the approved snapshot. Unpublishing clears the pointer. Recalculating or reopening never changes a published snapshot. Changing rules, awards or adjustments sends approved results back to draft and is refused while published. Adjustments need a reason and are audited.
- **Ties:** `shared_rank` keeps equal scores on the same rank (1, 1, 3). `highest_max_criterion` orders them by the mean share of the heaviest criterion. Anything still equal shares a rank. Every shared rank is flagged `tied` for review.
- **Participants and public:** `/results/me` and `/public/results` read only the published snapshot. Judges' feedback is visible to the participant only after `feedbackReleased`, with judges shown as "Judge 1", "Judge 2" and so on. The public view has no per-judge numbers.

## Communication, schedule and certificates (phase 7)

- **Notifications:** one row per recipient, created by `notify(userIds, key, …)` inside the transaction of the change that causes it, so a rolled-back change notifies no one. The `(userId, dedupeKey)` unique index makes retries and repeated jobs harmless. Sources:
  - registration confirmed
  - payment verified or rejected
  - team invitation
  - submission changes requested, accepted or rejected
  - evaluation reopened (to the judge)
  - results published (after the publish write, plus an email)
  - certificate issued (plus an email)
  - schedule published
  - announcements

  `/notifications` returns only the caller's rows, newest first, paged with `?before=`. The portal badge polls `/notifications/unread-count` every 60 seconds and on navigation; there are no websockets.
- **Announcements:**
  - Statuses are draft, scheduled, published and archived. Text is plain (rendered as text), so there is no HTML to sanitize.
  - Audiences are resolved from current records:
    - all: participants with a pending or confirmed registration
    - segment: pending or approved segment registrations
    - team leaders and judges: optionally narrowed to one segment
    - volunteers
    - staff
  - Coordinators (`announcement.manage`, segment-scoped) may only target their segments' participants, team leaders and judges.
  - Publishing notifies the audience in the same transaction. `/api/v1/cron/announcements` publishes due scheduled ones, claiming each with a conditional write, so it never double-sends.
  - The participant feed (`/announcements`) is computed from the reader's current audiences. `/public/announcements` shows only "all" announcements.
- **Schedule editing:**
  - Requires `segment.publish` (event admins). `PUT /admin/schedule/:key` creates a draft or updates an activity, and `DELETE` archives it.
  - Edits to a published activity go live immediately.
  - `POST /admin/schedule/status` with `published` publishes every draft and notifies registered participants; with `draft` it hides the schedule.
  - Favourites are the participant's starred activity keys (`/participants/me/favorites`). Only published activities can be starred.
- **Certificates:**
  - Statuses: eligible → approved → issued, and any of them → revoked. `certificate.issue` generates, approves and issues; `certificate.revoke` revokes (a reason is required).
  - "Generate eligible" creates records from data:
    - participation: a confirmed registration and an entry-checkpoint scan
    - competition: a confirmed registration and an approved segment registration
    - winner and achievement: members of a submission with an award in the segment's published results
    - special: refused, because there is no rule for it
  - One certificate per participant, type and segment (unique index), so duplicates can't be generated or issued.
  - Issuing requires `ENABLE_CERTIFICATES=true`. It snapshots the recipient's name and creates a random verification token, stored hashed and encrypted with `TICKET_ENCRYPTION_KEY`. It also notifies and emails the participant. Award certificates can only be issued while the results are still published.
  - The PDF (`/certificates/:id/pdf`) is generated on demand from the snapshot, for the owner only, and carries the verification link and a QR code.
  - `/public/certificates/verify/:token` returns only the reference, name, title and issue date, and returns `valid: false` once a certificate is revoked.

## Production hardening (phase 8)

- **Reference docs** are generated from the code by `npm run docs:generate`, and `tests/unit/openapi.test.ts` fails when they're stale:
  - `docs/openapi.json`: OpenAPI 3.1 for all 152 operations. Each one has a description, the permissions named in the route, request schemas from Zod (`z.toJSONSchema`), query parameters and the response envelope. It is served at `/api/v1/openapi`: open in development, staff with `audit.read` in production.
  - `docs/permissions.md`: the role × permission matrix.
  - `docs/database.md`: collections, references and indexes.
- **Deployment and operations:** `docs/deployment.md` covers environment, database setup, build, cron, health, the go-live checklist and load expectations. `docs/operations.md` covers backups and restore tests, incidents, emergency closure and revocation, scan failures, payment reconciliation, staff recovery and a retention proposal.
- **No demo code in production:** live builds alias `@/services/mock` and `@/mocks/seed` to empty stand-ins (`next.config.ts`), so the mock service and fictional seed data never ship. This was checked by searching the built chunks.
- **Rate limits** were added for QR verify and confirm (900 per 15 minutes per staff account, well above a gate's pace), manual check-in lookup, final submission and public certificate verification (per IP). All limits share counters through MongoDB across instances.
- **Indexes:** `tests/integration/indexes.test.ts` runs `explain()` on the busiest queries and fails on any collection scan. Partial unique indexes (`$type: "string"`) are only used when the query repeats that condition, so the join-code, team-name, check-in retry and certificate-token lookups now do. Added `Team.leaderParticipantId` and changed notifications to `{userId, _id}`.
- **Concurrency and authorization** (`tests/integration/hardening.test.ts`):
  - one ticket however many confirmations race;
  - one verification however many finance staff click at once;
  - one submitted version however many final submits race;
  - an invitation acceptance and a join-code join racing for the last team slot: one wins;
  - revoked roles, bumped sessions and suspended accounts lose access on the next request;
  - judges can't edit rubrics;
  - `submit()` re-checks ownership itself, in addition to the route's owner-only load.

## Running locally

```
cp .env.example .env.local          # fill the three secrets and MONGODB_URI (replica set)
npm run db:indexes && npm run db:seed -- --dev && npm run admin:create -- --email you@example.com --name "You"
npm run dev                         # live mode; set NEXT_PUBLIC_DEMO_MODE=true for the old in-browser demo
```

Emails are printed to the server log in development (no `RESEND_API_KEY`). Run the outbox with `curl -H "authorization: Bearer $CRON_SECRET" localhost:3000/api/v1/cron/outbox`. Schedule `/api/v1/cron/outbox` every minute, `/cron/announcements` every few minutes and `/cron/reservations` hourly.

## Phase status

**Phase 1 (done):** env validation, connection, core models, index script, admin bootstrap, error, response and logging utilities, Auth.js authentication, authorization helpers, auth API, health endpoints, outbox and email, security headers.

**Phase 2 (done):**
- Models: Venue, Segment, ScheduleActivity, Registration, SegmentRegistration.
- `db:seed` is idempotent and preserves organizer edits. `db:migrate` records each migration it applies and skips destructive ones unless confirmed. Its migration list is empty for now.
- Public API (event, segments, schedule, venues, speakers, sponsors, registration-status) is cached with a `'use cache'` tag.
- Registration API, including sign-up and registration in one transaction.
- Participant API: profile, dashboard, segments, schedule with conflict detection.
- Segment register and withdraw.
- Admin registrations: filtered and searched list, detail, approve, reject, correction, cancel, per-record bulk actions. Admin participant detail.
- Frontend: `services/http.ts` live `EventService`, session store, live verify-email, activation and reset links. Demo-only UI is hidden unless `NEXT_PUBLIC_DEMO_MODE=true`, which production refuses.

**Phase 3 (done):**
- Models: Ticket, Checkpoint, CheckIn, Entitlement.
- Ticket API: own ticket, PDF and status; admin list, detail, suspend, revoke, reactivate and reissue.
- Check-in API: assigned checkpoints, verify, confirm, recent, stats and search; checkpoint admin.
- Frontend: live ticket page with server-generated PDF download, scanner, ticket admin and participant detail ticket. The demo watermark and demo hints show only in demo mode.

**Phase 4 (done):**
- Models: Team, TeamInvitation, SubmissionForm, Submission. Rule acknowledgement uses the existing `SegmentRegistration.rulesAcknowledgedAt`.
- Team API: my teams and invitations, create, view, rename, invite, respond, preview and join by code, leave, remove member, transfer leadership, disband. Admin team list and status.
- Submission API: my submissions, published form, save draft, view, submit. Admin forms (draft, publish), submission list, review status, internal notes.
- Frontend: the Teams, Submissions and Rule acknowledgement methods in `services/http.ts` are live. The participant segment workspace shows the real team and submission. Admin form builder, team and submission tables use the API.
- Tests: `tests/unit/submission-rules.test.ts`, `tests/integration/teams.test.ts`, `tests/integration/submissions.test.ts`, and `tests/integration/routes.test.ts`, which drives route handlers over `Request` with the session stubbed (CSRF, 401/403/404, body limits, envelopes).

**Phase 5 (done):**
- Models: Payment. `Participant.staffNotes`.
- API: admin segments (list, create, view, update, action shortcuts, duplicate), participant suspend, reactivate, notes and segment assignment, payments (participant list and evidence; admin list, view, verify, reject, waive, refund), staff (list, view, invite, grant, revoke, revoke access), permission matrix, audit record detail.
- Frontend: `getSegments({ includeUnpublished })` and `getSegment(slug, { includeUnpublished })` use the admin API. Segment create, duplicate and settings, payments, account status, notes, segment assignment and staff are live. The staff modal gained a checkpoint picker for volunteer roles. Demo-only copy on the payments and staff screens shows only in demo mode.
- Tests: `tests/integration/admin.test.ts` (scopes, escalation, the last super administrator under concurrent revocation, capacity and deadline guards, payment flow, note privacy) and more route tests.

**Phase 6 (done):**
- Models: Rubric, JudgeAssignment, Evaluation, ResultSet, Result.
- API: admin rubrics (view, save draft, publish), judges (list, assign, remove), evaluations (list per submission, reopen, void), results (live view, rules and awards, adjust, approve, publish, unpublish, return to draft); judge assignments, rubric, save and submit evaluation; participant `/results/me`; `/public/results`.
- Frontend: rubric builder, judge assignment, judge queue and scoring, results admin, the admin submission list's judges and progress, and participant results are live.
- Tests: `tests/unit/scoring.test.ts` (rounding, bounds, totals, aggregation, ties) and `tests/integration/judging.test.ts` (conflict of interest, judge isolation, server totals, locking, deadlines, approval gating, snapshot publication, reopen history, waived judges).

**Phase 7 (done):**
- Models: Notification, Announcement, Certificate, plus participant favourites.
- API: notifications (list, unread count, read, read all); announcements (admin create, update, publish, schedule, unschedule, archive, audience count; participant feed; public feed); admin schedule editing and publishing; favourites; certificates (admin list, generate, approve, issue, revoke; participant list and PDF; public verification); cron job `announcements`.
- Frontend: notifications, the unread badge, the dashboard announcements, schedule favourites, schedule editing, the announcements admin, and certificates (admin and portal) are live. `LATER` in `services/http.ts` is empty.
- Tests: `tests/integration/engagement.test.ts`.

**Phase 8 (done):** reference docs and the staleness test, deployment and operations docs, demo code kept out of live builds, extra rate limits, the index test, and concurrency and authorization tests.

**Known gaps:**
- Phase 8:
  - No browser end-to-end tests (Playwright). The spec's eight scenarios are covered at the service level across the integration tests, not by clicking through the UI.
  - No load test has been run; `docs/deployment.md` says how to run one on staging.
  - No error-monitoring provider is integrated; logs are structured and carry a request ID.
  - There is no in-app OpenAPI viewer. The JSON loads into any OpenAPI tool.
  - Report exports are CSV files built in the browser from admin lists. There are no server-side export endpoints with their own rate limit.
  - Data retention periods are a proposal awaiting the institution's approval and aren't enforced automatically.
- Phase 7:
  - The live operations page and reports page build their figures in the browser from the existing admin endpoints. The spec's dedicated `/admin/live/*` and `/admin/reports/*` endpoints (generated, downloadable reports) aren't built.
  - There's no deadline-reminder job and no notifications for ticket revocation or team membership changes. Announcements don't send email.
  - Announcement attachments aren't supported. Rich text isn't either; messages are plain text.
  - There's no public page for certificate verification. The link opens the JSON endpoint.
  - Special certificates can't be generated, and there's no way to create a single certificate by hand.
  - Schedule editing has no separate `schedule.manage` permission; it uses `segment.publish`.
  - The certificate PDF uses a standard font, so names outside Latin-1 lose those characters (as with tickets).
- Phase 6:
  - Judging is always anonymous: judges never receive participant or team identity. There is no per-segment switch to reveal it.
  - The judge admin page lists judges from staff role assignments; judges are added on the staff page (there is no separate `POST /admin/judges`). Judge organization isn't stored.
  - Evaluation deadlines can be set through the API, but the assign dialog doesn't offer one yet.
  - The public results endpoint isn't used by a public page yet.
- Phase 5:
  - There's no participant payment screen yet; `GET /payments/me` and `POST /payments/:id/evidence` exist. With no fees configured, every registration is free, so no payment records are created.
  - No online payment provider: `/payments/initiate` and webhooks arrive with one, once official merchant credentials and policies exist.
  - Role permissions can't be edited at runtime; that is deliberate. Extra per-assignment permissions exist in the API but not in the UI.
  - `GET /admin/participants` (list) and `PATCH /admin/participants/:id` aren't built: the registrations list already searches and filters participants, and admins don't edit profiles. Per-segment analytics and participant lists (`/admin/segments/:id/analytics|participants`) are also left out; the dashboard and the registrations filter cover them.
  - Assigning a segment can't bypass a closed registration window or full capacity.
- Phase 4:
  - Judges (phase 6) must score the last `submitted` entry in `versions`, as staff views already do.
  - Judge assignment (`assignJudges`) is phase 6. Flags can't be cleared yet; flagging again replaces the reason.
  - The admin participant detail drops a team submission once that person leaves the team.
  - Route tests cover a representative set of handlers, not every route.
- Phase 3:
  - The PDF uses a standard font, so characters outside Latin-1 (for example Bangla names) are dropped from the PDF. The HTML ticket shows them.
  - The scanner's checkpoint picker is the static list in `config/demo.ts`, matched to the seeded slugs. A volunteer who picks a checkpoint they aren't assigned to gets a permission error.
  - There is no admin UI for checkpoints or for manual entitlement corrections yet; the checkpoint API exists.
  - The ticket venue shows "To be announced" until `config/event.ts` has a venue.
- The admin registrations table fetches every page, because the existing table filters client-side. Move the filters to the API if numbers grow far past ~2,000.
- Profile photos are local previews only. Uploads arrive with storage, and the initials avatar is used meanwhile.
- UI flows were verified through the API and a production build, not by clicking through a browser.
- `requireJudgeAssignment` and `requireEventScope` arrive with judging (phase 6). Google sign-in and a strict script CSP are still open from phase 1.
