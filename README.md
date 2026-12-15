# DeskFlow - full-stack help desk

This npm workspace contains a NestJS API, a Next.js App Router frontend and the
Docker infrastructure for DeskFlow.

Authentication, role/ownership authorization, tickets, comments, history and dashboard
counts are implemented. Swagger is at http://localhost:4000/api/docs.
Assignment emails now run through BullMQ and the separate Nodemailer worker.
The frontend at http://localhost:3000 supports all three roles, ticket workflows,
comments/history, the support dashboard and Admin user management. See
[frontend setup and security](docs/frontend.md).

See the [requirements checklist](docs/requirements-checklist.md) and
[verification results](FINAL_VERIFICATION.md) for test evidence and known limitations.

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

On Linux/macOS, use `test -f .env || cp .env.example .env`. Keep an existing
`.env` and its volumes. For a new installation, leave the template unchanged.

```sh
docker compose up
```

Open [DeskFlow](http://localhost:3000) when the frontend is healthy. The
`migrate` container deploys both migrations and seeds the accounts before the API
starts. An exit code of 0 is expected for that container.

### Local sign-in

Use the following commands in a **private second terminal** to display one password
at a time. Avoid recording or sharing the output. If you set your own seed credentials
before startup, use those values instead.

| Role | Default email | Retrieve the password |
| --- | --- | --- |
| Employee | `employee@example.test` | `docker compose run --rm --no-deps migrate printenv SEED_EMPLOYEE_PASSWORD` |
| Agent | `agent@example.test` | `docker compose run --rm --no-deps migrate printenv SEED_AGENT_PASSWORD` |
| Admin | `admin@example.test` | `docker compose run --rm --no-deps migrate printenv SEED_ADMIN_PASSWORD` |

These commands read the migration container's configuration. They do not query,
reset or recover a changed database password. New users can also register as
Employees. Registration requires at least 6 characters with an uppercase letter,
a digit and a symbol, up to 72 UTF-8 bytes. Existing passwords still work.

For a local presentation, `SEED_DEMO_MODE=true` in the private `.env` allows
the three seed accounts to share a password and use the shorter registration
minimum. Single-quote values containing `#`. Leave this off for normal use.
Seeding never changes the password of an existing account.

### Other startup and logging commands

```sh
docker compose up --build --detach --wait
docker compose ps
docker compose logs --follow --tail=100
docker compose down
```

Equivalent npm scripts are `npm run up`, `npm run ps`, `npm run logs`, and
`npm run down`. To follow one service: `npm run logs -- backend`.

For frontend-only updates, keep the existing `.env` and volumes.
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

## Dashboard caching and screenshots

After upgrading, keep your existing `.env` and volumes. From the repository root,
run `docker compose up --build --detach --wait`. The one-off job applies the
additive attachment migration. MinIO generates a local storage credential
automatically. No new password or exposed port is required for screenshots.

1. As an Employee, open a ticket you own. Under **Screenshots**, choose a PNG
   or JPEG and select **Attach screenshot**. The limit is 5 MiB and 24 megapixels
   per image. Remove private information first. The original file is stored.
2. As an Agent or Admin, open that ticket and download the screenshot.
   Another Employee cannot list, upload or download its files.
3. Open the support dashboard. Nest caches the five counts in Redis for 60 seconds.
   Creating or updating a ticket invalidates them after the database write succeeds.
   Refresh the dashboard to read the current counts or wait for its 30-second poll.
   For the default key, `docker compose exec redis redis-cli ttl deskflow:dashboard:counts`
   shows remaining seconds, or `-2` when the cache is absent.

See [API details and failure handling](docs/api.md). Earlier verification reports
describe the six-service core before these two extensions.

## Architecture

```text
localhost:3000 -> frontend ----> backend <- localhost:4000
                backend ----> postgres (named volume)
                backend ----> minio (private screenshots)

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

The seven running services and one-off migration job share a project-scoped,
internal Docker bridge network. Service
DNS names (`postgres`, `redis`, `backend`, `mailpit`, `minio`) resolve inside that network.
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

The Docker builds share an npm download cache and use the committed lockfile.
The backend installs production dependencies after the first install has populated
the cache. Run `npm audit` separately to check dependency advisories.

The backend runtime install omits optional dependencies and copies Sharp's
platform-specific image decoders from the dependency stage. This keeps Prisma's
optional CLI/TypeScript peers out of the image. BullMQ uses the JavaScript fallback
for optional native acceleration. The root package narrowly overrides Prisma
config's `effect` dependency to patched version 3.22.1; generation and validation
are checked with that version.

The separate non-root `db-tools` target includes the CLI and compiled seed/test
tools. Its `migrate` service exits successfully after setup.
Inspect completed jobs with `docker compose ps --all`.

## Schema, migration and seed

See [the Mermaid ERD and database design](docs/database.md) for all six models,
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

The migrations and `migration_lock.toml` live under
`apps/backend/prisma/migrations/`. Generate later migrations using `prisma migrate
dev` against a disposable development database; review and commit SQL, then use
`prisma migrate deploy` for startup. Do not replace migration history with `db push`,
delete applied migrations, or reset the existing named volume.

## Data and environment

`postgres_data` and `redis_data` are project-scoped named volumes. The PostgreSQL
volume mounts at `/var/lib/postgresql/data`; Redis uses AOF and `noeviction` for
queue durability. `minio_data` holds file contents and `minio_key` holds the private
local storage credential. Keep these volumes together with the PostgreSQL metadata.
Ordinary `docker compose down` preserves all seven volumes.
**`docker compose down -v` deletes the database, jobs, screenshots and generated keys.**
Do not use that command unless you intend a complete local reset.

For local development, a blank password on an empty PostgreSQL volume creates
a random password in `postgres_key`. The API and migration job mount it read-only.
The API uses `jwt_key` for signing. Only the migration job can read `seed_key`,
which derives separate passwords for the three roles. The database stores bcrypt
hashes. Startup leaves `.env` unchanged. Anyone with access to the Docker daemon
can read local secrets, so use this setup on a trusted development machine.

Explicit values take precedence. See [.env.example](.env.example) for the accepted
formats. Changing the configuration cannot rotate an existing database password
or reseed an existing account with a new password. Restore the original credentials
or volumes if they are missing. Keep secrets outside Git and Docker build arguments.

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
database on the existing PostgreSQL server. It deploys the migrations twice,
verifies bcrypt hashes and seed idempotency/concurrency, checks defaults, all nine
foreign keys, uniqueness, enums, delete restrictions and indexes. It needs
`CREATEDB` permission, available in local Compose. Test credentials are generated
in memory; main DeskFlow data is not modified.

The API e2e suite creates a separate `deskflow_api_*` database, deploys the committed
migration, seeds ephemeral credentials, starts the real Nest HTTP app, and tests
permissions, validation, JWT/logout, role changes, history rollback, concurrency,
pagination, Redis cache expiry and invalidation, and private screenshot access.
Its Redis keys use a random namespace. It removes the test object by UUID and
cleans up its database and Redis keys.

Run `npm run test:ui` with the stack running for the real Playwright/Edge browser
workflow. This uses configured or locally generated seed credentials and leaves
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

The current extensions cover dashboard caching and screenshot attachments.
The original Step 6 evidence predates both. Startup time on a separate clean
machine has not been measured.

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
docker-compose.yml  Seven running services plus migration/seed startup job
.env.example        Documented local configuration template
package-lock.json   Shared reproducible npm dependency graph
VERIFICATION.md     Exact verification commands, results, and limitations
STEP2_VERIFICATION.md Database stage changes, commands and verification
STEP5_VERIFICATION.md Frontend changes, commands, browser evidence and limitations
FINAL_VERIFICATION.md Test results and known limitations
docs/evidence/final/ Actual final-stage logs, screenshots and sanitized evidence
```

## Final Docker verification and troubleshooting

For a detached start, use `docker compose up --build --detach --wait` after
copying the template. The one-off migration job creates the schema and seeds
accounts without manual SQL. Tests, CLI generation and migrations use the backend
Dockerfile's db-tools target; runtime images omit development tools. Image tags
use `DESKFLOW_VERSION` (default `0.1.0`). See the measured
[image comparison, fresh clone, networking and recovery checks](docs/docker-verification.md).

For a repeatable isolated audit, use PowerShell 7 and Docker Compose supporting
`!override` (tested with v2.40.3). The destination must not exist:

```powershell
./scripts/verify-fresh-clone.ps1 -Destination 'C:/path/to/new-verification-clone'
```

Add `-ColdBuild` to rebuild application layers with an isolated npm cache.
The Docker host may already have the upstream base images. The helper fails if
the checkout, startup and login checks together exceed ten minutes.

It clones the current committed Git state, copies the template unchanged and
isolates ports (3100/4100/8125), origins, image tags and volumes with a local
Compose override. It checks seven services, the database, the environment file
and elapsed time, including a login and profile request for each role. Run
`docker compose down` from that isolated clone when done.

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
