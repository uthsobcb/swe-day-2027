# Operations runbook

Procedures for the people running SWE-DAY 2027. Every staff action named here goes through the admin UI or API and is written to the audit log.

## Backups

- **Atlas:** turn on Cloud Backup (continuous or daily snapshots) and keep at least 7 days. Take an on-demand snapshot right before opening registration and on the morning of the event.
- **VPS:** run a nightly `mongodump --uri "$MONGODB_URI" --gzip --archive=swe-day-$(date +%F).gz` against a secondary. Copy it off the server, encrypted at rest.
- **Restore test (before registration opens, then monthly):** restore the latest backup into a *separate* database, run `npm run db:indexes` against it, start the app pointing at it, and check that a known participant, their ticket status and the audit log are present. Write down the date and the time it took.
- `TICKET_ENCRYPTION_KEY` is part of the backup in practice. Without it, restored ticket QR codes and certificate links can't be decrypted. Keep it in the secret store, and keep its backup copy separate from the database backups.

## Incident response

1. **Contain.** Depending on the problem: close registration (below), suspend the affected staff account (`/admin/staff` → revoke access, which signs them out everywhere), or revoke affected tickets.
2. **Find the scope.** Search the audit log (`/admin/audit-logs`) by actor and resource, and the platform logs by `requestId`.
3. **Fix and recover.** Deploy the fix. Restore single records from backup by hand only, and record each restore with a reason.
4. **Tell people.** The organizing committee decides on notices to participants. Use an announcement, which goes to the right audience and leaves a record.
5. **Write it up.** Record the timeline, the cause and the follow-ups. For a personal-data incident, follow the university's policy on notification.

## Emergency registration closure

Turn off registration in the event settings (`registrationEnabled: false`), or close the segment's registration under `/admin/segments` → the segment → *Close registration*. New registrations stop at once; existing ones are untouched. Re-open the same way.

## Emergency ticket revocation

- **One participant:** `/admin/tickets` → the ticket → *Revoke* (permanent) or *Suspend* (reversible), with a reason. The next scan fails with an explicit code.
- **A leaked QR image:** *Reissue* the ticket. The old QR stops working, and check-in history and entitlements (for example, lunch already collected) are kept.
- **A compromised staff account:** revoke the account's access. Its sessions end on the next request.

## Event-day QR verification failures

| Scanner shows | Meaning | Action |
|---|---|---|
| Already checked in | Entry was recorded earlier | Check the time and gate shown; let them in only if the record is plainly an error, and report it. |
| Not found / invalid | Unreadable or unknown QR | Ask them to open the ticket in the portal or the PDF (a reissued ticket replaces old screenshots). Otherwise use the manual lookup by ticket reference and check ID. |
| Revoked / suspended | Organizers blocked this ticket | Send the person to the help desk; don't override at the gate. |
| Not eligible / closed | Wrong checkpoint, category or time window | Direct them to the right checkpoint, or ask a coordinator. |
| Network error | The device can't reach the server | Retry. Repeating the same scan is safe, because a confirmation with the same idempotency key is recorded once. If the network is down, keep a paper list (reference, time, gate) and enter it through manual lookup when it's back. |

There is no offline scanning. Plan the venue Wi-Fi or mobile data around that.

## Payment reconciliation (manual verification)

- Each day during registration: in `/admin/payments`, filter `pending` and compare each transaction ID with the bank or wallet statement. *Verify* the ones that match. *Reject* the others with a reason the participant will see.
- One transaction ID can only be used once (unique index), so the same transfer can't pay twice.
- Nobody can decide their own payment. Refunds need the registration cancelled first, so its ticket is revoked.
- At registration close, export the payment list (CSV from the table) and reconcile totals with finance.

## Staff account recovery

- A staff member who forgot their password uses *Forgot password*. Reset links last 30 minutes, work once, and sign out other sessions.
- A lost or compromised account: a super administrator revokes access, then grants roles again after the person resets their password.
- Losing the last super administrator is prevented by the app. If no super administrator can sign in at all, run `npm run admin:create` on the server; it refuses if a super administrator already exists. In that case, reset that account's password through the database team with an audited change.

## Data retention (proposal: needs approval from the organizing institution)

These periods are suggestions to start the discussion. None of them is confirmed policy, and none is enforced automatically yet.

| Data | Proposal |
|---|---|
| Participant profiles and registrations | Keep for the event year plus one year, then delete or anonymise. |
| Payment records | As long as university finance rules require. |
| Submission contents | Event year plus one year, unless the participant agrees to an archive. |
| Photographs and uploaded files | None are stored yet (uploads are off). |
| Audit logs | Two years. |
| Rate-limit counters, one-time tokens | Deleted automatically when they expire (TTL indexes). |
| Email outbox | Payloads with one-time links are scrubbed after delivery. Delivered jobs can be purged after 90 days. |
