# DeskFlow — foundation

Stage 1 of the nine-page **DeskFlow Internship Project Assignment**. This npm
workspace contains a NestJS API, a Next.js App Router shell, and the Docker
infrastructure described on assignment pages 4–7.

There are no tickets, authentication, users, domain database models, notification
handlers, or frontend UI yet. The frontend home page is deliberately blank.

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

```sh
docker compose up --build --detach --wait
docker compose ps
docker compose logs --follow --tail=100
docker compose down
```

Equivalent npm scripts are `npm run up`, `npm run ps`, `npm run logs`, and
`npm run down`. To follow one service: `npm run logs -- backend`.

| Service | Local address | Purpose |
| --- | --- | --- |
| Frontend | http://localhost:3000 | Blank App Router shell |
| Frontend readiness | http://localhost:3000/health | Frontend process status |
| API readiness | http://localhost:4000/health | API and actual PostgreSQL query |
| Mailpit | http://localhost:8025 | Local inbox for the later notification stage |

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

The arrows to Redis, SMTP, and the frontend API URL reserve the assignment's
future connections. There are no API queue producers, email handlers, or frontend
API calls in this stage. The separate BullMQ worker listens on the reserved
`deskflow-foundation` queue, stays idle, and rejects unexpected jobs. Its private
port 4001 checks the worker loop and live Redis connectivity.

All six services share a project-scoped, internal Docker bridge network. Service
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
npm run build
npm run docker:validate
```

Prisma generation also runs before backend builds, type checks, and tests. Prisma
7 generates a client into `apps/backend/src/generated/prisma` with no application
models. The generated TypeScript compiles with the backend. Runtime connections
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
These tests do not replace a real PostgreSQL/Compose smoke test. See
[VERIFICATION.md](VERIFICATION.md) for the commands actually run and their results.

Useful container diagnostics:

```sh
docker compose logs --tail=100 backend worker
docker compose exec postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
docker compose exec redis redis-cli ping
docker compose exec backend id
docker compose exec frontend id
```

## Next stage boundary

The assignment's domain schema, initial migration, seed accounts/categories, and
one-off migration/seed service belong to the next database stage. There are no
migrations or seeds to run now, so startup does not perform a fake migration or
seed. Add the real `migrate`/`seed` scripts and the migration gate together with
that stage. Authentication, ticket features, email jobs, Swagger, UI dependencies,
and application e2e tests against a separate test database remain future work.

## Layout

```text
apps/backend/        Nest API, Prisma schema, worker, health tests, Dockerfile
apps/frontend/       Next.js App Router shell and Dockerfile
docker-compose.yml  Six services, network, volumes, health checks
.env.example        Documented local configuration template
package-lock.json   Shared reproducible npm dependency graph
VERIFICATION.md     Exact verification commands, results, and limitations
```
