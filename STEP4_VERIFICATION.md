# Step 4 - Redis/BullMQ assignment email notifications

Verified **8 December 2026 (Africa/Nairobi)** in the existing `outputs/deskflow`
repository, from clean Step 3 baseline `2dad1a8`. The assignment's extracted nine
pages, actual schema, ticket transaction, worker, tests and Compose were inspected.

## Implementation

- NotificationsModule owns a BullMQ producer connected to the existing Redis.
- Assignment changes capture a history UUID and minimal recipient/actor metadata
  inside the existing Prisma transaction. Queue insertion runs only after commit.
  Ticket updates/history remain atomic. Failed, unauthorized, unchanged and null
  assignments do not produce emails.
- Jobs use `assignment-<history UUID>` for deduplication. Payloads contain no
  credentials or tokens. Emails include title, ticket ID, recipient and assigning
  actor in plain text; ticket descriptions are omitted.
- The existing separate worker now consumes assignment jobs and uses Nodemailer
  through Mailpit. Backend and worker retain the same non-root runtime image with
  different commands. The six-service architecture, ports, health contracts,
  volumes, networks and migration/seed startup gate are preserved.
- Four total attempts implement one initial send plus **three retries**, with
  exponential backoff (10s, 20s, 40s by default). SMTP/DNS timeouts are bounded.
  Structured worker logs identify completed, failed and stalled jobs without
  dumping email payloads, tokens, passwords or raw SMTP errors.
- Completed jobs are retained up to seven days/1000 jobs; failed jobs remain for
  investigation. An internal replay command recovers a missing event from history
  or retries a failed job without changing the ticket/history.
- Nodemailer 10.6.4 and its TypeScript definitions 8.0.2 are pinned. No unrelated
  dependency, Prisma model, migration, authentication or frontend change was made.

See [delivery guarantees and recovery](docs/notifications.md) for configuration,
retention, operational commands and the post-commit enqueue limitation.

## Actual delivery evidence

Both demonstrations authenticated with the existing seeded accounts, created a
ticket as Employee, rejected an Employee assignment attempt with 403, and assigned
to the seeded Agent using an authorized account. Each ticket has exactly two new
history entries: status OPEN -> IN_PROGRESS and assignee null -> Agent. Repeating
the same assignment did not add history or another job/email.

| Scenario | Normal delivery | Mailpit outage/recovery |
| --- | --- | --- |
| Assigning role | ADMIN | AGENT |
| Ticket ID | `6a2439ca-aac3-4f11-aff4-5208b9d8e068` | `02acce6f-e250-4a5b-b9f2-e8e9be8daa43` |
| Assignment history ID | `8014e995-e9c5-4e30-8b95-a4065600be98` | `5bb52d05-e3e9-4279-bbec-a9d7300bf61d` |
| Final job state | completed | completed |
| Attempts made | 1 | 2 |
| Mailpit message ID | `2h3EFLv70lHoZhlkp6nsrz` | `5999o68IN5XPSlgGzQ1aaK` |
| Recipient | agent@example.test | agent@example.test |

Mailpit was actually stopped before the second assignment. The API returned 200,
the committed assignment remained readable, and BullMQ reported the job delayed
after its first failed attempt. Mailpit was started again and the worker delivered
the email automatically on attempt 2. It did not need a ticket edit or manual retry.

Emails were fetched from the real Mailpit HTTP API at localhost:8025 and verified
against title, ticket ID, actor name and recipient. Worker completion logs and job
IDs matched the history events. Full sanitized evidence is committed in
[step4-email-evidence.json](docs/step4-email-evidence.json). Both demo tickets and
messages are retained for review in the running application/Mailpit. Automated
notification tests also leave three clearly labeled verification emails in Mailpit.

## Checks and results

| Check | Observed result |
| --- | --- |
| Prisma validation/generation | Passed; schema/migration unchanged |
| Backend/frontend TypeScript | Passed |
| Local unit/health/config tests | 12/12 passed |
| Same tests inside non-root Docker tooling | 12/12 passed |
| API regression suite in Docker | 13 scenarios passed; Node reports 14/14 including parent |
| Database regression suite in Docker | 9 scenarios passed; Node reports 10/10 including parent |
| Notification integration suite in Docker | 4 scenarios passed; Node reports 5/5 including parent |
| Backend/frontend local production builds | Passed |
| Backend/worker and db-tools Docker builds | Passed |
| Security audit | 0 vulnerabilities |
| Docker Compose validation | Passed |
| Live normal SMTP delivery | Completed on first attempt; exactly one Mailpit message |
| Live Mailpit stop/start | Failed once, delayed, then completed on second attempt |
| Retry exhaustion | Integration test observed exactly 4 failed attempts; job retained |
| Manual retry after exhaustion | Integration test reset attempts, restored SMTP and completed |
| Malformed job | Rejected permanently before SMTP; one attempt |
| Completed-event replay command | Existing completed job retained; no duplicate queued |
| Normal restart | Ticket/history and completed jobs unchanged; no duplicate demo email |
| Seed rerun | Existing accounts/categories/hashes/roles unchanged |
| Migration status / schema diff | Up to date / no difference detected |
| Runtime identities | Backend and worker UID 1000, sharing one image |
| Runtime dependency/environment checks | No Prisma CLI/TypeScript/Nest testing; no seed vars in API/worker; no SMTP vars in API or JWT/DB credentials in worker |
| Existing infrastructure | Frontend/PostgreSQL/Redis/Mailpit container and image IDs unchanged |
| Final health | Six services healthy; migrate exited 0; frontend/API/Swagger/Mailpit probes returned 200 |
| Sensitive log scan | No actual passwords, JWT secret or demonstration access tokens found |

API/database tests use disposable PostgreSQL databases. Notification tests use a
random Redis prefix and a local TCP proxy: disconnects simulate outages, recovered
connections forward to the real Mailpit SMTP server. The test namespace is removed
afterward; shared Redis is never flushed. The API suite checks zero jobs for failed
or unauthorized changes and one job for a changed assignment despite an unchanged
repeat. Unit tests assert enqueue happens after commit and not after commit failure.

The main database now contains **3 users, 4 categories, 2 demo tickets, 0 comments,
4 history rows, 1 migration**. No existing account or category was changed. The seed
digest stayed `d027863bae4e5da281765e5078140962c3de749fd11f052756d246b268a84aaf`.
The ticket/history/completed-job snapshot digest stayed
`6432ce5b9f5b5a1ccfacc03ac69fae49dc3277c88d8365d2a0e43edb8ad6b377`
across normal PostgreSQL/Redis/backend/worker restart.

## Exact commands executed

Working directory:

```text
<project>
```

Source inspection included `git status --short`, `git log -2 --oneline`, `rg --files`,
instruction-file searches, assignment text searches and reads of the actual worker,
ticket service, Prisma schema, tests, Dockerfile, Compose and environment example.

```powershell
npm.cmd install --save-exact nodemailer --workspace @deskflow/backend --fetch-retries=0 --no-fund
npm.cmd install --save-dev --save-exact @types/nodemailer --workspace @deskflow/backend --fetch-retries=0 --no-fund
npm.cmd exec --workspace @deskflow/backend -- tsc --noEmit -p tsconfig.json
npm.cmd run typecheck
npm.cmd run typecheck 2>&1 | Tee-Object ..\..\work\step4-typecheck-final.log
npm.cmd test 2>&1 | Tee-Object ..\..\work\step4-local-tests.log
npm.cmd run prisma:validate
$env:NEXT_TELEMETRY_DISABLED='1'
npm.cmd run build 2>&1 | Tee-Object ..\..\work\step4-local-build.log
npm.cmd audit --audit-level=low
npm.cmd run docker:validate
docker.exe inspect deskflow-frontend-1 deskflow-postgres-1 deskflow-redis-1 deskflow-mailpit-1 --format '{{.Name}} {{.Id}} {{.Image}}' | Set-Content ..\..\work\step4-infrastructure-before.txt
docker.exe compose --progress plain build backend migrate 2>&1 | Tee-Object ..\..\work\step4-docker-build.log
docker.exe compose --progress plain build backend migrate 2>&1 | Tee-Object ..\..\work\step4-docker-build-final.log
npm.cmd run test:docker 2>&1 | Tee-Object ..\..\work\step4-container-unit.log
npm.cmd run test:e2e 2>&1 | Tee-Object ..\..\work\step4-api-e2e.log
npm.cmd run test:database 2>&1 | Tee-Object ..\..\work\step4-database.log
npm.cmd run test:notifications 2>&1 | Tee-Object ..\..\work\step4-notifications.log
```

The four test scripts execute `docker compose run --rm migrate` with, respectively,
`npm test`, `npm run test:e2e`, `npm run test:database` and `npm run test:notifications`.
The original frontend/infrastructure images were not rebuilt. A second cached
backend build included the final Swagger version and terminal-failure log fields.

Live demonstration and persistence commands:

```powershell
Get-Content ..\..\work\verify-step2-state.cjs -Raw | docker.exe compose run --rm -T migrate node | Set-Content ..\..\work\step4-state-before.json
docker.exe compose up --detach --no-build --wait --wait-timeout 120 backend worker 2>&1 | Tee-Object ..\..\work\step4-startup.log
node.exe ..\..\work\verify-step4-live.cjs 2>&1 | Tee-Object ..\..\work\step4-live-demo.log
docker.exe compose ps --all
docker.exe compose run --rm migrate npm run notifications:replay -- 8014e995-e9c5-4e30-8b95-a4065600be98
Get-Content ..\..\work\verify-step4-state.cjs -Raw | docker.exe compose run --rm -T migrate node | Set-Content ..\..\work\step4-delivery-before-restart.json
npm.cmd run seed
docker.exe compose restart postgres redis backend worker
Get-Content ..\..\work\verify-step4-state.cjs -Raw | docker.exe compose run --rm -T migrate node | Set-Content ..\..\work\step4-delivery-after-restart.json
Get-Content ..\..\work\verify-step2-state.cjs -Raw | docker.exe compose run --rm -T migrate node | Set-Content ..\..\work\step4-state-after.json
```

The scratch live helper reads ignored `.env`, holds tokens only in memory, calls
the real HTTP endpoints, and invokes `docker compose stop mailpit` / `docker compose
start mailpit` with a finally block to restore it. It reads job state through
`docker compose exec -T backend node -e <queue inspection code>`, and checks Mailpit
`GET /api/v1/messages` and `GET /api/v1/message/<id>`. It logs out all demo sessions.
No real credentials are printed or saved in the evidence file.

The scratch snapshot helpers read/hash database rows and completed job IDs/attempt
counts. PowerShell compared their `.digest` values before/after restart and polled
API health before the second read. Mailpit was checked again after replay/restart:
exactly one matching message remained for each demonstration ticket.

Final diagnostics:

```powershell
docker.exe compose run --rm migrate npm run prisma:migrate:status
docker.exe compose run --rm migrate npm exec -- prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code
docker.exe compose exec -T postgres psql -U deskflow -d deskflow -t -A -c "SELECT count(*) FROM pg_database WHERE datname LIKE 'deskflow_verify_%' OR datname LIKE 'deskflow_api_%';"
docker.exe inspect deskflow-frontend-1 deskflow-postgres-1 deskflow-redis-1 deskflow-mailpit-1 --format '{{.Name}} {{.Id}} {{.Image}}' | Set-Content ..\..\work\step4-infrastructure-after.txt
Compare-Object (Get-Content ..\..\work\step4-infrastructure-before.txt) (Get-Content ..\..\work\step4-infrastructure-after.txt)
docker.exe compose exec -T backend node -e "const fs=require('node:fs');console.log('uid='+process.getuid());if(process.getuid()===0)process.exitCode=1;for(const name of ['prisma','typescript','@nestjs/testing']){const present=fs.existsSync('/app/node_modules/'+name);console.log(name+' present='+present);if(present)process.exitCode=1}console.log('nodemailer='+fs.existsSync('/app/node_modules/nodemailer'));if(Object.keys(process.env).some(k=>k.startsWith('SEED_')||k.startsWith('SMTP_')))process.exitCode=1"
docker.exe compose exec -T worker node -e "console.log('uid='+process.getuid());if(process.getuid()===0)process.exitCode=1;if(Object.keys(process.env).some(k=>k.startsWith('SEED_')||k.startsWith('JWT_')||k==='DATABASE_URL'))process.exitCode=1"
docker.exe inspect deskflow-backend-1 deskflow-worker-1 --format '{{.Name}} {{.Image}}'
foreach ($endpoint in @('http://localhost:3000/health','http://localhost:4000/health','http://localhost:4000/api/docs','http://localhost:8025/readyz')) {
  $response=Invoke-WebRequest $endpoint -TimeoutSec 5
  Write-Output ($endpoint+' -> '+$response.StatusCode)
}
docker.exe compose logs --no-color --tail=30 worker
npm.cmd run docker:validate
git diff --check
git add .
git diff --cached --check
node.exe ..\..\work\check-step3-secrets.cjs
git commit -m "feat(notifications): send assignment emails with BullMQ retries"
git status --short
git log -2 --oneline
```

The reused staged-file secret checker compares every tracked file against actual
database/seed passwords and JWT secret, and rejects real environment files. No push
is performed. The local commit is created only after checks pass.

## Limitations and resolved issues

- Post-commit enqueue has a crash window: assignment/history can commit before a
  job reaches Redis. Enqueue failure is logged without failing the committed edit.
  History-based replay is manual; there is no outbox or automatic reconciliation.
- SMTP delivery is at least once. A crash after SMTP acceptance but before queue
  acknowledgment can cause duplicates. Stable job/Message IDs help correlate and
  deduplicate enqueue, but do not guarantee exactly-once delivery after job retention
  expires, Redis data loss or manual replay.
- Four failed attempts exhaust automatic delivery; the failed job remains observable
  until an operator retries/cleans it. AOF has its normal abrupt-host-failure durability
  limits. Worker crash-after-SMTP-acceptance and destructive volume loss were not tested.
- The initial compile caught BullMQ v6's removed Queue.client property; the producer
  now uses the installed version's backend connection API. Final checks passed.
- README encoding/line endings were normalized during documentation review. The
  existing pg query-scheduling deprecation warning remains nonblocking; tests passed.
- Mailpit content was verified through its actual HTTP API, not a browser screenshot.
  No separate-machine fresh clone or external SMTP provider was tested.

**No remaining Step 4 blocker.** The two requested demo tickets/emails are retained.
Frontend pages, dashboard UI and stretch goals remain unimplemented. Stop after Step 4.

## Exact files changed

26 files: 12 added, 14 modified.

| Change | Path |
| --- | --- |
| Added | `STEP4_VERIFICATION.md` |
| Added | `apps/backend/src/notifications/assignment-email.ts` |
| Added | `apps/backend/src/notifications/email.processor.ts` |
| Added | `apps/backend/src/notifications/notification.config.ts` |
| Added | `apps/backend/src/notifications/notification.queue.ts` |
| Added | `apps/backend/src/notifications/notifications.module.ts` |
| Added | `apps/backend/src/notifications/notifications.service.ts` |
| Added | `apps/backend/test/notifications.integration.test.ts` |
| Added | `apps/backend/test/notifications.unit.test.ts` |
| Added | `apps/backend/tools/replay-assignment.ts` |
| Added | `docs/notifications.md` |
| Added | `docs/step4-email-evidence.json` |
| Modified | `.env.example` |
| Modified | `README.md` |
| Modified | `apps/backend/package.json` |
| Modified | `apps/backend/src/common/http.ts` |
| Modified | `apps/backend/src/tickets/tickets.module.ts` |
| Modified | `apps/backend/src/tickets/tickets.service.ts` |
| Modified | `apps/backend/src/worker.ts` |
| Modified | `apps/backend/test/api.e2e.test.ts` |
| Modified | `apps/backend/test/tickets.unit.test.ts` |
| Modified | `apps/backend/tsconfig.tools.json` |
| Modified | `docker-compose.yml` |
| Modified | `docs/api.md` |
| Modified | `package-lock.json` |
| Modified | `package.json` |
