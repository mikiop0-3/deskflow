# Step 6 — final audit and submission verification

The mandatory application is implemented and the executed checks below pass.
The audit contains **66 requirements: 63 PASS, 3 PARTIAL, 0 FAIL**. This is technical
submission readiness with explicit verification limits, not a claim of 100%
compliance or mentor approval. Stop after Step 6; no stretch features were added.

Source: the original nine-page **DeskFlow Internship Project Assignment**, SHA-256
`3DEADE8C9E1044A22A4AFCF165E49A0D2053CFC1628BC6447CD947547D6D9D0A`.
All pages were extracted/read again, including a rendered inspection of page 6.
The preserved application baseline is `43629c86694bbc9386baf57f87a2175d6aff29c7`.
Earlier commits, schema/migration/ERD, and six-service architecture were preserved. No application runtime defect requiring a code change was
found in this audit. The fresh clone therefore tests the same runtime source as
the final submission; only tests, verification helpers and documentation changed.

## Requirement audit

[The complete checklist](docs/requirements-checklist.md) maps every item to source,
evidence and limitations, grouped by the assignment's pages:

| Group | PASS | PARTIAL | FAIL |
| --- | ---: | ---: | ---: |
| Functional requirements/roles, pages 2–3 | 15 | 0 | 0 |
| Backend/database, page 4 | 19 | 0 | 0 |
| Frontend, page 5 | 10 | 0 | 0 |
| Docker/testing/delivery, pages 6–9 | 19 | 3 | 0 |

The three PARTIAL items are D16 (local fresh clone under ten minutes, but no clean
second-machine/cold-cache measurement), D20 (live supervisor demonstration and oral
assessment pending), and D22 (meaningful existing commits, but earlier stage commits
are large; Step 5 changes 70 files). Existing history was not rewritten to disguise
that limitation. The recommended mentor schedule/scorecard is not self-certified.

## Tests and checks actually executed

Commands below ran from the DeskFlow root; `.cmd` selects Windows npm. Each log is
actual terminal output. Backend suites execute through the Dockerfile's db-tools
target, which is the backend container with development/testing tools. API/database
suites create separate temporary PostgreSQL databases; Redis test keys use isolated
prefixes. No suite resets the application's database or flushes shared Redis.

| Command | Actual result | Evidence |
| --- | --- | --- |
| `npm.cmd run test:docker` | 12 tests passed; 0 failures | [Backend unit](docs/evidence/final/backend-unit.log) |
| `npm.cmd run test:e2e` | 14 reported tests: 13 scenarios + parent test; all passed | [API integration](docs/evidence/final/api-e2e.log) |
| `npm.cmd run test:database` | 10 reported tests: 9 scenarios + parent test; all passed | [Database](docs/evidence/final/database.log) |
| `npm.cmd run test:notifications` | 5 reported tests: 4 scenarios + parent test; all passed | [Queue/SMTP](docs/evidence/final/notifications.log) |
| `npm.cmd run test:frontend` | 16 tests in 2 files passed | [Frontend](docs/evidence/final/frontend.log) |
| `npm.cmd run test:ui` against development | 1 browser test with 8 steps passed; 38.2s overall | [Browser](docs/evidence/final/browser.log) |
| Same browser test against isolated clone | 1 test with 8 steps passed; 50.1s overall | [Fresh browser](docs/evidence/final/fresh-browser.log) |
| `npm.cmd run typecheck` | Backend/frontend passed; repeated after browser assertion changes | [Initial](docs/evidence/final/typecheck.log), [final](docs/evidence/final/typecheck-final.log) |
| `npm.cmd run prisma:validate` | Prisma schema valid | [Prisma](docs/evidence/final/prisma.log) |
| `npm.cmd run build` | Nest TypeScript and Next production build succeeded | [Production builds](docs/evidence/final/build.log) |
| `npm.cmd audit --audit-level=low` | 0 vulnerabilities reported | [Dependency audit](docs/evidence/final/security-audit.log) |
| `npm.cmd run docker:validate` | Compose configuration validation exited 0 | [Compose validation](docs/evidence/final/compose-validation.log) |

No failing/skipped tests are counted as passing. Node test-runner parent tests are
identified above to avoid inflating the scenario count. Browser step counts are
not eight separate Playwright tests.

API coverage includes login and duplicate registration; privileged-role/identity
spoofing; malformed DTOs; Employee ownership; Agent/Admin restrictions; full status
sequence and invalid transitions; pagination/sorting/filtering; dashboard counts;
Admin role changes observed by an existing JWT; JWT signature/claims/expiration;
Redis logout; rate limiting; CORS/Helmet; and sanitized errors. Trigger-induced
history failure verifies transaction rollback; concurrent changes verify locking.
Database tests cover committed migration deployment, bcrypt, seed idempotency and
concurrency, defaults, uniqueness, enums, all seven FKs, delete actions and indexes.
Queue tests use real Redis/Mailpit and an SMTP failure proxy, testing deduplication,
temporary failure, exactly three retries, exhausted jobs/replay and malformed jobs.
Frontend tests cover forms, loading/empty/error states and the BFF security boundary.

## Real application workflow and database evidence

The browser used Microsoft Edge with actual Docker services and private seed
credentials. It verified Employee login/create/detail/filter/comment; Agent
assignment and actual email, OPEN → IN_PROGRESS → RESOLVED, two-party comments;
dashboard counts/link; Admin promotion/demotion; registration as Employee;
ownership 404; privileged-route rejection; CSRF rejection; HttpOnly cookie handling;
mobile navigation/keyboard/no horizontal overflow; logout revocation and expiry.
Tokens/passwords were not recorded in artifacts.

| Evidence | Development workflow | Isolated fresh workflow |
| --- | --- | --- |
| Ticket | `0bdddbe2-ac86-450f-9973-02247014fa4b` | `16e9b3c0-2c61-43e7-8a97-5b5e0981e321` |
| Mailpit message | `0RNs65k7JkvpWyS6DQ8Lze` | `25PQca8k5x944RCHBMF0Al` |
| Persisted status | RESOLVED | RESOLVED |
| History | Exactly 3 entries: assignment, OPEN → IN_PROGRESS, IN_PROGRESS → RESOLVED | Same exact API assertions |
| Comments | Exactly 2, Employee and Agent author IDs | Same exact API assertions |

[Browser JSON](docs/evidence/final/browser/browser-evidence.json) and
[fresh JSON](docs/evidence/final/fresh-browser/browser-evidence.json) identify the
other-owner tickets and registration accounts. A separate direct Prisma/BullMQ
probe verified the development ticket's rows and completed job
`assignment-fe100fd0-8176-470c-bc27-d115f6ded7f2`, attempt 1:
[database/queue evidence](docs/evidence/final/demo-database.json).
Dashboard UI assertions compared actual API counts; a later direct database count
includes the additional ownership-test ticket, so its OPEN count is one higher
than the earlier dashboard screenshot. Demo rows remain for review.

All five development screenshots were visually inspected:
[Employee detail](docs/evidence/final/browser/employee-ticket.png),
[Agent controls/history/comments](docs/evidence/final/browser/agent-workflow.png),
[dashboard](docs/evidence/final/browser/dashboard.png),
[Admin users](docs/evidence/final/browser/admin-users.png),
[390px mobile tickets](docs/evidence/final/browser/mobile-tickets.png).
The fresh run has matching evidence in `docs/evidence/final/fresh-browser/`.
Screenshots are supplementary; database/API/browser assertions establish behavior.

Browser invocation used these environment settings (PowerShell):

```powershell
$env:UI_EVIDENCE_DIR = '../../docs/evidence/final/browser'
npm.cmd run test:ui
Remove-Item Env:UI_EVIDENCE_DIR

$env:UI_ENV_FILE = '../../../../work/step6-fresh-clone-retry/.env'
$env:UI_EVIDENCE_DIR = '../../docs/evidence/final/fresh-browser'
$env:UI_BASE_URL = 'http://localhost:3100'
$env:UI_API_URL = 'http://localhost:4100'
$env:UI_MAILPIT_URL = 'http://localhost:8125'
npm.cmd run test:ui
Remove-Item Env:UI_ENV_FILE,Env:UI_EVIDENCE_DIR,Env:UI_BASE_URL,Env:UI_API_URL,Env:UI_MAILPIT_URL
```

Paths passed to the browser test resolve from `apps/frontend`, the npm workspace's
working directory. The direct database check ran as:

```powershell
$demo = Get-Content docs/evidence/final/browser/browser-evidence.json -Raw | ConvertFrom-Json
Get-Content scripts/verify-demo-database.cjs -Raw | docker compose run --rm -T -e "DEMO_TICKET_ID=$($demo.ticketId)" migrate node
```

## Docker, persistence and recovery

[Docker verification](docs/docker-verification.md) records commands, image sizes,
runtime users/dependencies, network/port inspection, outage checks and volume
lifecycle. A real separate Git clone reached six healthy services in **349.88
seconds (5m 49.88s)**. It automatically applied the committed migration and seeded
accounts. It used new private credentials/volumes, alternate loopback ports and
distinct image tags; the Docker host/cache was shared. No claim is made for a clean
second machine. The successful isolated project was removed after verification.

Backend build stage → runtime: 292.57 → 121.53 MiB (58.46% reduction).
Frontend build stage → runtime: 405.05 → 88.69 MiB (78.10% reduction).
These are Docker-reported image sizes, not download sizes. Final application
containers use UID 1000; backend/worker share one image with different commands.
PostgreSQL/Redis/SMTP/worker-health ports remain private. The six original service
IDs and healthy states are captured in [development health](docs/evidence/final/development-health.json).
Frontend/API health returned 200; Swagger `/api/docs` returned 200, with 15 paths,
18 operations, summaries and a Bearer scheme in [Swagger evidence](docs/evidence/final/swagger.json).

SMTP stop/recovery preserved assignment/history and completed the same job on
attempt 2. PostgreSQL stop produced health 503, then recovered. Redis stop made
protected requests and worker readiness return 503, then both recovered. These
were isolated-project outages, not interruptions to the user's development stack.
Ordinary isolated `down`/`up` retained identical database/queue state and seed hashes.
Deletion was then demonstrated only on explicitly verified disposable project
volumes. The existing development volume was never deleted.

Development snapshots after browser testing, before/after the isolated lifecycle
checks both contain 7 users, 4 categories, 11 tickets, 10 comments, 19 history rows,
1 migration, 7 queue jobs and digest
`54b3fec1efb481d4686dafae9a407717f132995245fc022aece6ead6ebc367c6`.
See [before](docs/evidence/final/development-state-before.json) and
[after](docs/evidence/final/development-state-after.json).

## Security verification and residual limitations

Bcrypt storage is tested against the database and private seed credentials.
Registration cannot choose a privileged role. JWTs must have a valid signature,
expiry and identity; current role is loaded from PostgreSQL. Redis revocation is
checked on protected requests. Authentication fails closed if Redis is unavailable.
Direct API tests cannot bypass ownership/role validation through manipulated UI
requests. CORS is restricted, Helmet enabled and errors sanitized.

The BFF keeps tokens in HttpOnly, SameSite=Strict cookies and forwards Bearer
authentication server-side. Cross-origin writes are rejected. No JWT is returned
to browser application JSON/localStorage. Secure-cookie behavior under HTTPS is
unit-tested; local Compose deliberately uses loopback HTTP. Login is limited to
10 requests/IP/minute, registration to 5. Browser users share the BFF's backend IP
limit, so one user can temporarily rate-limit others. Trusting arbitrary forwarded
headers was not introduced as a workaround.

`scripts/verify-security.cjs` scans tracked/untracked non-ignored worktree files,
all reachable Git blobs and captured development/isolated service logs against 15
configured secret values plus JWT/bcrypt patterns. It also rejects private `.env`
files in history. The final [scan result](docs/evidence/final/secret-scan.json)
records zero matches. Private environments and full service-log captures remain
outside the committed evidence; no secret values are printed by the scanner.

```powershell
node scripts/verify-security.cjs --extra-env ../../work/step6-fresh-clone/.env --extra-env ../../work/step6-fresh-clone-retry/.env --logs ../../work/step6-development-services.log --logs ../../work/step6-isolated-services.log
```

This bounded scan is not proof against every unknown secret format. `npm audit`
reported zero dependency vulnerabilities at execution; no OS-image CVE/SBOM scan,
penetration test, TLS deployment, external SMTP, load test or cross-browser matrix
was performed. No outbox exists: a crash after database commit but before enqueue
can lose a notification; SMTP acceptance before worker completion can duplicate it.
Stable history-based IDs deduplicate retained jobs, not all mail delivery forever.
Admins can demote themselves; no last-Admin safeguard/password-reset/refresh-token
stretch feature is claimed. See [delivery limits](docs/notifications.md) and
[frontend session/rate-limit details](docs/frontend.md).

## Failed attempts and corrections

- Initial PDF extraction with the default host Python failed because `pypdf` was
  absent. The available bundled Python extracted all nine pages; Poppler rendered
  page 6. Font warnings did not prevent the legible inspection.
- The first isolated Docker build failed with `npm ci` ECONNRESET during a
  host/network suspension. Its [log](docs/evidence/final/fresh-clone-interrupted.log)
  is preserved. A new isolated clone then passed in 349.88 seconds.
- A browser attempt failed with `ERR_NETWORK_IO_SUSPENDED` and an extended timeout:
  [interruption log](docs/evidence/final/browser-interrupted.log). This was not
  counted as a successful run.
- The next browser attempt exposed an assertion race: reading persisted ticket
  detail before the PATCH response had completed. The test now waits for a 200
  PATCH response, then asserts exact persisted history/comments. The application
  was not changed. [Failed assertion log](docs/evidence/final/browser-assertion-race.log)
  is retained; both subsequent full browser runs passed.
- On the final session resume, Docker Desktop was stopped (engine pipe absent).
  `docker desktop start` restarted the engine. `docker compose start --wait` was
  rejected as an unsupported flag before changing containers; plain
  `docker compose start postgres redis mailpit backend worker frontend` followed
  by explicit health polling is the compatible command. See
  [resumed startup](docs/evidence/final/resumed-services.log) and
  [resumed health](docs/evidence/final/resumed-health.json) for the final outcome.
  All six became healthy with unchanged container IDs. The existing migration/seed
  dependency also completed successfully. A repeated
  `Get-Content scripts/verify-runtime-state.cjs -Raw | docker compose run --rm -T migrate node`
  confirmed the exact previous database/queue digest and seed hashes:
  [resumed state](docs/evidence/final/resumed-state.json).

## Changes, commands and submission handoff

Changes are limited to:

- README and existing frontend/notification docs: final links, setup/recovery,
  verification controls and removal of obsolete stage wording.
- `apps/frontend/e2e/workflow.spec.ts`: selectable environment/origins/evidence
  directory, separate assignment/status verification, committed PATCH waiting and
  exact persisted API/history/comment assertions.
- Four audit helpers: `verify-fresh-clone.ps1`, `verify-outages.cjs`,
  `verify-demo-database.cjs`, `verify-security.cjs` under `scripts/`.
- Required checklist, Docker explanation and this final report.
- `.gitignore` allows only final-stage terminal evidence logs; private environments
  remain ignored. Sanitized JSON, actual terminal logs and browser PNGs are included.

[The exact changed-file manifest](docs/evidence/final/changed-files.txt) includes
every evidence artifact as well as source/docs. The test commands above, Docker
commands in [Docker verification](docs/docker-verification.md) and executable audit
helpers record the operations performed; output-capture wrappers are omitted from
command examples. Text evidence is normalized to UTF-8/LF with trailing whitespace
removed; results/error text are preserved. Screenshots are unmodified.
Additional final checks used `node --check` on each new `.cjs` helper, PowerShell's
parser on the clone helper, local Markdown-link existence checks, checklist row
counts and `git diff --check` (including the staged diff). All passed before commit.

The repository
contains the complete UI/API, Dockerfiles/Compose, schema/committed migration/ERD,
Swagger, automated tests and documentation. Existing tests/builds pass; the three
documented partial audit items remain visible. Final changes are committed locally
after verification, without rewriting history or pushing to a remote. No next-stage
work or optional application feature is included.
