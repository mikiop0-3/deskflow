# Step 5 verification — connected Next.js frontend

Baseline: `e2a9e82` (Step 4). Work stayed in the existing `outputs/deskflow`
repository. The assignment, existing Prisma
schema, Nest controllers/DTOs, live Swagger document, notification workflow and
Compose configuration were inspected before implementation.

## Implemented scope

- Tailwind CSS, shadcn/ui, TanStack Query, React Hook Form/Zod and a typed Fetch client.
- Login, Employee registration, current-user session and real Redis-backed logout.
  Next's BFF keeps the JWT in an HttpOnly cookie and forwards Bearer authentication
  to the existing Nest API. Exact-origin/custom-header CSRF checks protect mutations.
- Responsive ticket list, URL filters/sorting/pagination, ticket creation, detail,
  comments and history; Agent/Admin assignment, priority and sequential status updates.
- Support dashboard and Admin user-role dialog. Database roles remain authoritative.
- Loading, empty, retry/error and success states; mobile navigation and keyboard support.
- Frontend/server-proxy tests, real Edge browser workflow, documentation and evidence.

No backend application code, Prisma schema, SQL migration, seed implementation,
worker behavior, Dockerfile stages, published ports or named volumes were changed.
The Compose change adds `APP_ORIGIN` to the frontend. Ignore files additionally
exclude browser artifacts. Existing health-route formatting changed without changing
its response. No final submission work or optional stretch goals were started.

## Executed checks

| Check | Actual result |
| --- | --- |
| Workspace TypeScript checks | Passed for backend and frontend. Frontend was checked again after the logout fix. |
| Prisma validation | Passed; existing schema valid. |
| Local backend tests | 12 passed, 0 failed. |
| Frontend Vitest | 2 files, 16 tests passed, 0 failed, including pagination/filter requests and BFF security/error cases. |
| Local production builds | Nest and Next builds passed. |
| Docker production builds | Frontend standalone image and `migrate`/db-tools image built successfully. Final frontend was rebuilt after the logout fix. |
| Backend tests inside Docker | 12 passed, 0 failed. |
| Real API suite inside Docker | 13 scenarios plus parent test: 14 passed, 0 failed. Separate temporary database/Redis namespace. |
| Database suite inside Docker | 9 scenarios plus parent test: 10 passed, 0 failed. Migration, seed, defaults, relations, indexes and constraints. |
| Notification suite inside Docker | 4 scenarios plus parent test: 5 passed, 0 failed. Delivery, deduplication, temporary failure/recovery and exactly three retries. |
| Real browser E2E | 1 Edge test with 7 workflow steps passed; final run 31.1 seconds overall, 27.3 seconds test time. |
| Security audit | `found 0 vulnerabilities` with `--audit-level=low`. |
| Compose validation | Passed with `.env.example`; no real secrets printed. |
| Migration/seed rerun | No pending migrations; seed succeeded and persisted-data digest remained identical. |
| Normal Docker restart | All six services running/healthy afterward; persisted-data digest unchanged. |
| HTTP health endpoints | Frontend and backend returned healthy responses; backend database check reported up. |
| Non-root execution | Checked with `id` inside all six containers. Application processes use UID 1000 (`node`). |
| Staged-file secret scan | Passed across 146 tracked/staged repository files; no actual database/seed passwords, JWT secret or private environment files found. |
| Git whitespace check | Passed after removing one extra blank line at the end of this report. |
| Login after restart | HTTP 200; `X-Frame-Options: DENY`. |

The backend/database/notification suites ran inside Docker. Vitest and Playwright
ran on the Windows host, with Playwright connecting to the real Docker services.
No claim is made that browser tests ran inside a container.

## Real browser and email evidence

The browser used the three seeded roles from the ignored `.env`, plus a randomly
registered Employee. It verified these steps against the real services:

1. Protected-route redirect, seeded Employee login, reload persistence, HttpOnly/
   SameSite cookie, no JWT in login JSON, no session in JavaScript/localStorage.
2. Employee creates a Network/High ticket, adds a comment, filters the list and
   sees the empty result state and initial history.
3. Seeded Agent assigns the ticket, changes OPEN to IN_PROGRESS, comments and
   advances to RESOLVED. The Employee sees the Agent reply. History shows actor,
   assignment and status events. The actual Mailpit email contains the ticket ID.
4. Dashboard counts match the live API and the Resolved card links to a filtered list.
5. Registration creates an Employee; another Employee's ticket is hidden with 404.
   Employee dashboard/users access is denied. Cross-origin logout returns 403 and
   attempted ADMIN registration returns 400.
6. Admin promotes the new Employee to AGENT and demotes them again; the existing
   session gains and then loses dashboard access. Seed account roles stay unchanged.
7. Mobile navigation opens/closes by keyboard, fits a 390px viewport, and signs out.
   The old JWT is rejected by Nest after logout. A correctly signed but expired JWT
   with a new jti triggers cookie removal and the expired-session sign-in redirect.

The final demonstration ticket is `2037c304-0103-4cba-b7cc-0f1011ae47fb`.
The inaccessible other-Employee ticket is `025c3dc5-4c59-431a-8516-e135f1a2f46a`.
Mailpit message `3a3SvUFuoktVuBzAU4H7MO` was delivered by the running worker and
remained readable after the normal restart. See the local [Mailpit inbox](http://localhost:8025).

- [Sanitized browser evidence](docs/step5/browser-evidence.json)
- [Runtime, persistence and email evidence](docs/step5/runtime-evidence.json)
- [Employee ticket screenshot](docs/step5/employee-ticket.png)
- [Agent assignment, comments and history screenshot](docs/step5/agent-workflow.png)
- [Dashboard screenshot](docs/step5/dashboard.png)
- [Admin users screenshot](docs/step5/admin-users.png)
- [Mobile ticket list screenshot](docs/step5/mobile-tickets.png)

Screenshots were visually inspected. They show actual API data; no mock business
records are used in the browser test. Traces/video are disabled and screenshots
exclude credential forms. Demo data from all three browser attempts remains for
inspection: 6 users, 4 categories, 8 tickets, 6 comments, 13 history rows, one applied
migration and 5 retained production notification jobs. The three extra accounts
remain Employees. The snapshot includes full database rows and job metadata in a
SHA-256 digest, while publishing neither passwords nor password hashes:

```text
a95a369c64162a8ac313a8e0d55cd769aaffa6130f251953f10d2ca63355a04c
```

This digest matched before reseeding, after reseeding and after restarting. The
check also verified all seeded password hashes with bcrypt. Backend, worker,
PostgreSQL, Redis and Mailpit retained their original container IDs; only the
frontend container was replaced for the update.

## Commands executed

Commands were run from the repository root in PowerShell unless specified. `npm.cmd`
and `npx.cmd` are the Windows executables; the scripts are also usable with `npm`/
`npx` elsewhere. Long command output was redirected to the workspace's `../../work/`
directory and inspected; sanitized evidence is committed under `docs/step5/`.

Inspection included `git status --short`, `git log`, `git diff`, `rg --files`, reads
of the actual source/configuration and `http://localhost:4000/api/docs-json`.

Dependency setup and component acquisition:

```powershell
npm.cmd install --save-exact --workspace @deskflow/frontend @tanstack/react-query react-hook-form @hookform/resolvers zod clsx tailwind-merge lucide-react class-variance-authority radix-ui
npm.cmd install --save-dev --save-exact --workspace @deskflow/frontend tailwindcss @tailwindcss/postcss tw-animate-css vitest @vitejs/plugin-react @testing-library/react @testing-library/jest-dom @testing-library/user-event jsdom @playwright/test
npx.cmd --yes shadcn@latest add button card input label badge dialog sheet skeleton textarea table --yes --cwd apps/frontend
npx.cmd --yes prettier@latest --write 'apps/frontend/src/**/*.{ts,tsx,css}' 'apps/frontend/test/**/*.{ts,tsx}' 'apps/frontend/e2e/*.ts' 'apps/frontend/*.mts' 'apps/frontend/*.mjs' 'apps/frontend/playwright.config.ts'
```

The shadcn CLI failed with `ENOTFOUND ui.shadcn.com`. The ten official component
registry JSON files were then retrieved successfully with PowerShell
`Invoke-WebRequest` from `https://ui.shadcn.com/r/styles/new-york-v4/<name>.json`.
Their source was saved under `src/components/ui`, local imports adjusted and the
official MIT license included. The CLI failure is not reported as a successful
CLI run. Source/test files changed later were formatted with the same Prettier
command restricted to those paths.

Validation and tests (some were rerun after the fixes below):

```powershell
npm.cmd run typecheck --workspace @deskflow/frontend
npm.cmd run test:frontend
$env:NEXT_TELEMETRY_DISABLED='1'
npm.cmd run build --workspace @deskflow/frontend
npm.cmd run typecheck
npm.cmd run prisma:validate
npm.cmd test
npm.cmd run build
npm.cmd audit --audit-level=low
npm.cmd run docker:validate
docker compose build frontend migrate
docker compose build frontend
docker compose up --detach --no-build --no-deps --wait --wait-timeout 120 frontend
npm.cmd run test:docker
npm.cmd run test:e2e
npm.cmd run test:database
npm.cmd run test:notifications
npm.cmd run test:ui
```

Persistence and restart check:

```powershell
Get-Content -Raw scripts/verify-runtime-state.cjs | docker compose run --rm -T migrate node > ../../work/step5-state-before.json
npm.cmd run db:setup
Get-Content -Raw scripts/verify-runtime-state.cjs | docker compose run --rm -T migrate node > ../../work/step5-state-reseed.json
$before=Get-Content ../../work/step5-state-before.json -Raw | ConvertFrom-Json
$reseed=Get-Content ../../work/step5-state-reseed.json -Raw | ConvertFrom-Json
if ($before.digest -ne $reseed.digest) { throw 'Seed changed persisted data' }
docker compose restart frontend backend worker postgres redis mailpit
docker compose up --detach --no-build --no-deps --no-recreate --wait --wait-timeout 120 frontend backend worker postgres redis mailpit
Get-Content -Raw scripts/verify-runtime-state.cjs | docker compose run --rm -T migrate node > ../../work/step5-state-after.json
$after=Get-Content ../../work/step5-state-after.json -Raw | ConvertFrom-Json
if ($before.digest -ne $after.digest) { throw 'Persistence digest changed after restart' }
docker compose ps --format '{{.Service}} {{.ID}} {{.State}} {{.Health}}'
Invoke-RestMethod http://localhost:3000/health
Invoke-RestMethod http://localhost:4000/health
$browser=Get-Content docs/step5/browser-evidence.json -Raw | ConvertFrom-Json
$mail=Invoke-RestMethod "http://localhost:8025/api/v1/message/$($browser.mailpitId)"
if (!$mail.Text.Contains($browser.ticketId)) { throw 'Expected assignment email missing after restart' }
foreach ($service in @('frontend','backend','worker','postgres','redis','mailpit')) { docker compose exec -T $service id }
docker compose logs --tail=12 worker
git diff --check
```

Final Git checks and the requested local commit:

```powershell
git add -- .
git diff --cached --check
node ../../work/check-step3-secrets.cjs
git commit -m "feat(frontend): add secure role-based DeskFlow workspace"
git status --short
git log -1 --format='%h %s'
```

The existing secret-check helper compares staged content against the actual five
private values in the ignored `.env` without printing those values. No remote push
is part of this stage.

## Failures found and resolved

- Preliminary TypeScript checks caught optional session data, a union of test
  headers and possibly missing seed environment values. Types and explicit
  credential validation were corrected; subsequent checks passed.
- The first browser attempt reached real email delivery and ownership denial, but
  its alert locator also matched Next's route announcer. Alerts were scoped to main.
- The second attempt exposed a real logout race: clearing active queries allowed
  a late 401 to replace normal sign-out with an expired-session message. Session
  termination now has a single redirect handler, cancels/clears cached requests,
  ignores late events and performs a full navigation. The complete third attempt
  passed, including direct verification of Redis token revocation and JWT expiry.
- Vitest's initial config-loader warning was removed by naming its ESM config
  `vitest.config.mts`. Playwright's harmless `NO_COLOR`/`FORCE_COLOR` warning remains
  in terminal output. It did not fail a test.

## Limits and remaining issues

No blocking failures remain. Only Microsoft Edge was exercised; other browsers
and a deployed HTTPS environment were not tested. Secure `__Host-` cookie behavior
is covered by proxy tests; local Compose intentionally uses HTTP loopback.

Nest currently sees the BFF's IP, so login/registration rate limits are shared
across frontend users. There are no refresh tokens. Dashboard unassigned review
opens all tickets because the existing API has no assignee filter; Agent lookup
retains the existing 100-account cap. Historical assignment names are not supplied
by the API, so recorded IDs are retained when a name is unavailable.

Assignment email guarantees and crash/retry limitations are unchanged from Step 4.
The notification regression suite was rerun; this stage did not repeat the manual
Mailpit-container outage demonstration from Step 4. Normal Mailpit restart and
email persistence were verified here. Mailpit's inbox is not on a named volume and
is not promised to survive container replacement.

See [frontend documentation](docs/frontend.md) for architecture, security and local
development instructions. Stop after Step 5.

## Changed files

70 changed or added files, including this report and browser evidence:

```text
.dockerignore
.env.example
.gitignore
README.md
STEP5_VERIFICATION.md
apps/backend/Dockerfile.dockerignore
apps/frontend/Dockerfile.dockerignore
apps/frontend/components.json
apps/frontend/e2e/workflow.spec.ts
apps/frontend/next.config.mjs
apps/frontend/package.json
apps/frontend/playwright.config.ts
apps/frontend/postcss.config.mjs
apps/frontend/src/app/(desk)/dashboard/page.tsx
apps/frontend/src/app/(desk)/layout.tsx
apps/frontend/src/app/(desk)/tickets/[id]/page.tsx
apps/frontend/src/app/(desk)/tickets/new/page.tsx
apps/frontend/src/app/(desk)/tickets/page.tsx
apps/frontend/src/app/(desk)/users/page.tsx
apps/frontend/src/app/api/backend/[...path]/route.ts
apps/frontend/src/app/error.tsx
apps/frontend/src/app/globals.css
apps/frontend/src/app/health/route.ts
apps/frontend/src/app/layout.tsx
apps/frontend/src/app/login/page.tsx
apps/frontend/src/app/not-found.tsx
apps/frontend/src/app/page.tsx
apps/frontend/src/app/register/page.tsx
apps/frontend/src/components/app-shell.tsx
apps/frontend/src/components/auth-form.tsx
apps/frontend/src/components/create-ticket.tsx
apps/frontend/src/components/dashboard.tsx
apps/frontend/src/components/providers.tsx
apps/frontend/src/components/shared.tsx
apps/frontend/src/components/ticket-detail.tsx
apps/frontend/src/components/ticket-list.tsx
apps/frontend/src/components/ui/LICENSE.md
apps/frontend/src/components/ui/badge.tsx
apps/frontend/src/components/ui/button.tsx
apps/frontend/src/components/ui/card.tsx
apps/frontend/src/components/ui/dialog.tsx
apps/frontend/src/components/ui/input.tsx
apps/frontend/src/components/ui/label.tsx
apps/frontend/src/components/ui/sheet.tsx
apps/frontend/src/components/ui/skeleton.tsx
apps/frontend/src/components/ui/table.tsx
apps/frontend/src/components/ui/textarea.tsx
apps/frontend/src/components/users.tsx
apps/frontend/src/lib/api.ts
apps/frontend/src/lib/schemas.ts
apps/frontend/src/lib/server/proxy.ts
apps/frontend/src/lib/types.ts
apps/frontend/src/lib/utils.ts
apps/frontend/test/components.test.tsx
apps/frontend/test/proxy.test.ts
apps/frontend/test/setup.ts
apps/frontend/tsconfig.json
apps/frontend/vitest.config.mts
docker-compose.yml
docs/frontend.md
docs/step5/admin-users.png
docs/step5/agent-workflow.png
docs/step5/browser-evidence.json
docs/step5/dashboard.png
docs/step5/employee-ticket.png
docs/step5/mobile-tickets.png
docs/step5/runtime-evidence.json
package-lock.json
package.json
scripts/verify-runtime-state.cjs
```
