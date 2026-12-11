# Assignment requirements audit

Source: the original **DeskFlow Internship Project Assignment**, nine pages,
SHA-256 `3DEADE8C9E1044A22A4AFCF165E49A0D2053CFC1628BC6447CD947547D6D9D0A`.
All nine pages were reread; the Docker requirements on page 6 were also rendered
and inspected. The application baseline is `43629c8`; Step 6 adds verification and
submission documentation rather than new application features.

**PASS** means implementation and cited evidence satisfy the bounded requirement.
**PARTIAL** identifies an explicit verification/scope limit. **FAIL** means a known
mandatory requirement is missing or a required check currently fails. A PASS is
not a certification for arbitrary deployment environments. Historical failed runs
are retained and explained in [FINAL_VERIFICATION](../FINAL_VERIFICATION.md).

Evidence abbreviations link to actual final-stage runs:
[UNIT](evidence/final/backend-unit.log), [API](evidence/final/api-e2e.log),
[DB](evidence/final/database.log), [QUEUE](evidence/final/notifications.log),
[UI](evidence/final/browser.log), [FRONT](evidence/final/frontend.log),
[CLONE](evidence/final/fresh-clone.json), [FRESH-UI](evidence/final/fresh-browser.log).

## Functional requirements and roles — pages 2–3

| ID / requirement | Status | Implementing files | Evidence | Limitation |
| --- | --- | --- | --- | --- |
| F01 Register, login and logout with JWT | PASS | `auth/auth.controller.ts`, `auth/auth.service.ts`, `security/guards.ts` under `apps/backend/src`; frontend `auth-form.tsx`, `lib/server/proxy.ts` | API login/JWT/logout scenarios; UI normal logout, revoked JWT and expired-token redirect | Access tokens only; no refresh-token stretch goal |
| F02 Secure bcrypt/argon2 password storage | PASS | Backend `auth/auth.service.ts`; `prisma/seed-data.ts` | DB bcrypt verification; runtime seed-hash check; public API excludes hashes | Seed credentials remain private environment inputs, not database plaintext |
| F03 View own profile | PASS | Backend `users/users.controller.ts`, `users/users.service.ts`; frontend `components/providers.tsx`, `app-shell.tsx` | API `/users/me`, `/auth/me`; session/UI tests | No separate profile-edit feature required |
| F04 Admin lists users and changes roles | PASS | Backend `users/*`; frontend `components/users.tsx`, `app/(desk)/users/page.tsx` | API and UI promotion/demotion using the same existing session | No last-Admin safeguard; deliberate Admin actions can remove Admin access |
| F05 Create tickets with title, description, category and priority | PASS | Backend `tickets/tickets.dto.ts`, `tickets.service.ts`; frontend `create-ticket.tsx`, `lib/schemas.ts` | API creation/validation; UI creates real Network/High tickets | Creator/status are derived on server; no arbitrary editing by Employee |
| F06 Open → In Progress → Resolved → Closed | PASS | Backend `tickets/tickets.service.ts`; frontend `lib/types.ts`, `ticket-detail.tsx` | API full sequence, skipped/backward/reopen rejection; UI through Resolved | Closed cannot be reopened |
| F07 Assign tickets to eligible Agents | PASS | Backend `tickets/tickets.service.ts`; frontend `ticket-detail.tsx` | API rejects Employee/Admin assignees; UI assignment; direct DB evidence | Agent lookup capped at 100; existing assignments remain if role later changes |
| F08 Employee/Agent comments with author and time | PASS | Backend `comments/*`; frontend `ticket-detail.tsx` | API author spoof rejection; UI two-party conversation; DB author IDs | Comments on Closed tickets allowed; assignment does not forbid them |
| F09 History records actor, field, old/new values and time | PASS | Backend `tickets/tickets.service.ts`; Prisma `TicketHistory`; frontend `ticket-detail.tsx` | API rollback/concurrency tests; `demo-database.json` checks three exact rows | Priority edits are not audited because status/assignment are the required events |
| F10 Assignment email uses a queue and appears in Mailpit | PASS | Backend `notifications/*`, `worker.ts` | QUEUE; UI/FRESH-UI; `demo-database.json` completed job; Mailpit IDs in browser evidence | Post-commit enqueue/SMTP duplicate limits documented |
| F11 Status/priority filtering, date sorting and pagination | PASS | Backend `tickets/tickets.dto.ts`, `common/dto.ts`, `tickets.service.ts`; frontend `ticket-list.tsx` | API page size/sort/filter tests; FRONT pagination/filter test; UI filters | Ticket UI uses pages of 10; API maximum 100 |
| F12 Dashboard status counts and unassigned count | PASS | Backend `dashboard/*`; frontend `dashboard.tsx` | API compares counts to database; UI compares actual counts and opens filtered list | Unassigned review opens all tickets; API has no assignee filter |
| F13 Employee can access/comment only on own tickets | PASS | Backend `tickets.service.ts` visibility, `comments.service.ts`, guards | API denies detail/list/comments/history leakage; UI ownership 404; direct manipulated API requests | Inaccessible ticket existence is hidden with 404 |
| F14 Agent sees/supports all tickets; Admin adds role management | PASS | Backend `security/access.ts`, `guards.ts`, controllers; frontend role navigation/controls | API role restrictions; UI support controls, dashboard and Admin role changes | Backend remains authoritative; UI session polls/focus-refreshes |
| F15 Fixed roles and four seeded categories | PASS | `prisma/schema.prisma`, `prisma/seed-data.ts`; backend `auth.service.ts` | DB enums/defaults/unique constraints; API privileged-registration rejection | No category-management or dynamic-permission feature |

## Backend and database — page 4

Paths in this section are relative to `apps/backend/` unless stated otherwise.

| ID / requirement | Status | Implementing files | Evidence | Limitation |
| --- | --- | --- | --- | --- |
| B01 Nest modules for auth/users/tickets/comments/notifications/dashboard/health | PASS | `src/app.module.ts`, module/controller/service files in each named directory | Source review; UNIT/API boot and exercise actual Nest modules | Shared Prisma/security modules support these domains |
| B02 Controllers delegate business logic; DTOs/guards/services are modular | PASS | `src/*/*.controller.ts`, `*.service.ts`, `*.dto.ts`, `security/guards.ts` | Source review plus API tests | Controller decorators retain validation/documentation responsibility |
| B03 User entity: ID/name/unique email/hash/role/timestamps | PASS | `prisma/schema.prisma`, committed migration | DB constraints/defaults and seed tests | Email is normalized in application/seed code |
| B04 Category: ID and unique name | PASS | Same schema/migration; `prisma/seed-data.ts` | DB unique constraint and four fixed categories | Category administration not required |
| B05 Ticket: fields, category/creator/nullable assignee and timestamps | PASS | Same schema/migration | DB relationship/default/enum tests; actual browser ticket persisted | Relational keys do not encode roles; service validates Agent assignment |
| B06 Comment: ticket/author/body/createdAt | PASS | Same schema/migration; `src/comments/comments.service.ts` | DB foreign keys; API/DB comments and author IDs | No comment editing/deletion requirement |
| B07 TicketHistory: ticket/actor/field/oldValue/newValue/createdAt | PASS | Same schema/migration; `src/tickets/tickets.service.ts` | DB foreign keys; exact browser-event DB assertions | Historical assignee names may display IDs |
| B08 Committed migrations, FKs and status/assigneeId/createdAt indexes | PASS | `prisma/migrations/20261207000000_initial_schema/migration.sql`, schema | DB tests inspect all seven FKs, uniqueness, indexes and restrictive deletes | Deploy uses committed SQL; no `db push` |
| B09 Seed Admin/Agent/Employee and categories idempotently | PASS | `prisma/seed.ts`, `seed-data.ts`, `prisma.config.ts` | DB seed/concurrency tests; fresh migrate logs; state digest | Existing passwords/roles are preserved; role conflict fails safely |
| B10 ERD showing relationships | PASS | Repository `docs/database.md` | Compared Mermaid entities, cardinalities and FKs with schema/migration | Mentor's oral explanation remains a human assessment |
| B11 Status/assignment and history are one transaction | PASS | `src/tickets/tickets.service.ts` | API trigger-induced history failure rolls back ticket; concurrent transition test; UNIT post-commit enqueue test | PostgreSQL transaction does not include Redis/SMTP |
| B12 Role guard and Employee ownership on backend | PASS | `src/security/guards.ts`, `access.ts`, `tickets.service.ts` | API direct requests reject unauthorized/other-owner actions | Already authenticated in-flight requests may finish after a role change |
| B13 Redis/BullMQ producer, separate worker, Nodemailer/Mailpit | PASS | `src/notifications/*`, `src/worker.ts`, repository Compose | QUEUE, UI and fresh UI actual emails/jobs | Worker uses the same backend runtime image |
| B14 Three retries with backoff | PASS | `src/notifications/notification.queue.ts`, `email.processor.ts` | QUEUE proves initial + exactly 3 retries, recovery and retry exhaustion | Exponential defaults 10/20/40 seconds; failed jobs require operator review |
| B15 class-validator, global validation and consistent errors | PASS | `src/common/http.ts`, DTOs, `common/dto.ts` | API malformed/unknown/identity-field rejection and sanitized failure tests | Health intentionally retains its infrastructure-specific response |
| B16 All endpoints in Swagger with Bearer auth | PASS | Controller response/operation decorators, `src/common/http.ts`, `common/api.ts`, `common/responses.ts` | Live `/api/docs` 200; 15 paths/18 operations with summaries; Bearer scheme and API tests | API documentation version remains 0.4.0; application package tag is 0.1.0 |
| B17 Helmet, restricted CORS, login limit, safe logs | PASS | `src/common/http.ts`, `security/guards.ts`, `redis.service.ts`, `main.ts` | API Helmet/CORS/429/Redis fail-closed checks; security scan | BFF users share one backend IP limit; local HTTP only |
| B18 GET /health checks API and database; Docker probes it | PASS | `src/health/*`, repository Compose | UNIT success/failure/timeout; live health; isolated PostgreSQL outage | Readiness is not an uptime guarantee |
| B19 Ticket service unit tests and login/create/ownership e2e | PASS | `test/tickets.unit.test.ts`, `test/api.e2e.test.ts` | UNIT 12 and API 14 reported tests, including parent test | API suite substitutes no business database; uses disposable real PostgreSQL |

## Frontend — page 5

Paths are relative to `apps/frontend/` unless stated otherwise.

| ID / requirement | Status | Implementing files | Evidence | Limitation |
| --- | --- | --- | --- | --- |
| W01 Responsive Next App Router/TypeScript with layouts/protected routes | PASS | `src/app/(desk)/layout.tsx`, route pages, `components/app-shell.tsx`, `tsconfig.json` | TypeScript/build logs; UI/FRESH-UI; mobile screenshot/overflow/keyboard checks | Edge tested; other engines not independently exercised |
| W02 Typed components/API responses | PASS | `src/lib/types.ts`, `api.ts`, typed components | Workspace TypeScript and production builds | Compile-time types supplement, not replace, server validation |
| W03 Tailwind CSS and shadcn/ui | PASS | `postcss.config.mjs`, `components.json`, `src/app/globals.css`, `components/ui/*` | Builds and visual screenshot review; shadcn license included | Native selects are used for simple accessible dropdowns |
| W04 TanStack Query for server data/cache/pagination/mutations/invalidation | PASS | `components/providers.tsx`, data page components | FRONT and UI mutations; source review of query invalidation and role changes | Data is refreshed on focus/poll rather than realtime push |
| W05 RHF + Zod login/register/new-ticket validation | PASS | `auth-form.tsx`, `create-ticket.tsx`, `lib/schemas.ts` | FRONT validation tests and real UI submissions | Backend repeats all security validation |
| W06 Central Fetch/Axios client with environment API base/error handling | PASS | `src/lib/api.ts`, `src/lib/server/proxy.ts`; Compose environment | FRONT proxy tests and both real origins 3000/3100 | Browser uses a fixed same-origin BFF path; server destination is environmental |
| W07 All required auth/ticket/detail/dashboard/Admin users pages | PASS | `src/app/login`, `register`, `(desk)/*`; feature components | UI/FRESH-UI eight steps through all required workflows | No unrequested profile editor/category screen/charts |
| W08 Loading/empty/error states on server-data pages | PASS | `components/shared.tsx` and every data component | FRONT deterministic loading/empty/error tests; UI empty/403/404; source review of all query branches | Every possible network failure on every page was not individually simulated in a browser |
| W09 Server state not duplicated in a global store; small UI state local | PASS | TanStack provider, local dialog/filter/page state | Source review; no extra store dependency | Session-navigation guard is UI control state, not copied API data |
| W10 Secure session handling and backend-enforced role controls | PASS | BFF, providers, app-shell, role-aware pages; existing Nest guards | FRONT cookie/CSRF/allowlist/upstream/logout failures; UI cookie, expiry, revocation, ownership, roles | HTTPS cookie configuration unit-tested; no deployed TLS end-to-end test |

## Docker, working in containers and delivery — pages 6–9

| ID / requirement | Status | Implementing files | Evidence | Limitation |
| --- | --- | --- | --- | --- |
| D01 Six-service architecture; frontend 3000/API 4000/Mailpit 8025 | PASS | `docker-compose.yml` | Existing project health and real browser workflow | Isolated clone intentionally maps alternate host ports to avoid collision |
| D02 Worker uses backend image, different startup command | PASS | Compose `x-backend-image`, worker command; backend Dockerfile | Runtime image identity/config check; actual email delivery | Worker health port stays private |
| D03 Backend multi-stage/non-root/production-only final dependencies | PASS | `apps/backend/Dockerfile` | Image inspection and runtime dependency check in `docker-verification.md` | db-tools/build stages deliberately retain dev tools; they are not production runtime |
| D04 Frontend multi-stage, standalone, non-root | PASS | `apps/frontend/Dockerfile`, `next.config.mjs` | Real production image/build, UID/dependency inspection, browser test | Standalone contains traced Next runtime internals |
| D05 .dockerignore excludes dependencies/Git/env/build artifacts | PASS | Root and Dockerfile-specific `.dockerignore` files | Source review, actual Docker builds, runtime inspection | Public `.env.example` is excluded from image contexts too |
| D06 Private network, service DNS, no public DB/Redis | PASS | Compose internal `deskflow` bridge and edge bridge | Fresh workflow traverses all services; network/port inspection | UI/API/inbox mappings are localhost only; remote TLS is outside local setup |
| D07 Named PostgreSQL volume | PASS | Compose `postgres_data` mount | Isolated before/after data digests and volume inspection | Volume deletion destroys data; not a backup |
| D08 Health checks and healthy startup dependencies | PASS | Compose healthchecks/depends_on | Fresh startup six healthy; migrate exits 0 first; dependency outage checks | `depends_on` governs startup, not continuous supervision |
| D09 Migrate deploy + seed before API | PASS | Compose migrate/db-tools CMD; backend scripts | Fresh migration/seed terminal evidence; DB migration suite | Credentials must be configured before startup |
| D10 Documented environment/no committed secrets or hardcoded Docker secrets | PASS | `.env.example`, README, ignores; security-check script | Reachable-history/worktree/log scan and source review | Pattern/known-value scans are bounded, not universal secret detection |
| D11 up/down/logs/migrate/seed/test commands | PASS | Root `package.json`, README | Executed commands and recorded logs | Host npm optional for Docker-only startup |
| D12 Unit/e2e inside backend container with isolated test database | PASS | db-tools target; root test scripts; backend test suites | Committed UNIT/API/DB/QUEUE terminal evidence | Tooling target comes from backend Dockerfile; production runtime omits dev tools |
| D13 Debug with logs/exec/ps | PASS | README, FINAL_DEMO, audit scripts | Actual logs, `id`, health/DNS/queue/DB inspections | Human troubleshooting confidence assessed at mentor demo |
| D14 Version tags and before/after multi-stage image size comparison | PASS | Compose image tags; Docker build targets; `docs/docker-verification.md` | Measured build-stage versus final runtime bytes in image evidence | Measures build-stage removal, not a historical single-stage release or compressed transfer size |
| D15 Data survives down/up; explain down -v | PASS | Named volumes; persistence verification and demo docs | Isolated project data digest and volume lifecycle evidence | Only disposable verification volumes are eligible for deletion; development volumes preserved |
| D16 Fresh clone starts within ten minutes | PARTIAL | README, `scripts/verify-fresh-clone.ps1` | Actual clean local clone: 349.88 seconds to six healthy; fresh UI passed | Same host with Docker cache available, not a clean second machine. First attempt interrupted by network/suspension |
| D17 Repository includes complete UI/API/Docker/schema/migrations/ERD/Swagger | PASS | `apps/*`, Compose, schema/migrations, docs/database.md | Source manifest, builds, tests and live Swagger | Local Git repository; no publishing/push requested |
| D18 README prerequisites/env/Docker/tests/seed accounts/architecture | PASS | README, linked API/frontend/notification/Docker docs | Fresh-clone setup follows configuration and startup instructions | No real passwords published; users supply their own secret values |
| D19 Container test terminal output/screenshots included | PASS | `docs/evidence/final/*.log` and browser PNGs/JSON | Actual final-stage evidence, including failed/interrupted runs | Screenshots do not replace assertions; no tokens/forms recorded |
| D20 Final 10-15 minute demonstration | PARTIAL | Browser workflow | Automated browser test | Live demonstration pending |
| D21 No plaintext stored passwords/frontend-only auth/monolithic backend/mock final data/root runtimes | PASS | Auth/guards/modular source, real client, Dockerfiles | DB/API/UI/runtime inspections and tests | Mock responses exist only in deterministic unit/component tests |
| D22 Small, meaningful Git commits; no failing-test push | PARTIAL | Existing staged baseline history and final audit commit | Git log/status, final tests, secret scan | Commit messages are meaningful, but prior feature-stage commits are large (Step 5: 70 files). Existing history is preserved; no remote push performed |

The recommended two-week schedule, daily mentor check-ins and week-one review on
page 7 are human planning guidance; this audit does not invent retrospective
attendance or mentor approval. Page 8's weighted scorecard is a rubric, not a score
this implementation awards itself.

The explicitly optional attachments/MinIO, refresh tokens, search/charts, dashboard
caching, extra email triggers, development hot reload override, production override
and backup-script stretch goals are excluded. The isolated port override is only
a verification fixture, not a new development/deployment feature.

Technical readiness and any remaining limits are stated in
[FINAL_VERIFICATION.md](../FINAL_VERIFICATION.md); this checklist does not claim
unqualified 100% compliance.
