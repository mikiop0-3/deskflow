# DeskFlow frontend

The Next.js App Router frontend uses Tailwind CSS, shadcn/ui components,
TanStack Query, React Hook Form and Zod. All displayed business data comes from
the existing NestJS API. The backend remains the authority for permissions.

## Pages and workflows

| Route | Access and behavior |
| --- | --- |
| `/login`, `/register` | Sign in or create an Employee account. Registration has no role field. |
| `/tickets` | Employees see their own requests; Agents/Admins see all. Status/priority filters, date order and page number are stored in the URL. Pages contain 10 tickets. |
| `/tickets/new` | Categories come from the API. Submit title, description, category and priority; the API supplies creator and OPEN status. |
| `/tickets/[id]` | Details, paginated comments and history. Support roles can assign an eligible Agent, change priority and advance to the next status. |
| `/dashboard` | Agents/Admins see real status counts and unassigned count. Status cards link to filtered lists. |
| `/users` | Admins list users, 20 per page, and change roles in a keyboard-accessible dialog. |

Successful mutations invalidate the related Query caches. Session data refreshes
on focus and every 30 seconds; a changed identity/role discards the previous role's
cached data. Nest reads the current database role for every authenticated request.
Users can encounter 403/404 after a concurrent permission change; the UI does not
silently keep displaying a successful response in place of that error.

Loading skeletons, empty states, field validation, mutation feedback and retry
controls cover data requests. The desktop sidebar becomes a keyboard-accessible
navigation sheet on smaller screens. Status and priority use text as well as color.

## Session and proxy security

The browser calls same-origin `/api/backend/...`. Next forwards only explicitly
allowed paths/methods to `${API_INTERNAL_URL}/api/...`, adding Nest's
`Authorization: Bearer <token>` header from the session cookie. Browser-supplied
Authorization headers and destinations are ignored. Backend tokens never appear
in login JSON, client bundles or localStorage.

- Set `APP_ORIGIN` to the exact browser origin, without a trailing slash. Compose
  derives it from `FRONTEND_URL`, which must also match backend CORS configuration.
- On local HTTP, `deskflow_session` is HttpOnly, SameSite=Strict and Path=/.
  On HTTPS, `__Host-deskflow_session` additionally uses Secure. Deploy behind HTTPS
  and configure the public HTTPS origin; cookie security is not inferred from
  untrusted forwarded headers. These cookies last only as long as the JWT.
- Every mutation, including login/registration/logout, requires an exact Origin,
  `X-DeskFlow-Request: 1`, and no cross-site Fetch Metadata. This prevents a foreign
  site from using the automatically attached cookie for mutations. The BFF does
  not enable cross-origin credential sharing.
- The ticket detail page lists screenshots, newest first. Its upload form sends
  one multipart `file` to `/api/backend/tickets/{id}/attachments`. Downloads pass
  through the same session and ownership checks. The browser never contacts MinIO.
- JSON request bodies are limited to 128 KiB. Only the screenshot route accepts
  multipart data, up to 5 MiB plus 16 KiB for framing. Nest verifies the file
  itself. Upstream requests time out after 10 seconds (30 for uploads),
  cannot follow redirects and disable caching. Authentication responses
  are not cached. Connection errors expose no internal connection details.
- Logout calls the existing Redis-backed Nest revocation endpoint before deleting
  the cookie. A failed revocation keeps the cookie and shows an error for retry.
  A 401 clears the cookie/cache and redirects to sign-in. There are no refresh
  tokens or claims that closing a browser revokes a JWT.
- Protected layouts check cookie presence; client session loading validates it
  against Nest before displaying business pages. Presence alone grants no API
  access. Role-based navigation is a convenience, not an authorization boundary.

Only `API_INTERNAL_URL` and `APP_ORIGIN` are needed by the frontend server. Never
prefix secrets with `NEXT_PUBLIC_`. In Compose, the destination is
`http://backend:4000`; a browser never needs to resolve Docker service names.
The Next server does not need the JWT signing secret or seed credentials.

Existing login/registration rate limits still apply. Requests through the BFF
share the Next server's IP at Nest, so limits are shared across browser users.
This is a documented development-scale limitation. Do not trust arbitrary browser
`X-Forwarded-For` headers to bypass it; a production trusted-proxy policy needs
explicit deployment configuration.

## Development and checks

Start the Compose stack with the ignored root `.env` as described
in the root README. To update only this stage's frontend:

```sh
docker compose build frontend
docker compose up --detach --no-build --no-deps --wait frontend
npm run test:frontend
npm run test:ui
```

For host development, stop the frontend container to free port 3000, then set
`APP_ORIGIN=http://localhost:3000` and `API_INTERNAL_URL=http://localhost:4000` in
the current shell and run `npm run dev --workspace @deskflow/frontend`. Keep
backend/worker/data services running. Restart the frontend container afterward.
Next does not automatically load the repository-root `.env` into a workspace dev
process; shell variables make this explicit.

`test:frontend` runs Vitest component and BFF integration tests. `test:ui` runs
Playwright against the real Docker stack using installed Microsoft Edge, seeded
accounts and Mailpit. When the template has blank credentials, the test runner
reads the generated values through the local Docker CLI. The browser runner is on the
host; backend API/database tests run separately inside Docker. The UI test creates
real demo tickets/comments and a random Employee account and intentionally leaves
them for inspection. Repeated runs therefore add data. It does not reset volumes,
change seed roles, or record passwords/tokens in evidence. Traces/video are disabled;
screenshots are captured only on authenticated business pages.

Install Edge before running the configured browser suite, or explicitly choose
another installed Playwright-supported channel in `playwright.config.ts`. Browser
tests expect the local ports and safe demonstration environment. The test runner
also reads the signing secret in Node to construct an expired test JWT; it is never
passed to browser code or saved in evidence. The component
tests substitute API responses only for deterministic loading/error cases; the
final browser demonstration uses real services.

## Existing API limits

- The dashboard API has an unassigned count but no assignee filter. Its review
  link opens all tickets; status cards open correctly filtered lists.
- The existing Agent lookup returns up to 100 eligible accounts. Search beyond
  that cap would require a later backend contract change.
- History includes assignee IDs, not historical names. The current assignee name
  is shown when available; earlier assignments retain the recorded ID.
- OPEN → IN_PROGRESS → RESOLVED → CLOSED is the existing transition sequence.
  Closed tickets cannot be reopened through this UI.
- Assignment delivery retains Step 4's documented post-commit enqueue window and
  SMTP retry/duplicate-delivery limitations; frontend success means the ticket
  update committed, not that an email has already arrived.

See [Step 5 verification](../STEP5_VERIFICATION.md) for executed checks and evidence.

## Final audit browser configuration

The runner supports `UI_BASE_URL`, `UI_API_URL`, `UI_MAILPIT_URL`, `UI_ENV_FILE` and
`UI_EVIDENCE_DIR`. These are test-runner settings, not public application variables.
They let the same real workflow exercise an isolated clone without changing the
application. The defaults still use the original local ports/root `.env` and
`docs/step5`. Set `UI_EVIDENCE_DIR=../../docs/evidence/final/browser` when running a
new final audit so prior stage evidence is preserved. Paths resolve from
`apps/frontend`, the npm workspace test working directory.
