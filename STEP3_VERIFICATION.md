# Step 3 — authentication, authorization and core backend API

Verified **8 December 2026 (Africa/Nairobi)** in the existing `outputs/deskflow`
repository, starting at Step 2 commit `47f63a8`. The nine-page assignment's extracted
text (`../../work/assignment.txt`) and actual source/schema were inspected before
implementation.

## Delivered

- Auth, Users, Tickets, Comments and Dashboard modules, with DTOs, controllers and
  services. Global JWT/role guards, Roles decorator and validated request identity.
- Public registration always creates EMPLOYEE, rejects role/unknown fields, and
  hashes passwords with bcrypt cost 12. Login returns an expiring HS256 JWT with
  issuer, audience, subject and jti. The JWT secret comes only from environment.
- Current-user endpoints, Admin-only user list/role updates. Guards fetch the role
  from PostgreSQL for every request, so existing tokens respect role changes.
- Redis jti revocation until expiry, checked on protected requests; fail-closed
  authentication storage errors. Atomic IP limits for login and registration.
- Backend ticket visibility, assignment eligibility, sequential status transitions,
  filtering, bounded pagination and stable created-date sorting. Comments and
  history follow ticket ownership; actor/creator/author IDs come from identity.
- Row-locked Prisma transaction for ticket edits and audit records. Failed history
  insertion rolls the edit back; concurrent identical changes do not duplicate history.
- Agent/Admin dashboard counts, category list and eligible Agent lookup.
- Global DTO validation, Helmet, exact frontend CORS origin, sanitized errors,
  request-ID/route/status logging, and Swagger at `/api/docs` with response schemas.

No schema or migration changes were required. The Step 2 SQL and seed logic are
unchanged. Compose only gained two API JWT variables; Dockerfiles, health checks,
ports, networks, volumes and non-root identities remain unchanged. bcrypt moved
from a seed-only development dependency into runtime dependencies for login.

## Checks executed

| Check | Observed result |
| --- | --- |
| Prisma generation and validation | Passed |
| Backend and frontend type checks | Passed |
| Local unit/health/seed-config tests | 9/9 passed |
| Same tests in non-root Docker tooling container | 9/9 passed |
| HTTP API e2e suite in Docker | 13 scenarios passed; Node reports 14/14 including parent |
| Existing real PostgreSQL regression suite in Docker | 9 scenarios passed; Node reports 10/10 including parent |
| Local backend and frontend production builds | Passed |
| Backend and db-tools Docker builds | Passed after aggregate typing fix |
| npm dependency audit | 0 vulnerabilities |
| Compose validation using `.env.example` | Passed |
| Main migration startup job | Exited 0 before backend start; existing migration retained |
| Migration status / schema diff | Up to date / no difference detected |
| Seed rerun | Same account/category IDs, hashes, roles and timestamps |
| Live deployed HTTP checks | Three seeded logins/profiles, categories, ticket list, role restrictions, dashboard, users, docs, logout passed |
| Normal restart persistence | PostgreSQL seed digest unchanged; valid token usable and revoked token rejected after Redis/backend restart |
| API logs | No actual seed/database passwords, JWT secret or issued smoke-test access tokens found |
| Runtime | UID 1000; no Prisma CLI, TypeScript or Nest testing dependency; no seed environment variables |
| Infrastructure identity | Existing frontend/PostgreSQL/Redis/Mailpit container and image IDs unchanged |
| Final readiness | Six healthy services, migration job Exited 0; frontend/API/Mailpit probes and Swagger returned 200 |
| Temporary DB cleanup | Zero `deskflow_api_*` or `deskflow_verify_*` databases remained |

API tests exercise actual HTTP, real PostgreSQL and Redis inside Docker. They cover
login failures, registration escalation attempts, duplicate/normalized email,
token signatures/algorithm/expiry/audience, revoked tokens, Redis failure, rate
limiting, role changes using existing tokens, ownership on all ticket subresources,
DTO identity spoofing, invalid categories/assignees/statuses, pagination/filter/sort,
comments/authors, dashboard counts, and Swagger/CORS. A temporary database trigger
deliberately fails history insertion to prove rollback of both status and assignment.

The API tests create a random `deskflow_api_<hex>` database and Redis namespace.
The existing database suite creates a random `deskflow_verify_<hex>` database.
They deploy the committed SQL and use ephemeral credentials. Both remove their
fixtures; neither resets the main database or flushes shared Redis.

The main database still contains **3 users, 4 categories, 0 tickets, 0 comments,
0 history rows, 1 migration**. Ordered seed rows and migration names produced this
same SHA-256 digest before deployment, after reseed, and after normal restart:

```text
d027863bae4e5da281765e5078140962c3de749fd11f052756d246b268a84aaf
```

## Exact commands

Working directory for these commands:

```text
<project>
```

Inspection included `git status --short`, `git log -2 --oneline`, instruction-file
searches, `rg --files apps/backend/src apps/backend/test`, reading the existing
schema/Compose/package/config/test files, and:

```powershell
Get-Content ..\..\work\assignment.txt -Raw
npm.cmd install --save-exact @nestjs/jwt@11 @nestjs/swagger@11 class-validator class-transformer helmet --workspace @deskflow/backend --fetch-retries=0 --no-fund
npm.cmd install --save-prod --save-exact bcryptjs@3.0.3 --workspace @deskflow/backend --fetch-retries=0 --no-fund
npm.cmd install --save-dev --save-exact @types/express --workspace @deskflow/backend --fetch-retries=0 --no-fund
npm.cmd run typecheck
npm.cmd test
npm.cmd run prisma:validate
$env:NEXT_TELEMETRY_DISABLED='1'
npm.cmd run build
npm.cmd audit --audit-level=low
npm.cmd run docker:validate
```

All new dependency versions are pinned in package.json and package-lock.json.
The initial sandboxed install (including bcrypt in its first install argument)
failed with ENOTFOUND; the commands above succeeded with approved network access.

Docker builds and tests (PowerShell logs kept outside the repo in workspace work/):

```powershell
docker.exe inspect deskflow-frontend-1 deskflow-postgres-1 deskflow-redis-1 deskflow-mailpit-1 --format '{{.Name}} {{.Id}} {{.Image}}' | Set-Content ..\..\work\step3-infrastructure-before.txt
docker.exe compose --progress plain build backend migrate 2>&1 | Tee-Object -FilePath ..\..\work\step3-docker-build.log
docker.exe compose --progress plain build backend migrate 2>&1 | Tee-Object -FilePath ..\..\work\step3-docker-build-final.log
npm.cmd run test:docker 2>&1 | Tee-Object -FilePath ..\..\work\step3-container-unit.log
npm.cmd run test:e2e 2>&1 | Tee-Object -FilePath ..\..\work\step3-api-e2e.log
npm.cmd run test:database 2>&1 | Tee-Object -FilePath ..\..\work\step3-database.log
```

The root scripts run `docker compose run --rm migrate npm test`, `npm run test:e2e`
or `npm run test:database`, respectively, inside the existing non-root db-tools
target. The e2e test invokes `prisma migrate deploy` via Node execFileSync with only
the temporary database URL substituted. The source of every test is committed.

Private local environment and deployed verification:

```powershell
node.exe ..\..\work\prepare-step3-env.cjs
Get-Content -LiteralPath ..\..\work\verify-step2-state.cjs -Raw | docker.exe compose run --rm -T migrate node | Set-Content ..\..\work\step3-state-before.json
docker.exe compose up --detach --no-build --wait --wait-timeout 120 backend worker 2>&1 | Tee-Object -FilePath ..\..\work\step3-startup.log
npm.cmd run seed
Get-Content -LiteralPath ..\..\work\verify-step2-state.cjs -Raw | docker.exe compose run --rm -T migrate node | Set-Content ..\..\work\step3-state-reseed.json
node.exe ..\..\work\verify-step3-live.cjs 2>&1 | Tee-Object -FilePath ..\..\work\step3-live-http.log
Get-Content -LiteralPath ..\..\work\verify-step2-state.cjs -Raw | docker.exe compose run --rm -T migrate node | Set-Content ..\..\work\step3-state-after-restart.json
```

The environment helper added a random 48-byte hex JWT secret only if absent, to
the ignored `.env`; it did not print the value or change database/seed credentials.
The existing snapshot helper verifies bcrypt hashes and hashes ordered rows without
printing credentials/hashes. PowerShell compared all three `.digest` values.

The live helper uses fetch against localhost:4000, holds tokens only in memory,
asserts the endpoint status/roles, logs out the employee, and invokes exactly:

```powershell
docker.exe compose restart postgres redis backend worker
```

It waits for authenticated readiness, checks the pre-restart Agent token still
works and the logged-out Employee token remains rejected, then logs out remaining
smoke-test tokens. It reads `docker compose logs --no-color backend` into memory
and checks it against actual credentials and tokens without printing them.

Final inspections:

```powershell
docker.exe compose run --rm migrate npm run prisma:migrate:status
docker.exe compose run --rm migrate npm exec -- prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code
docker.exe compose exec -T postgres psql -U deskflow -d deskflow -t -A -c "SELECT count(*) FROM pg_database WHERE datname LIKE 'deskflow_verify_%' OR datname LIKE 'deskflow_api_%';"
docker.exe inspect deskflow-frontend-1 deskflow-postgres-1 deskflow-redis-1 deskflow-mailpit-1 --format '{{.Name}} {{.Id}} {{.Image}}' | Set-Content ..\..\work\step3-infrastructure-after.txt
Compare-Object (Get-Content ..\..\work\step3-infrastructure-before.txt) (Get-Content ..\..\work\step3-infrastructure-after.txt)
docker.exe compose exec -T backend node -e "const fs=require('node:fs');console.log('uid='+process.getuid());if(process.getuid()===0)process.exitCode=1;for(const name of ['prisma','typescript','@nestjs/testing']){const present=fs.existsSync('/app/node_modules/'+name);console.log(name+' present='+present);if(present)process.exitCode=1}const keys=Object.keys(process.env).filter(k=>k.startsWith('SEED_'));console.log('seed env count='+keys.length);if(keys.length)process.exitCode=1"
docker.exe inspect deskflow-backend-1 deskflow-worker-1 --format '{{.Name}} {{.Image}}'
foreach ($endpoint in @('http://localhost:3000/health','http://localhost:4000/health','http://localhost:4000/api/docs','http://localhost:8025/readyz')) {
  $response=Invoke-WebRequest -Uri $endpoint -TimeoutSec 5
  Write-Output ($endpoint+' -> '+$response.StatusCode)
}
docker.exe compose ps --all
git diff --check
git add .
git diff --cached --check
node.exe ..\..\work\check-step3-secrets.cjs
git commit -m "feat(api): add authentication and role-protected ticket workflow"
git status --short
git log -2 --oneline
```

The staged-file checker rejects real environment files and matches all tracked
contents against the actual four private passwords and JWT secret. No push is
performed. The local commit is made only after checks pass.

## Resolved issues and limitations

- Initial sandbox restrictions blocked npm registry access and local HTTP tests
  (EACCES). Approved retries succeeded; this was not an application test failure.
- Prisma's aggregate typing initially failed compilation. Dashboard now counts
  the four fixed states in one repeatable-read transaction. The first Docker build
  contained that earlier source; the corrected build and all tests passed.
- The PostgreSQL adapter emits a pg deprecation warning about query scheduling
  during relation loading. Current pinned dependencies passed every test; no
  unrelated major dependency upgrade was attempted.
- Fresh test databases and deployed startup were verified locally in Docker;
  a clone on a separate machine and browser interaction with Swagger were not tested.
- Only a normal restart was tested; no volume reset or `down -v` was run. Redis
  data loss may remove revocations; JWT secret rotation invalidates all tokens.
- Role changes apply to the next request. Already authenticated in-flight requests
  can finish under their prior role. No last-Admin lockout policy or password-reset
  flow is part of this stage. Full details and request examples: [API guide](docs/api.md).

**No remaining Step 3 blocker.** Email processing and frontend pages are unchanged
and remain future stages. Work stops after Step 3.

## Exact files changed

43 files: 32 added, 11 modified.

| Change | Path |
| --- | --- |
| Added | `STEP3_VERIFICATION.md` |
| Added | `apps/backend/src/auth/auth.controller.ts` |
| Added | `apps/backend/src/auth/auth.dto.ts` |
| Added | `apps/backend/src/auth/auth.module.ts` |
| Added | `apps/backend/src/auth/auth.service.ts` |
| Added | `apps/backend/src/comments/comments.controller.ts` |
| Added | `apps/backend/src/comments/comments.dto.ts` |
| Added | `apps/backend/src/comments/comments.module.ts` |
| Added | `apps/backend/src/comments/comments.service.ts` |
| Added | `apps/backend/src/common/api.ts` |
| Added | `apps/backend/src/common/dto.ts` |
| Added | `apps/backend/src/common/http.ts` |
| Added | `apps/backend/src/common/responses.ts` |
| Added | `apps/backend/src/dashboard/dashboard.controller.ts` |
| Added | `apps/backend/src/dashboard/dashboard.module.ts` |
| Added | `apps/backend/src/dashboard/dashboard.service.ts` |
| Added | `apps/backend/src/security/access.ts` |
| Added | `apps/backend/src/security/guards.ts` |
| Added | `apps/backend/src/security/redis.service.ts` |
| Added | `apps/backend/src/security/security.module.ts` |
| Added | `apps/backend/src/security/token.config.ts` |
| Added | `apps/backend/src/tickets/tickets.controller.ts` |
| Added | `apps/backend/src/tickets/tickets.dto.ts` |
| Added | `apps/backend/src/tickets/tickets.module.ts` |
| Added | `apps/backend/src/tickets/tickets.service.ts` |
| Added | `apps/backend/src/users/users.controller.ts` |
| Added | `apps/backend/src/users/users.dto.ts` |
| Added | `apps/backend/src/users/users.module.ts` |
| Added | `apps/backend/src/users/users.service.ts` |
| Added | `apps/backend/test/api.e2e.test.ts` |
| Added | `apps/backend/test/tickets.unit.test.ts` |
| Added | `docs/api.md` |
| Modified | `.env.example` |
| Modified | `README.md` |
| Modified | `apps/backend/package.json` |
| Modified | `apps/backend/src/app.module.ts` |
| Modified | `apps/backend/src/health/health.controller.ts` |
| Modified | `apps/backend/src/main.ts` |
| Modified | `apps/backend/test/health.e2e.test.ts` |
| Modified | `docker-compose.yml` |
| Modified | `docs/database.md` |
| Modified | `package-lock.json` |
| Modified | `package.json` |
