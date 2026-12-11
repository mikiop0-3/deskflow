# Assignment email delivery

The existing API produces BullMQ jobs in Redis. The separate worker uses the same
backend image and runs `node apps/backend/dist/worker.js`; Nodemailer sends through
Mailpit. There are still six running Compose services, plus the one-off migration
job. The connected frontend uses this workflow; status/comment email notifications
remain outside the core assignment.

## Assignment transaction and queue

An Agent/Admin changing `assigneeId` to an eligible Agent creates an assignment
history UUID inside the existing Prisma transaction. That transaction locks the
ticket, validates the Agent, changes the ticket and inserts history. Only after
Prisma confirms commit does NotificationsService enqueue `ticket-assigned`.

The payload contains version, history ID, ticket ID/title, recipient ID/name/email
and assigning actor ID/name. It never loads or serializes password hashes, access
tokens or authentication secrets. The email is plain text and omits the ticket
description. Subject newlines are normalized, recipient addresses validated, and
Nodemailer file/URL content access and SMTP debug logging are disabled.

The stable BullMQ job ID is `assignment-<history UUID>`. Unchanged assignments,
unassignments, status/priority-only edits, unauthorized requests and rolled-back
transactions do not enqueue a notification. A later different assignment creates
a new history event and a new job. Concurrent updates remain serialized by the
existing ticket row lock.

## Retries and outages

`attempts: 4` means **one initial attempt plus three retries**, as required by the
assignment. Exponential backoff defaults to 10, 20 and 40 seconds after failures.
SMTP connections, greetings, sockets and DNS have bounded timeouts. A temporary
SMTP failure throws a sanitized delivery error; BullMQ delays and retries the job.
It does not crash the API or undo the ticket/history commit.

The worker keeps failed jobs for investigation and logs `assignment_email_failed`
with job ID, attemptsMade, maxAttempts and whether attempts are exhausted. A success
logs `assignment_email_sent`. Stalled work logs `assignment_email_stalled`.
The API logs the history ID for queue success/failure. Logs omit email bodies,
recipient addresses, credentials, tokens and raw SMTP replies.

Worker readiness checks the worker process and Redis, not SMTP. During a Mailpit
outage the worker remains alive to retry work. After all four attempts fail, the
job remains failed until an operator retries it. Completed jobs remain up to seven
days / 1000 jobs (BullMQ cleans them lazily); failed jobs have no automatic removal.

```sh
docker compose logs --tail=100 worker
docker compose logs --tail=100 backend
# Operator command: use a committed TicketHistory id whose field is assigneeId.
docker compose run --rm migrate npm run notifications:replay -- <history-uuid>
```

Replay adds a missing job from committed history, retries a retained failed job
with its attempt counters reset, or leaves an existing waiting/active/completed
job alone. It never modifies tickets or history. It is an internal operator tool,
not an unauthenticated HTTP endpoint. A historical replay uses the original actor
and recipient IDs with their current names/email and the ticket's current title;
review the event before replaying an old assignment.

## Delivery guarantees and crash recovery

This stage intentionally uses post-commit enqueue, **not a transactional outbox**.
PostgreSQL and Redis do not share a transaction. A process crash after DB commit
but before enqueue can lose the notification. A queue outage at enqueue logs
`assignment_email_enqueue_failed`; the committed assignment still returns success.
Use history and logs to identify the event and the replay command to recover it.
There is no automatic scan/reconciliation of history, so a crash in that window
requires operator review. HTTP retries of an unchanged assignment do not requeue.

After Redis accepts a job, the existing AOF volume persists queue state across
normal restarts. BullMQ can recover stalled jobs after a worker dies. Delivery is
**at least once**, not exactly once: a worker crash after SMTP accepted an email but
before BullMQ recorded completion can cause a duplicate on recovery. The stable
Message-ID helps correlate attempts but cannot force every SMTP receiver to dedupe.
Default Redis AOF fsync can lose recent writes on an abrupt host failure. Deleting
the Redis volume loses queued jobs and deduplication records.

Duplicate enqueue of a retained history ID is ignored. After completed-job
retention expires, manually replaying that event can send another email. Retained
failed jobs need an operational cleanup policy in a larger deployment. This
assignment does not implement an outbox, durable delivery ledger or queue UI.

## Configuration and tests

All deployment hostnames come from environment. Compose supplies `REDIS_HOST=redis`,
`REDIS_PORT=6379`, `SMTP_HOST=mailpit`, `SMTP_PORT=1025`, `SMTP_SECURE=false`.
The local Mailpit service requires no SMTP credentials. Override the following in
the ignored `.env` as needed:

| Variable | Default | Purpose |
| --- | --- | --- |
| NOTIFICATION_QUEUE | ticket-notifications | Shared API/worker queue name |
| NOTIFICATION_QUEUE_PREFIX | deskflow | Redis namespace; tests use random prefixes |
| NOTIFICATION_BACKOFF_MS | 10000 | Initial exponential retry delay; 100–300000 ms |
| NOTIFICATION_CONCURRENCY | 2 | Worker concurrent jobs; 1–10 |
| SMTP_FROM | deskflow@example.test | Single sender address |
| SMTP_TIMEOUT_MS | 5000 | SMTP/DNS timeouts; 100–30000 ms |

Direct non-Compose execution must supply Redis host and, for the worker, SMTP host
and sender. This local transport configuration does not implement authenticated
external mail-provider setup. API containers receive no SMTP or seed credentials.

With the stack running, use:

```sh
docker compose build backend migrate
npm run test:docker
npm run test:e2e
npm run test:database
npm run test:notifications
docker compose up --detach --no-build --wait backend worker
```

API/database tests use disposable PostgreSQL databases. The notification suite
uses an isolated Redis prefix and a local TCP proxy to simulate SMTP disconnects
while forwarding recovered attempts to real Mailpit. It verifies successful send,
stable-ID deduplication, retry exhaustion, manual retry, recovery and malformed-job
rejection. It leaves clearly labeled verification emails in the local Mailpit inbox;
it deletes only its random queue namespace. The live demonstration additionally
stops and starts the actual Mailpit container.

References: [BullMQ retry behavior](https://docs.bullmq.io/guide/retrying-failing-jobs),
[job ID uniqueness and retention](https://docs.bullmq.io/guide/jobs/job-ids),
[Nodemailer SMTP timeouts and content restrictions](https://nodemailer.com/smtp).
