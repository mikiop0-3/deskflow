# Final Docker verification

## Current startup check

The [verification script](../scripts/verify-fresh-clone.ps1) clones the committed
source locally, copies `.env.example` unchanged and uses an override for project
isolation, image tags, local ports and browser origin. It checks all seven services,
database health, all three roles and the environment file after startup.
The test source was a disposable local Git snapshot of the working files.
The revision IDs in the results identify those snapshots. They are separate
from the development branch.

| Setup | Result |
| --- | --- |
| Fresh volumes with local images | [57.78 seconds](evidence/final/first-start-local.json) including logins and profile checks |
| Initial build before the cache change | [1,019.81 seconds](evidence/final/first-start-initial.json). The frontend dependency install took 813.3 seconds |
| New image tags with cached layers | [247.78 seconds](evidence/final/first-start-rebuild.json), including three logins |
| Final build with application layer reuse disabled and a fresh npm cache | [400.29 seconds](evidence/final/first-start-cold.json), including three logins |

The original build downloaded dependencies in three separate installs. Docker
now shares npm's cache between stages. A separate run exposed a race when the
API and worker exported the same image tag simultaneously. The API builds
that image once and the worker uses the same image ID with its own command.

The final run used PowerShell 7 from the repository root. Choose a new destination
and an unused project name for each run.

```powershell
./scripts/verify-fresh-clone.ps1 -Destination ../deskflow-check -ColdBuild
```

The helper times a local clone, copies the environment file unchanged, runs
`docker compose up --detach --wait --wait-timeout 600` with a separate project
name, then checks health and authenticated profiles. The timer includes building
the images. The final run finished in 6 minutes 40 seconds. The API, login page,
Swagger and Mailpit were checked separately over HTTP.

The compatibility checks used two disposable databases. One received explicit
credentials and the other used the blank template. In both cases, all three
logins worked, password hashes and database contents survived container
replacement and the API accepted the original tokens. The PostgreSQL entrypoint
also refused an existing database marker when its password and key were missing.

These runs used the same Docker host. A separate machine with an empty Docker
cache and different network conditions may take longer. See the
[verification report](../FINAL_VERIFICATION.md) for test coverage and limitations.

## Earlier six-service build at `43629c8`

`scripts/verify-fresh-clone.ps1` made a real `git clone --no-local` into
`../../work/step6-fresh-clone-retry`, created private random credentials from
`.env.example`, and started project `deskflow-verify-step6-retry`. It used new
project-scoped PostgreSQL/Redis volumes and image tags. The only Compose override
replaced frontend/backend host port mappings; Mailpit's port uses its existing
environment variable. The development `.env`, containers and volumes were untouched.

| Measurement | Observed result |
| --- | --- |
| Clone revision | `43629c86694bbc9386baf57f87a2175d6aff29c7` |
| Elapsed clone/configure/build/start to six healthy | **349.88 seconds (5m 49.88s)** |
| Fresh frontend / backend / Mailpit ports | 3100 / 4100 / 8125 on loopback |
| Migration | `20261207000000_initial_schema` applied successfully |
| Seed | Four categories; one account per role, bcrypt hashes verified |
| Browser workflow against fresh services | 1 test, eight steps passed; actual Mailpit email |
| Environment | Same Windows/Docker host, existing Docker cache available |

Evidence: [timing and health](evidence/final/fresh-clone.json),
[startup log](evidence/final/fresh-clone-startup.log),
[migration/seed log](evidence/final/fresh-migration-seed.log),
[fresh browser run](evidence/final/fresh-browser.log).
Docker Engine 29.1.3 and Compose v2.40.3 were used. The helper requires PowerShell 7
and Compose support for `!override`.

An earlier attempt in `../../work/step6-fresh-clone` failed during `npm ci` with
`ECONNRESET` across a host/network suspension. Its Docker log reports 9956.6 seconds
for the failed build step; that interrupted run is **not** a successful ten-minute
setup. [The failed log is retained](evidence/final/fresh-clone-interrupted.log).
This earlier helper supplied credentials. The first-start check above covers
the current implementation with a blank template.

## Image stages, size and runtime dependencies

The backend Dockerfile has build, production-dependencies, db-tools and runtime
stages. The frontend copies Next standalone output into its runtime stage. Build
targets were exported and compared with the actual fresh runtime images using
Docker image inspection. Values below are Docker's reported `.Size`, with MiB
calculated as bytes / 1,048,576. They are not network transfer estimates.

| Image | Build stage bytes (MiB) | Final runtime bytes (MiB) | Reduction |
| --- | ---: | ---: | ---: |
| Backend | 306,784,786 (292.57) | 127,433,678 (121.53) | 58.46% |
| Frontend | 424,728,827 (405.05) | 93,000,861 (88.69) | 78.10% |

This compares compiler/development-containing build stages with final runtime
images from the same Dockerfiles. It does not invent a historical single-stage
release. See [exact tags/bytes](evidence/final/image-sizes.json).

Final application images declare `USER node`; actual frontend/backend/worker
process checks returned UID 1000. PostgreSQL and Redis ran as UID 999; Mailpit as
1000. Backend and worker image IDs matched; their startup commands differed.
Backend runtime probes found no TypeScript, Prisma CLI, Nest testing package or
Next package. Frontend probes found no TypeScript, Vitest, Playwright or React
Testing Library. These spot checks supplement Dockerfile review and `npm ci
--omit=dev`/standalone output; they are not a full SBOM or OS vulnerability scan.

Evidence: [backend probe](evidence/final/backend-runtime.json),
[frontend probe](evidence/final/frontend-runtime.json),
[container/image/user/command/mount inspection](evidence/final/isolated-containers.json).
Build stages can use root; they are not the shipped non-root runtime. The db-tools
target deliberately includes migration/test tools and is used for one-off commands.

Normal Compose tags default to `deskflow-backend:0.1.0`,
`deskflow-frontend:0.1.0`, and `deskflow-db-tools:0.1.0`, controlled by
`DESKFLOW_VERSION`. Verification used distinct `deskflow-verify-step6-retry` tags.
No `latest` tag was introduced. Supporting images retain explicit existing tags:
PostgreSQL `17-bookworm`, Redis `7.4-bookworm`, Mailpit `v1.34.1`.

## Networking and readiness

All six services share an internal `deskflow` bridge. Frontend/backend/Mailpit also
join `edge` so their loopback mappings work. Service-name DNS supplies backend,
PostgreSQL, Redis and SMTP destinations. Database 5432, Redis 6379, SMTP 1025 and
worker health 4001 are not published. The real browser workflow exercised UI → BFF
→ API → database/queue → worker → SMTP, not just isolated ping responses.

[Network inspection](evidence/final/isolated-networks.json) confirms the internal
flag; [container inspection](evidence/final/isolated-containers.json) records ports.
All services have health checks. API startup waits for healthy PostgreSQL/Redis and
successful migration/seed; UI waits for API; worker waits for Redis/Mailpit.
These conditions govern initial startup, not continuous dependency supervision.

## Outages, persistence and safe cleanup

Only disposable project `deskflow-verify-step6-retry` was interrupted:

| Check | Actual result |
| --- | --- |
| Stop Mailpit, assign a ticket | API 200, assignment and two history rows persisted; email job delayed after attempt 1 |
| Start Mailpit | Same job completed on attempt 2; actual matching email found |
| Stop PostgreSQL | `/health` returned 503 with database down |
| Start PostgreSQL | `/health` recovered to 200 |
| Stop Redis | Protected API request and worker health both returned 503 |
| Start Redis | Both recovered; assignment remained present |
| Ordinary `down`, then `up --no-build --wait` | Six healthy; migration/seed rerun safely; database/queue digest identical |
| Explicit isolated `down --volumes` after verifying project labels | Only the two disposable volumes removed; development PostgreSQL volume still present |

[Outage evidence](evidence/final/outages.json) identifies the ticket, job and email.
The separate notification suite also tests exactly three retries, retry exhaustion
and operator replay. No test claims exactly-once delivery: a post-commit enqueue
crash can lose work, and SMTP acceptance before a worker crash can duplicate mail.
See [notification recovery](notifications.md).

Before/after ordinary down/up there were 4 users, 4 categories, 3 tickets, 2
comments, 5 history rows, 1 migration and 2 queue jobs. Both snapshots have digest
`4b43674c278c7135b8a74c711abb7724e395c696a35b008030dc41293b150096`.
See [before](evidence/final/isolated-state-before.json),
[after](evidence/final/isolated-state-after.json), [down](evidence/final/isolated-down.log),
[up](evidence/final/isolated-up.log) and [volume lifecycle](evidence/final/volume-cleanup.json).
Mailpit inbox storage is in its writable layer, so container replacement may discard
messages. PostgreSQL/Redis use named volumes; Redis AOF is not a backup guarantee.

The original development stack retained all six original container IDs, healthy
states and its database/queue digest throughout these isolated checks. The browser
demonstration intentionally added demo rows before the preservation snapshot.
[Development health](evidence/final/development-health.json) confirms this distinction.
No destructive cleanup was run against the development environment.

## Executed commands

From the DeskFlow repository root (PowerShell; output redirection omitted here):

```powershell
./scripts/verify-fresh-clone.ps1 -Destination '../../work/step6-fresh-clone' -ProjectName 'deskflow-verify-step6'
./scripts/verify-fresh-clone.ps1 -Destination '../../work/step6-fresh-clone-retry' -ProjectName 'deskflow-verify-step6-retry'
node scripts/verify-outages.cjs ../../work/step6-fresh-clone-retry http://localhost:4100 http://localhost:8125 docs/evidence/final/outages.json
```

From the successful isolated clone:

```powershell
docker compose -f docker-compose.yml -f compose.verify.yml config --quiet
docker compose -f docker-compose.yml -f compose.verify.yml up --build --detach --wait --wait-timeout 600
docker compose -f docker-compose.yml -f compose.verify.yml logs --no-color migrate
docker build -f apps/backend/Dockerfile --target build -t deskflow-backend:step6-build .
docker build -f apps/frontend/Dockerfile --target build -t deskflow-frontend:step6-build .
docker image inspect deskflow-backend:step6-build deskflow-backend:deskflow-verify-step6-retry deskflow-frontend:step6-build deskflow-frontend:deskflow-verify-step6-retry
docker compose -f docker-compose.yml -f compose.verify.yml down
docker compose -f docker-compose.yml -f compose.verify.yml up --detach --no-build --wait --wait-timeout 120
```

The helper scripts contain the exact expanded Git/Compose/HTTP operations. Runtime
inspection selected only IDs, users, commands, ports, health and mounts, never
container environment secrets. Disposable volume deletion was explicitly scoped
with `-p deskflow-verify-step6-retry`, after verifying both volume project labels
and the resolved Compose project. It is recorded in
[isolated-cleanup.log](evidence/final/isolated-cleanup.log); do not repeat it against
the working development stack.
