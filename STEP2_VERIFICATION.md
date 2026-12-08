# Step 2 — database design, migrations and seeding

Verification completed **8 December 2026 (Africa/Nairobi)** in the existing
`outputs/deskflow` repository. No new project or frontend feature was created.

## Delivered

- Five Prisma models: User, Category, Ticket, Comment and TicketHistory.
- Role, Priority and TicketStatus enums; EMPLOYEE, OPEN and MEDIUM defaults.
- UUID keys, timestamps, two unique constraints, seven foreign keys, and the
  required lookup/filter/chronological indexes.
- Reviewed, generated SQL migration `20261207000000_initial_schema` plus the
  PostgreSQL migration lock. No `db push`, reset, or fake migration resolution.
- Idempotent, transactionally serialized seed with four fixed categories and one
  account per role. Passwords come from the environment and use salted bcrypt,
  cost 12. Existing passwords, IDs and roles are preserved; role conflicts fail
  without promoting users.
- Detailed Mermaid ERD and design/authorization notes in `docs/database.md`.
- Non-root `migrate` startup job: deploy SQL, explicitly seed, exit successfully,
  then allow the API to start. Dedicated tooling stays outside the API/worker
  production dependencies.

The repository originally had no commits. Its working Step 1 files were recorded
as baseline commit `d57cee9` (`chore: record working DeskFlow foundation`). Step 2
is a separate local commit named `feat(database): add schema migration and idempotent seeding`.
No push was performed.

## Executed checks and results

| Check | Result |
| --- | --- |
| Prisma format, generation and validation | Passed |
| Backend/frontend TypeScript checks | Passed |
| Existing health tests + new seed-config tests | 5 passed locally; the same 5 passed in a non-root Docker container |
| PostgreSQL integration suite | 9 database scenarios passed; Node reported 10/10 including the parent test |
| Existing backend and frontend production builds | Passed locally |
| Backend and database-tools Docker builds | Passed; unchanged frontend/infrastructure images were not rebuilt |
| Dependency audit | 0 vulnerabilities reported |
| Compose validation | Passed with `.env.example` |
| Initial main DB startup | Migration applied and seed completed through Compose; migrate exited 0 before API startup |
| Main migration redeploy | No pending migrations; exited 0 |
| Migration status | Database schema up to date |
| Live database-to-Prisma diff | No difference detected; exited 0 |
| Real main seed hashes | All three environment passwords matched their stored bcrypt hashes at cost 12 |
| Main seed rerun | Counts, IDs, hashes, roles, names and timestamps unchanged |
| Normal PostgreSQL restart | Same seeded row digest and migration state; API recovered to HTTP 200 |
| Temporary database cleanup | Zero `deskflow_verify_*` databases remained |
| Final services | Six healthy running services; migrate Exited (0) |
| Host readiness | Frontend :3000, API :4000 and Mailpit :8025 probes returned HTTP 200 |
| Runtime isolation | API UID 1000; no Prisma CLI, TypeScript, bcrypt seed dependency or Nest test package; no SEED_* environment variables |
| Tooling identity | db-tools image uses `node` (non-root) |
| Infrastructure preservation | Frontend, PostgreSQL, Redis and Mailpit container IDs and image IDs unchanged |

The integration scenarios deployed the real SQL twice into a newly created,
randomly named test database and verified:

1. Empty-database deployment and repeat deployment.
2. Exact seed categories, roles and bcrypt password verification.
3. Repeat/concurrent seed runs preserving complete account/category rows; changed
   environment passwords did not silently reset existing credentials.
4. Privilege conflict rejection and rollback of all seed writes.
5. UUID/timestamp defaults, EMPLOYEE users, OPEN/MEDIUM tickets and null assignees.
6. Creator, agent assignee, category, comment author and history actor relations.
7. Unique email/category names, enum validity and non-null required fields.
8. Orphan rejection for all seven foreign keys.
9. Restrictive deletes, actual FK actions and all required indexes.

Final main database counts were **3 users, 4 categories, 0 tickets, 0 comments,
0 history rows, 1 applied migration**. The SHA-256 digest of ordered seed rows
(including IDs, hashes and timestamps) and migration names was identical before
reseed, after reseed, and after restart:

```text
d027863bae4e5da281765e5078140962c3de749fd11f052756d246b268a84aaf
```

Only this digest and counts were printed, not passwords or password hashes. The
existing PostgreSQL named volume was preserved; `down -v` was never run.

## Exact commands executed

Project working directory:

```text
<project>
```

Inspection and dependency setup:

```powershell
git.exe status --short --untracked-files=all
git.exe log -3 --oneline
docker.exe compose ps --all
docker.exe compose exec -T postgres psql -U deskflow -d deskflow -c '\dt'
docker.exe compose images
npm.cmd view bcryptjs version --fetch-retries=0
npm.cmd install --save-dev --save-exact bcryptjs@3.0.3 --workspace @deskflow/backend --fetch-retries=0 --no-fund
```

The existing extracted nine-page assignment in `../../work/assignment.txt` was
reread. The main database initially had no relations. Applicable instruction-file
and existing source/Docker/README inspections preceded edits.

Migration generation and local checks:

```powershell
npm.cmd exec --workspace @deskflow/backend -- prisma format
npm.cmd run prisma:validate
New-Item -ItemType Directory -Force -Path apps/backend/prisma/migrations/20261207000000_initial_schema
npm.cmd exec --workspace @deskflow/backend -- prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script --output prisma/migrations/20261207000000_initial_schema/migration.sql
npm.cmd run typecheck
npm.cmd test
npm.cmd run build:tools --workspace @deskflow/backend
$env:NEXT_TELEMETRY_DISABLED='1'
npm.cmd run build 2>&1 | Tee-Object -FilePath '..\..\work\step2-local-builds.log'
npm.cmd audit --audit-level=low
```

Private local environment initialization (scratch helper, not committed):

```powershell
node.exe '..\..\work\prepare-step2-env.cjs'
```

That helper appended only missing seed variables to the ignored `.env`, preserving
the existing database password. It used the template's example emails and three
independent `randomBytes(24).toString('hex')` passwords. It printed no credential.

Compose/build and container checks:

```powershell
npm.cmd run docker:validate
docker.exe compose --progress plain build backend migrate 2>&1 | Tee-Object -FilePath '..\..\work\step2-docker-build.log'
npm.cmd run test:database 2>&1 | Tee-Object -FilePath '..\..\work\step2-database-tests.log'
docker.exe compose run --rm migrate npm test 2>&1 | Tee-Object -FilePath '..\..\work\step2-container-unit-tests.log'
docker.exe compose --progress plain build migrate 2>&1 | Tee-Object -FilePath '..\..\work\step2-db-tools-rebuild.log'
docker.exe compose --progress plain build migrate 2>&1 | Tee-Object -FilePath '..\..\work\step2-db-tools-retry.log'
npm.cmd run test:database 2>&1 | Tee-Object -FilePath '..\..\work\step2-database-tests-final.log'
docker.exe compose up --detach --no-build --wait --wait-timeout 120 backend worker 2>&1 | Tee-Object -FilePath '..\..\work\step2-startup.log'
docker.exe compose logs --no-color --tail=80 migrate
docker.exe compose ps --all
```

The suite invokes the installed Prisma CLI using Node `execFileSync`, with
`migrate deploy` and only the temporary database URL substituted. The exact test
code and its cleanup are in `apps/backend/test/database.integration.test.ts`.

Main database idempotency and persistence commands:

```powershell
Get-Content -LiteralPath '..\..\work\verify-step2-state.cjs' -Raw | docker.exe compose run --rm -T migrate node | Set-Content -LiteralPath '..\..\work\step2-state-before.json'
npm.cmd run migrate
npm.cmd run seed
Get-Content -LiteralPath '..\..\work\verify-step2-state.cjs' -Raw | docker.exe compose run --rm -T migrate node | Set-Content -LiteralPath '..\..\work\step2-state-reseed.json'
docker.exe compose restart postgres
Get-Content -LiteralPath '..\..\work\verify-step2-state.cjs' -Raw | docker.exe compose run --rm -T migrate node | Set-Content -LiteralPath '..\..\work\step2-state-after-restart.json'
```

The scratch verifier uses Prisma to read ordered User/Category rows and applied
migration names, bcrypt to verify the environment passwords, and SHA-256 to produce
the non-secret digest above. PowerShell compared `.digest` from all three JSON
files and threw on a difference. After restart it polled `/health` until HTTP 200
before reading the database again. No reseed ran after the restart.

Final live migration and health checks:

```powershell
docker.exe compose run --rm migrate npm run prisma:migrate:status
docker.exe compose run --rm migrate npm exec -- prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code
docker.exe compose exec -T postgres psql -U deskflow -d deskflow -t -A -c "SELECT count(*) FROM pg_database WHERE datname LIKE 'deskflow_verify_%';"
docker.exe compose ps --all
foreach ($endpoint in @('http://localhost:3000/health','http://localhost:4000/health','http://localhost:8025/readyz')) {
  $response=Invoke-WebRequest -Uri $endpoint -TimeoutSec 5
  Write-Output ($endpoint + ' -> ' + $response.StatusCode)
}
npm.cmd run docker:validate
```

Infrastructure/runtime verification:

```powershell
docker.exe inspect deskflow-frontend-1 deskflow-postgres-1 deskflow-redis-1 deskflow-mailpit-1 --format '{{.Name}} {{.Id}} {{.Image}}'
docker.exe compose exec -T backend node -e "const fs=require('node:fs');console.log('uid='+process.getuid());if(process.getuid()===0)process.exitCode=1;for(const name of ['prisma','typescript','bcryptjs','@nestjs/testing']){const present=fs.existsSync('/app/node_modules/'+name);console.log(name+' present='+present);if(present)process.exitCode=1}const keys=Object.keys(process.env).filter(k=>k.startsWith('SEED_'));console.log('seed env count='+keys.length);if(keys.length)process.exitCode=1"
docker.exe image inspect deskflow-db-tools:0.1.0 --format 'db-tools user={{.Config.User}}'
docker.exe inspect deskflow-backend-1 deskflow-worker-1 --format '{{.Name}} {{.Image}}'
git.exe diff --check
```

The first inspection was saved before/after the changes and compared with
`Compare-Object`. All four pre-existing infrastructure/frontend container and image
identities matched. PostgreSQL was restarted for the required persistence check;
it was not recreated. Backend and worker still use the same runtime image.

Git commands after the successful checks:

```powershell
git.exe add .
git.exe diff --cached --check
node.exe '..\..\work\check-step2-secrets.cjs'
git.exe commit -m 'feat(database): add schema migration and idempotent seeding'
git.exe status --short
git.exe log -2 --oneline
```

The scratch secret checker compares all staged file contents against the private
password values in `.env`, rejects staged real environment files, and prints no
secret values. Generated clients/build output and `.env` remain ignored.

## Files changed

Modified (13):

```text
.dockerignore
.env.example
.gitignore
README.md
apps/backend/Dockerfile
apps/backend/Dockerfile.dockerignore
apps/backend/package.json
apps/backend/prisma.config.ts
apps/backend/prisma/schema.prisma
apps/frontend/Dockerfile.dockerignore
docker-compose.yml
package-lock.json
package.json
```

Added (9):

```text
STEP2_VERIFICATION.md
apps/backend/prisma/migrations/20261207000000_initial_schema/migration.sql
apps/backend/prisma/migrations/migration_lock.toml
apps/backend/prisma/seed-data.ts
apps/backend/prisma/seed.ts
apps/backend/test/database.integration.test.ts
apps/backend/test/seed-config.test.ts
apps/backend/tsconfig.tools.json
docs/database.md
```

Only the frontend Docker ignore file changed, to exclude generated database-tool
output; no frontend source/page or Dockerfile was changed. Local ignored `.env`
received seed credentials. Scratch helpers/logs were kept in workspace `work/`.

## Resolved issues and scope limits

- The first database test expected an older Prisma error metadata shape. PostgreSQL
  correctly rejected the invalid enum. The assertion was corrected to read the
  adapter's `cause.originalCode`; the complete suite then passed.
- Docker hit a transient snapshot export error when rebuilding db-tools. Retrying
  that target succeeded from cache; no volume or global Docker cache was deleted.
- A tool-runtime timeout interrupted the first startup request. Inspection showed
  it had not created a migrate container or executed startup; the later verified
  retry applied the migration and seed successfully.

**No remaining Step 2 blocker.** Fresh-database deployment was executed in the
isolated tests and via the startup job on the previously empty main database; a
separate-machine clone was not tested. A normal PostgreSQL restart was tested,
not a destructive volume reset.

Foreign keys enforce referenced users exist; agent eligibility, ownership, allowed
status transitions and public registration payload validation remain application
authorization for later stages. The EMPLOYEE default and the explicit requirement
to omit/reject privileged self-registration roles are documented in the design.
No authentication endpoint, ticket controller/service or frontend feature page was
implemented. Work stops after Step 2.
