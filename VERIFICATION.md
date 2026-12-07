# DeskFlow foundation verification

Verified on **7 December 2026 (Africa/Nairobi)**. Initial setup began on 6 December.

**Stage 1 passed.** Both application images were built and all six Compose services
were actually started and observed healthy. They are left running. No commit or
push was made.

## Workspace and assignment inspection

The original workspace contained only `work/` and `outputs/`, with no application
or Git repository. This project was created as an independent repository under
`outputs/deskflow`. Ancestor instruction-file checks found no applicable AGENTS.md.

Both copies of `DeskFlow_Internship_Project_Assignment` in Downloads were read-only
inputs and had identical SHA-256:

```text
3DEADE8C9E1044A22A4AFCF165E49A0D2053CFC1628BC6447CD947547D6D9D0A
```

All nine pages were extracted and read; page 6 was rendered and visually inspected.
The foundation follows the stack, health endpoint, directory layout, shared worker
image, and Docker requirements on pages 4–7, restricted to the user's first-stage
scope. Domain features, schema entities, migrations, seeds, and frontend UI remain
unimplemented.

## Results

| Check | Observed result |
| --- | --- |
| Dependency installation and lockfile | Passed; clean `npm ci` installs also executed inside the Docker builds |
| Backend and frontend TypeScript | Passed |
| Health HTTP tests | 3 passed, 0 failed: DB success, sanitized DB error, bounded timeout |
| Prisma generation | Passed with Prisma 7.10.1 and no domain models |
| Prisma schema validation | Passed, including after the Effect dependency patch |
| Backend production compilation | Passed locally and in Docker |
| Frontend production build | Passed locally and in Docker; standalone server emitted at `apps/frontend/server.js` within the standalone output |
| Dependency audit | Final result: **0 vulnerabilities** |
| Docker Compose validation | Passed; six services resolved |
| Full Docker startup | All six services healthy |
| Host HTTP probes | Frontend `/`, frontend `/health`, API `/health`, Mailpit `/readyz`: HTTP 200 |
| Real PostgreSQL outage | API returned HTTP 503 with `database: down`; recovered to HTTP 200 after restart |
| Real Redis outage | Worker readiness returned HTTP 503; recovered to HTTP 200 after restart |
| Non-root execution | Backend/frontend/worker UID 1000; PostgreSQL/Redis UID 999; Mailpit UID 1000 |
| Runtime dependency isolation | Backend image contains no `prisma` CLI, `typescript`, `@nestjs/testing`, or `next` package |
| Shared image | Backend and worker container image identifiers matched |
| Networking | Shared network inspected as `internal=true`; edge bridge enables loopback-only published ports |
| PostgreSQL persistence | Named volume survived `npm run down`; database cluster identifier was unchanged after `npm run up` |
| Git exclusions | `.env`, dependencies, generated Prisma client, and build output are ignored |

The HTTP test suite substitutes the Prisma provider. The separate Docker checks
above exercised a real PostgreSQL database and Redis server. No application e2e
tests, email-delivery tests, or production deployment are claimed.

## Exact setup and check commands

Unless otherwise noted, commands ran in:

```text
<project>
```

Environment checks:

```powershell
node.exe --version
npm.cmd --version
docker.exe --version
docker.exe compose version
docker.exe info --format '{{.ServerVersion}}'
docker.exe ps --format '{{.Names}} {{.Ports}}'
```

Observed host versions: Node 26.13.0, npm 11.20.0, Docker 29.1.3,
Compose v2.40.3-desktop.1. The final application containers use Node 24.23.0.
Docker Desktop was initially stopped and was started with:

```powershell
Start-Process -FilePath 'C:\Program Files\Docker\Docker\Docker Desktop.exe' -WindowStyle Hidden
```

Dependency setup and resolution:

```powershell
npm.cmd install --fetch-retries=0 --no-fund
npm.cmd audit --json
npm.cmd view @prisma/adapter-pg@7.10.1 version --fetch-retries=0
npm.cmd view pg version --fetch-retries=0
npm.cmd view @types/pg version --fetch-retries=0
npm.cmd view effect@3.22.1 version --fetch-retries=0
npm.cmd view @prisma/config@7.10.1 dependencies --json --fetch-retries=0
npm.cmd ls effect --all
npm.cmd update effect --fetch-retries=0 --no-fund
npm.cmd ls --depth=0
npm.cmd audit --audit-level=low
```

`npm install` ran during initial setup, the Prisma upgrade, and the override update.
The explicit `npm update effect` was needed to refresh npm's previously locked
transitive version. No `npm audit fix --force` was run.

Application checks:

```powershell
$env:NEXT_TELEMETRY_DISABLED='1'
npm.cmd run typecheck
npm.cmd test
npm.cmd run prisma:validate
npm.cmd run build --workspace @deskflow/backend
npm.cmd run build --workspace @deskflow/frontend
npm.cmd run prisma:generate
npm.cmd run prisma:validate
npm.cmd audit --audit-level=low
```

The final generation/validation/audit were repeated after patching Prisma config's
Effect dependency. Docker then compiled both apps from the final lockfile.

Docker validation, image downloads, build and startup:

```powershell
docker.exe compose --env-file .env.example config --quiet
docker.exe compose --env-file .env.example config --services
docker.exe compose pull postgres redis mailpit
docker.exe pull --quiet node:24-bookworm-slim
docker.exe compose up --detach --wait --wait-timeout 60 redis mailpit
docker.exe compose up --detach --wait --wait-timeout 90 postgres
docker.exe compose up --detach --wait --wait-timeout 60 mailpit
docker.exe compose --progress plain build backend frontend 2>&1 | Tee-Object -FilePath '..\..\work\docker-build-final.log'
docker.exe compose up --detach --no-build --wait --wait-timeout 120 2>&1 | Tee-Object -FilePath '..\..\work\docker-up.log'
docker.exe compose ps
docker.exe compose logs --tail=60 backend worker frontend
npm.cmd run docker:validate
```

An earlier image build was intentionally interrupted while the dependency override
and production-install flags were corrected. The final build above exited 0.

Actual host endpoint probes:

```powershell
foreach ($endpoint in @('http://localhost:3000','http://localhost:3000/health','http://localhost:4000/health','http://localhost:8025/readyz')) {
  $response=Invoke-WebRequest -Uri $endpoint -TimeoutSec 5
  Write-Output ($endpoint + ' -> ' + $response.StatusCode)
  if ($endpoint -like '*/health') { Write-Output $response.Content }
}
```

Actual database outage commands, with restart protected by `finally`:

```powershell
try {
  docker.exe compose stop postgres
  $response=Invoke-WebRequest -Uri http://localhost:4000/health -SkipHttpErrorCheck -TimeoutSec 5
  Write-Output ('DB stopped -> ' + $response.StatusCode + ' ' + $response.Content)
  if ($response.StatusCode -ne 503) { throw 'Expected HTTP 503 during DB outage.' }
  $health=$response.Content | ConvertFrom-Json
  if ($health.database -ne 'down' -or $health.api -ne 'up') { throw 'Unexpected outage response.' }
} finally {
  docker.exe compose start postgres
}
for ($attempt=0; $attempt -lt 15; $attempt++) {
  $response=Invoke-WebRequest -Uri http://localhost:4000/health -SkipHttpErrorCheck -TimeoutSec 5
  if ($response.StatusCode -eq 200) {
    Write-Output ('DB restored -> ' + $response.StatusCode + ' ' + $response.Content)
    break
  }
  Start-Sleep -Seconds 1
}
if ($response.StatusCode -ne 200) { throw 'API did not recover.' }
```

Observed responses:

```text
DB stopped -> 503 {"status":"error","api":"up","database":"down"}
DB restored -> 200 {"status":"ok","api":"up","database":"up"}
```

Worker/Redis outage commands (each native exit status was checked; restart was
inside a `finally` block):

```powershell
docker.exe compose exec -T worker node -e "fetch('http://127.0.0.1:4001/health').then(async r=>{console.log('worker ready ->',r.status,await r.text());if(r.status!==200)process.exitCode=1})"
docker.exe compose stop redis
docker.exe compose exec -T worker node -e "fetch('http://127.0.0.1:4001/health',{signal:AbortSignal.timeout(4000)}).then(async r=>{console.log('Redis stopped ->',r.status,await r.text());if(r.status!==503)process.exitCode=1})"
docker.exe compose start redis
docker.exe compose exec -T worker node -e "(async()=>{for(let i=0;i<15;i++){const r=await fetch('http://127.0.0.1:4001/health',{signal:AbortSignal.timeout(4000)});if(r.status===200){console.log('Redis restored ->',r.status,await r.text());return}await new Promise(resolve=>setTimeout(resolve,1000))}process.exitCode=1})()"
```

Observed worker statuses: 200 before the outage, 503 during it, 200 after recovery.

Container identity, dependencies, networking and volume checks:

```powershell
docker.exe compose exec -T backend node -e "const fs=require('node:fs'); console.log('backend uid='+process.getuid()); for(const name of ['prisma','typescript','@nestjs/testing','next']) { const exists=fs.existsSync('/app/node_modules/'+name); console.log(name+' present='+exists); if(exists)process.exitCode=1; }"
docker.exe compose exec -T frontend node -p 'process.getuid()'
docker.exe compose exec -T worker node -p 'process.getuid()'
docker.exe compose exec -T postgres id -u
docker.exe compose exec -T redis id -u
docker.exe compose exec -T mailpit id -u
docker.exe inspect deskflow-backend-1 deskflow-worker-1 --format '{{.Name}} {{.Image}} {{.Config.User}}'
docker.exe image inspect deskflow-backend:0.1.0 deskflow-frontend:0.1.0 --format '{{index .RepoTags 0}} user={{.Config.User}} size={{.Size}}'
docker.exe network inspect deskflow_deskflow --format 'internal={{.Internal}}'
docker.exe volume inspect deskflow_postgres_data --format '{{.Name}}'
docker.exe compose exec -T postgres psql -U deskflow -d deskflow -c 'SELECT 1;'
docker.exe compose exec -T redis redis-cli ping
docker.exe compose exec -T backend node --version
```

Image inspection reported backend 118,587,306 bytes and frontend 92,599,550 bytes.
These are the image-inspect size values, not a before/after optimization comparison.

Stop/start and persistence verification:

```powershell
$clusterBefore=(docker.exe compose exec -T postgres psql -U deskflow -d deskflow -t -A -c 'SELECT system_identifier FROM pg_control_system();').Trim()
npm.cmd run down
docker.exe volume inspect deskflow_postgres_data --format '{{.Name}}'
npm.cmd run up
$clusterAfter=(docker.exe compose exec -T postgres psql -U deskflow -d deskflow -t -A -c 'SELECT system_identifier FROM pg_control_system();').Trim()
if ($clusterBefore -ne $clusterAfter) { throw 'PostgreSQL cluster changed after down/up.' }
docker.exe compose ps
npm.cmd run docker:validate
```

The cluster identifier was `7716290039695831065` before and after. The named volume
survived container removal. No application tables were created for this check, and
`down -v` was never run. All six services were healthy after the final startup.

Repository checks:

```powershell
git.exe init --initial-branch=main
git.exe status --short --untracked-files=all
git.exe ls-files --others --exclude-standard
git.exe check-ignore .env node_modules/.package-lock.json apps/backend/src/generated/prisma/client.ts apps/backend/dist/main.js apps/frontend/.next/server.js
```

A random local PostgreSQL password was generated into ignored `.env`, never printed
or committed. Existing `.env` values are preserved by the README's copy command.

## Issues resolved during verification

- Docker Desktop was stopped initially; it was started and real containers tested.
- Sandbox DNS and Docker named-pipe restrictions blocked initial attempts; the
  relevant commands succeeded with authorized expanded execution access.
- The initial Windows frontend build hit an EPERM error copying standalone output;
  the expanded-access retry and the Linux Docker build both passed.
- An internal-only Docker network did not publish Mailpit's host port. An edge
  bridge was added for the three published services; real host probes passed.
- Prisma 6 CLI dependency audit findings prompted the Prisma 7 upgrade. The
  remaining Effect finding was fixed with a narrow 3.22.1 override and verified.
- Prisma's optional peers retained CLI/TypeScript with `--omit=dev` alone. Adding
  `--omit=optional` to the backend runtime install removed them, confirmed inside
  the running container.

No unresolved blocker remains for this foundation. npm emitted non-blocking
transitive deprecation/install-script policy notices. Full domain migrations,
seeding, authentication, tickets, notifications, UI, and application e2e tests are
deliberately outside this stage.

## Files created

38 repository source/configuration/documentation files:

```text
.dockerignore
.env.example
.gitattributes
.gitignore
.nvmrc
README.md
VERIFICATION.md
package.json
package-lock.json
docker-compose.yml
apps/backend/Dockerfile
apps/backend/Dockerfile.dockerignore
apps/backend/package.json
apps/backend/prisma.config.ts
apps/backend/prisma/schema.prisma
apps/backend/tsconfig.json
apps/backend/tsconfig.build.json
apps/backend/tsconfig.test.json
apps/backend/src/app.module.ts
apps/backend/src/config.ts
apps/backend/src/main.ts
apps/backend/src/worker.ts
apps/backend/src/health/health.controller.ts
apps/backend/src/health/health.module.ts
apps/backend/src/health/health.service.ts
apps/backend/src/prisma/prisma.module.ts
apps/backend/src/prisma/prisma.service.ts
apps/backend/test/health.e2e.test.ts
apps/frontend/Dockerfile
apps/frontend/Dockerfile.dockerignore
apps/frontend/package.json
apps/frontend/next.config.mjs
apps/frontend/next-env.d.ts
apps/frontend/tsconfig.json
apps/frontend/public/.gitkeep
apps/frontend/src/app/layout.tsx
apps/frontend/src/app/page.tsx
apps/frontend/src/app/health/route.ts
```

Local ignored/generated state also includes `.env`, `node_modules/`, the Prisma
client, compiled backend/test output, Next build output, and TypeScript build info.
Git metadata is local to this new repository. Scratch PDF extraction/rendering and
build logs were kept outside the repository in the workspace's `work/` directory.
