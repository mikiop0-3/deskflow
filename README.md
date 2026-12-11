# DeskFlow - full-stack help desk

Stages 1-6 of the nine-page **DeskFlow Internship Project Assignment**. This npm
workspace contains a NestJS API, a connected Next.js App Router frontend, and the Docker
infrastructure described on assignment pages 4–7.

Authentication, role/ownership authorization, tickets, comments, history and dashboard
counts are implemented. Swagger is at http://localhost:4000/api/docs.
Assignment emails now run through BullMQ and the separate Nodemailer worker.
The frontend at http://localhost:3000 supports all three roles, ticket workflows,
comments/history, the support dashboard and Admin user management. See
[frontend setup and security](docs/frontend.md).

The final audit, executed checks and remaining limits are in
[FINAL_VERIFICATION.md](FINAL_VERIFICATION.md). Use the
[requirements checklist](docs/requirements-checklist.md).

## Prerequisites

- Docker Engine/Desktop running Linux containers, with Docker Compose v2.
- Node.js 24 LTS and npm 10+ for local dependency installation and checks.
  Docker builds install their own dependencies; host Node is optional for Docker.
- Ports 3000, 4000, and 8025 free on localhost.

## Start and stop

Run all commands from this directory. Copy the environment template:

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

On Linux/macOS, use `test -f .env || cp .env.example .env`. Replace the placeholder
`POSTGRES_PASSWORD` in a newly copied `.env`
with a private, URL-safe local password before starting. The example password is
only a placeholder. `.env` is ignored by Git and excluded from every Docker build.
Every environment variable is described in `.env.example`.

Also set `JWT_SECRET` to a private random value of at least 32 bytes. Generate it
locally with `node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"`
and save it only in `.env`. `JWT_TTL_SECONDS` defaults to 900 (allowed: 300–3600).
The API refuses to start with a missing/short secret.

Before the first startup, also supply `SEED_ADMIN_EMAIL`, `SEED_AGENT_EMAIL`,
`SEED_EMPLOYEE_EMAIL` and their corresponding `SEED_*_PASSWORD` values in `.env`.
The template emails are examples; passwords are intentionally blank. Use three
distinct passwords from a password manager, each at least 16 characters and at
most 72 UTF-8 bytes. To generate a random URL-safe password locally, run this and
paste its output into your private `.env` (repeat once per account):

```sh
node -e "console.log(require('node:crypto').randomBytes(24).toString('hex'))"
```

The one-off `migrate` service deploys committed SQL and seeds before the API starts.
Missing/invalid seed credentials or an existing account role conflict make it fail
and prevent a fresh API startup. Inspect `docker compose logs migrate`, correct
`.env`, then retry `docker compose up --detach --wait`. No manual database editing
is needed for a fresh clone. Seed passwords never enter builds or API/worker envs.

```sh
docker compose up --build --detach --wait
docker compose ps
docker compose logs --follow --tail=100
docker compose down
```

Equivalent npm scripts are `npm run up`, `npm run ps`, `npm run logs`, and
`npm run down`. To follow one service: `npm run logs -- backend`.

For an existing Step 4 installation, preserve `.env`, its credentials and volumes.
`FRONTEND_URL` defaults to `http://localhost:3000`; Compose passes this to the frontend
as `APP_ORIGIN` and to the backend for CORS. Update only the frontend:

```sh
docker compose build frontend
docker compose up --detach --no-build --no-deps --wait frontend
```

This preserves the existing backend, worker and data containers. On a fresh clone,
use the full startup command above. Rebuild `migrate` when running container tests
against an updated lockfile.

| Service | Local address | Purpose |
| --- | --- | --- |
| Frontend | http://localhost:3000 | Role-based support workspace |
| Frontend readiness | http://localhost:3000/health | Frontend process status |
| API readiness | http://localhost:4000/health | API and actual PostgreSQL query |
| Mailpit | http://localhost:8025 | Assignment email inbox |

The API health response is HTTP 200 with
`{"status":"ok","api":"up","database":"up"}`. Database failures/timeouts return
HTTP 503 with `{"status":"error","api":"up","database":"down"}` without driver
details or credentials. The request is bounded to two seconds; database connection
and query timeouts are also configured on the PostgreSQL adapter.

## Architecture

```text
localhost:3000 -> frontend ----> backend <- localhost:4000
                                  |
                               postgres (named volume)

                backend ----> redis <---- worker ----> mailpit
                                                         ^
                                                localhost:8025
```

The API enqueues assignment emails in Redis after the ticket/history transaction
commits. The separate BullMQ worker consumes `ticket-notifications` and sends mail
through Mailpit with Nodemailer. Its private port 4001 checks the worker loop and
live Redis connectivity, allowing SMTP outages to recover through job retries.
The browser calls the same-origin Next.js BFF at `/api/backend/*`; Next uses the
private `http://backend:4000` address and forwards the HttpOnly session as a Bearer
token. No JWT is stored in localStorage or returned to browser JavaScript.

The six running services and one-off migration job share a project-scoped,
internal Docker bridge network. Service
DNS names (`postgres`, `redis`, `backend`, `mailpit`) resolve inside that network.
Frontend, API, and Mailpit also join an edge bridge so Docker can publish their
ports to the host. Only their UI/API ports are published, bound to loopback.
PostgreSQL, Redis, worker health, and SMTP ports are not published. Services with
dependencies wait for their health checks. Later runtime outages are surfaced by
readiness checks; `depends_on` only controls startup ordering.

The API and worker use the **same** `deskflow-backend:0.1.0` image with different
commands. Backend stages separate dependency installation, compilation, production
dependencies, and runtime. Development dependencies and source tests are omitted
from the final backend image. The frontend uses Next.js standalone output with
the monorepo tracing root. Both final application images run as `node`; the
infrastructure services explicitly run as `postgres`, `redis`, or UID 1000.
The root `.dockerignore` and Dockerfile-specific ignore files exclude secrets,
host dependencies, Git metadata, and generated output.

The backend runtime install also omits optional dependencies, keeping Prisma's
optional CLI/TypeScript peers out of the image. BullMQ uses the JavaScript fallback
for optional native acceleration. The root package narrowly overrides Prisma
config's `effect` dependency to patched version 3.22.1; generation and validation
are checked with that version.

The separate non-root `db-tools` target includes the CLI and compiled seed/test
tools. Its `migrate` service exits successfully after setup; it is not a seventh
long-running server. Inspect completed jobs with `docker compose ps --all`.

## Schema, migration and seed

See [the Mermaid ERD and database design](docs/database.md) for all five models,
cardinalities, indexes, delete policies and authorization design notes.
Users default to `EMPLOYEE`; tickets default to `OPEN` and `MEDIUM`. Public
registration rejects a role field and explicitly assigns `EMPLOYEE`;
this database default does not replace backend authorization.

```sh
npm run db:setup     # deploy migrations, then seed; also runs on Compose startup
npm run migrate      # deploy committed migrations only
npm run seed         # explicitly rerun the idempotent seed
docker compose run --rm migrate npm run prisma:migrate:status
```

The seed inserts Hardware, Software, Network and Access, plus one account for each
role. Environment emails identify accounts. New passwords use bcrypt with random
salts and cost 12. Reruns preserve IDs, hashes, names, roles and timestamps. A
conflicting role causes a transactional failure, never an implicit promotion.
Changing environment passwords does not reset existing accounts; keep seed emails
stable after initial setup. Login accepts these seed credentials. If an Admin later
changes a seed account role, the seed intentionally reports a role conflict; it will
not undo that role change. Resolve this deliberately before rerunning startup setup.

The generated migration and `migration_lock.toml` are committed under
`apps/backend/prisma/migrations/`. Generate later migrations using `prisma migrate
dev` against a disposable development database; review and commit SQL, then use
`prisma migrate deploy` for startup. Do not replace migration history with `db push`,
delete applied migrations, or reset the existing named volume.

## Data and environment

`postgres_data` and `redis_data` are project-scoped named volumes. The PostgreSQL
volume mounts at `/var/lib/postgresql/data`; Redis uses AOF and `noeviction` for
queue durability. Ordinary `docker compose down` preserves both volumes.
**`docker compose down -v` deletes this project's database and queue data.**
Do not use that command unless you intend a complete local reset.

PostgreSQL credentials initialize an empty volume only. Editing `.env` later does
not rotate an existing database password. Compose derives `DATABASE_URL` from the
three PostgreSQL variables; use URL-safe values as documented in the template.
Real secrets must stay outside Git and Docker build arguments.

## Local checks

```sh
npm ci
npm run prisma:generate
npm run typecheck
npm test
npm run test:frontend
npm run build
npm run docker:validate
```

Prisma generation also runs before backend builds, type checks, and tests. Prisma
7 generates the model client into `apps/backend/src/generated/prisma`.
The generated TypeScript compiles with the backend. Runtime connections
use `@prisma/adapter-pg`. The Prisma CLI is a development dependency; it is not
included in the runtime image.

Schema validation does not connect to PostgreSQL. `prisma.config.ts` uses a
credential-free, unreachable loopback URL for offline generation/validation if
`DATABASE_URL` is absent. The running API always requires the real variable.
To validate with an explicit non-secret example in PowerShell:

```powershell
$env:DATABASE_URL = 'postgresql://validation:validation@localhost:5432/deskflow?schema=public'
npm run prisma:validate
Remove-Item Env:DATABASE_URL
```

The test suite exercises the real Nest HTTP layer with a substituted Prisma
provider: successful database check, failed check with sanitized error, and timeout.
It also checks seed credential validation and ticket service permissions. Start the
Compose stack first (API e2e needs PostgreSQL and Redis). For container tests:

```sh
docker compose build migrate
npm run test:docker
npm run test:database
npm run test:e2e
npm run test:notifications
```

The database suite creates and drops only a randomly named `deskflow_verify_*`
database on the existing PostgreSQL server. It deploys the real migration twice,
verifies bcrypt hashes and seed idempotency/concurrency, checks defaults, all seven
foreign keys, uniqueness, enums, delete restrictions and indexes. It needs
`CREATEDB` permission, available in local Compose. Test credentials are generated
in memory; main DeskFlow data is not modified.

The API e2e suite creates a separate `deskflow_api_*` database, deploys the committed
migration, seeds ephemeral credentials, starts the real Nest HTTP app, and tests
permissions, validation, JWT/logout, role changes, history rollback, concurrency,
pagination and dashboard counts. Its Redis keys use a random namespace. Both are
cleaned afterward; tests never flush Redis or reset the main database.

Run `npm run test:ui` with the stack running for the real Playwright/Edge browser
workflow. This uses the seed credentials from the ignored root `.env` and leaves
demo data for inspection. See [frontend testing](docs/frontend.md) and
[Step 5 verification](STEP5_VERIFICATION.md) for details and evidence.

See [assignment notifications and recovery](docs/notifications.md),
[Step 4 verification](STEP4_VERIFICATION.md), and [API usage and security](docs/api.md) and [Step 3 verification](STEP3_VERIFICATION.md).
See [Step 2 verification](STEP2_VERIFICATION.md) for executed commands/results;
[VERIFICATION.md](VERIFICATION.md) preserves the original Step 1 report.

Useful container diagnostics:

```sh
docker compose logs --tail=100 backend worker
docker compose exec postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
docker compose exec redis redis-cli ping
docker compose exec backend id
docker compose exec frontend id
```

## Scope and readiness

Step 6 completes the technical audit and submission preparation. Core features are
implemented and tested; a live supervisor demonstration and an independently timed
cold setup on another machine remain human/environment verification. No optional
attachments, refresh tokens, charts, caching or other stretch goals were added.

When an Agent/Admin assigns a ticket, inspect its history and the email in
http://localhost:8025. The worker retries SMTP failures three times with exponential
backoff. Read [delivery guarantees and replay instructions](docs/notifications.md)
for the post-commit enqueue crash window and possible duplicate SMTP delivery.

## Layout

```text
apps/backend/        Nest API, Prisma models/migrations/seed, worker and tests
apps/frontend/       Connected App Router UI, BFF, frontend/browser tests and Dockerfile
docs/database.md     Detailed Mermaid ERD and database design
docs/frontend.md     Frontend routes, session security and testing
docs/step5/          Browser screenshots and sanitized evidence
scripts/verify-runtime-state.cjs Read-only seed/persistence digest check
docker-compose.yml  Six running services plus migration/seed startup job
.env.example        Documented local configuration template
package-lock.json   Shared reproducible npm dependency graph
VERIFICATION.md     Exact verification commands, results, and limitations
STEP2_VERIFICATION.md Database stage changes, commands and verification
STEP5_VERIFICATION.md Frontend changes, commands, browser evidence and limitations
FINAL_VERIFICATION.md Final audit, checks, limits and submission readiness
docs/evidence/final/ Actual final-stage logs, screenshots and sanitized evidence
```

## Final Docker verification and troubleshooting

The normal startup needs only Docker after `.env` is configured: `docker compose up
--build --detach --wait`. The one-off migration job creates the schema and seeds
accounts without manual SQL. Tests, CLI generation and migrations use the backend
Dockerfile's db-tools target; runtime images omit development tools. Image tags
use `DESKFLOW_VERSION` (default `0.1.0`). See the measured
[image comparison, fresh clone, networking and recovery checks](docs/docker-verification.md).

The isolated clone reached six healthy services in 349.88 seconds on the same
Docker host with cache available. This is evidence for that run, not a guarantee
for an uncached machine or slow network. A prior network/suspension interruption
failed and is retained in the report. Do not bypass blank seed credentials or use
published passwords to make setup appear simpler.

For a repeatable isolated audit, use PowerShell 7 and Docker Compose supporting
`!override` (tested with v2.40.3). The destination must not exist:

```powershell
./scripts/verify-fresh-clone.ps1 -Destination 'C:/path/to/new-verification-clone'
```

It clones the current committed Git state, generates private credentials in the
clone's ignored `.env`, uses a distinct project/image tag, maps 3100/4100/8125 and
creates its own named volumes. It never overwrites the development `.env` or uses
its PostgreSQL volume. It leaves the test stack available for inspection; its
console evidence records time and health without secrets. Run from the isolated
clone with both Compose files when stopping it. Never copy a destructive cleanup
command to the development directory.

Use `docker compose ps --all` and `docker compose logs migrate` for startup failures.
Check missing credentials and seed-role conflicts first. If an existing volume's
password differs from `.env`, changing `.env` cannot rotate that database password.
Do not delete a working volume as a routine fix.

For connection failures, check `docker compose logs --tail=100 backend worker`,
`docker compose exec redis redis-cli ping`, and `/health`. A database outage makes
API health return 503; a Redis outage makes protected access fail closed. Start the
stopped dependency and wait for health/client reconnection; `depends_on` alone does
not supervise later failures. Normal `restart` or `down`/`up` retains named data.

Missing assignment email: confirm the history event, worker health, queue logs and
Mailpit at localhost:8025. SMTP is internal at `mailpit:1025`; it is not published
on the host. See [worker retries and replay](docs/notifications.md). Mailpit's inbox
survives a restart, but its container replacement can discard messages. PostgreSQL
and Redis named volumes are separate and survive replacement. No backup/restore
automation or disaster-recovery guarantee is included.
