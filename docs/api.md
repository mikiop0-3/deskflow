# API usage and security

Swagger UI: <http://localhost:4000/api/docs>. OpenAPI JSON: `/api/docs-json`.
All API paths below start with `/api`. Health stays at `/health` for Docker.
Use the Swagger Authorize button with the access token; it adds the Bearer header.
Passwords, hashes and tokens must not be pasted into logs, commits or screenshots.

| Method/path | Permission | Behavior |
| --- | --- | --- |
| POST /auth/register | Public | Name, email, password; always EMPLOYEE; unknown fields including role rejected |
| POST /auth/login | Public | Email/password → accessToken, tokenType, expiresIn |
| POST /auth/logout | Authenticated | 204 after this token's jti is revoked |
| GET /auth/me, GET /users/me | Authenticated | Own profile, no password hash |
| GET /users | ADMIN | Paginated user profiles |
| PATCH /users/:id/role | ADMIN | `{ "role": "EMPLOYEE\|AGENT\|ADMIN" }` (one enum value) |
| GET /categories | Authenticated | Four fixed categories |
| POST /tickets | Authenticated | Title, description, categoryId, optional priority; OPEN status |
| GET /tickets | Authenticated | Employee's own tickets; Agent/Admin see all |
| GET /tickets/agents | AGENT/ADMIN | Up to 100 eligible Agent IDs/names, sorted by name |
| GET /tickets/:id | Ticket access | Detail, category, creator and assignee summaries |
| PATCH /tickets/:id | AGENT/ADMIN | Status, priority and/or assigneeId; null assignee unassigns |
| GET /tickets/:id/history | Ticket access | Paginated chronological audit entries and actors |
| POST /tickets/:id/comments | Ticket access | Body; author comes from identity |
| GET /tickets/:id/comments | Ticket access | Paginated chronological comments and authors |
| POST /tickets/:id/attachments | Ticket access | Single multipart `file` upload, returns metadata and uploader |
| GET /tickets/:id/attachments | Ticket access | Paginated screenshots, newest first |
| GET /tickets/:id/attachments/:attachmentId | Ticket access | Authenticated binary download |
| GET /dashboard | AGENT/ADMIN | `byStatus` counts (including zeros) and `unassigned` count |

Ticket access means EMPLOYEE owns the ticket, or the caller is AGENT/ADMIN.
Inaccessible tickets return 404 for detail, comments, history and screenshots. Employees cannot
edit ticket support fields even on their own tickets. There is no general user
update, ticket delete or client-supplied identity endpoint.

Lists accept `page` (default 1, maximum 100000) and `pageSize` (default 20, max 100).
Ticket lists additionally accept `status`, `priority`, `sort=asc|desc` (created date,
default desc). UUID breaks timestamp ties. Responses contain `items`, `total`,
`page`, `pageSize`, `totalPages`. Comments/history sort oldest first. List rows and
counts use the same repeatable-read database snapshot.

Status flow is OPEN → IN_PROGRESS → RESOLVED → CLOSED. Skipping, reversing or
reopening returns 409. Repeating the current status/assignee succeeds without a
duplicate history entry. Priority changes are allowed in every status. Comments
on closed tickets are allowed; the assignment does not prohibit them.

## Screenshots

In Swagger, authorize, open `POST /api/tickets/{id}/attachments`, supply the
ticket UUID and select one file. A successful request returns 201 and an ID.
Use that ID and the same ticket ID on the download route. No public link is issued.

The API checks the extension, declared MIME type, file signature and decoded
image. It accepts PNG and JPEG files up to 5 MiB and 24 megapixels. Missing,
empty or corrupt images return 400, oversized files 413 and type mismatches 415.
The API generates the object ID and derives the uploader from the session.
The private bucket is created on the first upload. Compose uses a pinned
[Chainguard MinIO image](https://images.chainguard.dev/directory/image/minio/overview)
on the internal network. The local backend and test
containers read a dedicated storage credential from a read-only volume. This
credential controls the local MinIO instance. Use a scoped account and encrypted
transport if deploying beyond the private development network.

Storage errors return 503. If the database insert fails, the API attempts to
remove the object. A crash between writes or failed cleanup can leave an
orphan. MinIO and PostgreSQL do not share an atomic transaction.

## Dashboard cache

Authorization runs on every request, including cache hits. Only Agent and Admin
roles share these global counts. A miss reads all counts in one repeatable-read
transaction and caches them for 60 seconds. Ticket creation and PATCH invalidate
the key after commit. A generation counter prevents an earlier read from
repopulating the cache after invalidation. Comments and images do not edit the
ticket row or affect counts.

Cache read or write failures leave the database result available once the guard
has authenticated the caller. Authentication still fails closed during a Redis
outage. A crash after commit or a failed invalidation can leave counts stale
until expiry. The frontend's 30-second refetch interval is independent.

Ticket updates lock the row inside a Prisma transaction, validate the next state
and Agent assignee, update the ticket, and insert status/assignment history before
commit. An invalid change or failed history insert rolls everything back. Actor
IDs come from the authenticated request. Priority changes do not produce history
because the assignment requires status/assignment audit. An assignment email is queued after a successful commit when the assignee changes
to an Agent. See [notification delivery and recovery](notifications.md).

## Security contract

- bcrypt cost 12 with random salts. Registration requires at least 6 characters,
  including an uppercase letter, a digit and a symbol. Login accepts existing
  passwords without rechecking composition. Both enforce a 72 UTF-8 byte limit.
  Emails are trimmed/lowercased before lookup or registration.
  Duplicate registration returns generic 409; login uses the same generic 401 for
  unknown accounts and wrong passwords, with bcrypt work for both cases.
- JWT uses HS256 only, configured secret of at least 32 bytes, issuer `deskflow`,
  audience `deskflow-api`, UUID subject and jti, and expiry. Lifetime is 900 seconds
  by default (300–3600 allowed). Tokens contain no email, password or role.
- The authentication guard verifies claims, checks Redis revocation, then loads
  the account's current database role on every request. Role changes take effect
  on the next request using the same token. Already in-flight requests may finish
  under their authenticated role. Missing users are rejected.
- Logout stores `deskflow:auth:revoked:<jti>` with a TTL until token expiry; the
  guard rejects that token afterward. It revokes only that session, not all of a
  user's sessions. Redis failure yields 503 for protected access/logout/login
  rate limiting. The existing Redis AOF volume preserves revocations on normal
  restarts. Deleting Redis data can remove revocations; rotate the JWT secret to
  invalidate every token after such a loss. No refresh tokens are implemented.
- Redis atomically limits login to 10 attempts/IP/minute and registration to 5.
  Both successful and failed attempts count. A 429 includes `Retry-After: 60`.
  Express does not trust forwarded IP headers. If a reverse proxy is introduced,
  explicitly configure trusted proxies; shared NAT clients currently share limits.
- Strict DTO whitelist rejects unknown fields, including role/actorId/createdById.
  Helmet protects HTTP responses. CORS allows the configured frontend origin;
  CORS does not replace token/role/ownership checks. Local Compose uses HTTP on
  loopback; remote deployments must terminate TLS. Swagger's CSP omits insecure
  request upgrading to support this local HTTP setup.
- Errors contain statusCode, message and requestId. Unexpected failures are
  sanitized. Request logs contain a generated request ID, method, route template
  and status, never bodies, query strings, credentials or authorization headers.
  Health preserves the existing API/database readiness response.
- Admin can change any account role, including their own. There is no last-Admin
  recovery policy in this assignment. Changing an existing assignee's role does
  not rewrite historical assignments; future assignment changes validate AGENT.
  Seed reruns preserve accounts and intentionally fail on seed-role conflicts.

## Example requests

PowerShell from the project directory. Read the seed password privately; these
examples do not print credentials or the token. Replace the email if customized.

```powershell
$base = 'http://localhost:4000/api'
$credential = Get-Credential -UserName 'employee@example.test'
$session = Invoke-RestMethod -Method Post -Uri "$base/auth/login" -ContentType 'application/json' -Body (@{
  email = $credential.UserName
  password = $credential.GetNetworkCredential().Password
} | ConvertTo-Json)
$headers = @{ Authorization = 'Bearer ' + $session.accessToken }
Invoke-RestMethod "$base/users/me" -Headers $headers
$categories = Invoke-RestMethod "$base/categories" -Headers $headers
$ticket = Invoke-RestMethod -Method Post "$base/tickets" -Headers $headers -ContentType 'application/json' -Body (@{
  title = 'VPN connection fails'
  description = 'VPN disconnects immediately after connecting.'
  categoryId = $categories[0].id
  priority = 'HIGH'
} | ConvertTo-Json)
Invoke-RestMethod "$base/tickets?status=OPEN&priority=HIGH&sort=desc&page=1&pageSize=20" -Headers $headers
Invoke-RestMethod -Method Post "$base/tickets/$($ticket.id)/comments" -Headers $headers -ContentType 'application/json' -Body '{"body":"I can reproduce this today."}'
Invoke-RestMethod -Method Post "$base/auth/logout" -Headers $headers
Remove-Variable session, headers, credential
```

After logging in as the seeded Agent with the same login pattern, use:

```powershell
$agents = Invoke-RestMethod "$base/tickets/agents" -Headers $headers
Invoke-RestMethod -Method Patch "$base/tickets/$($ticket.id)" -Headers $headers -ContentType 'application/json' -Body (@{
  assigneeId = $agents[0].id
  status = 'IN_PROGRESS'
} | ConvertTo-Json)
Invoke-RestMethod "$base/tickets/$($ticket.id)/history" -Headers $headers
Invoke-RestMethod "$base/dashboard" -Headers $headers
```

Reference: [NestJS Helmet integration](https://docs.nestjs.com/security/helmet) and
[JWT verification options](https://github.com/auth0/node-jsonwebtoken#jwtverifytoken-secretorpublickey-options-callback).
