# DeskFlow database design — Step 2

Source: the nine-page DeskFlow Internship Project Assignment, backend requirements
on page 4 and Docker startup requirements on page 6. This stage adds persistence
only; no registration, ticket API, or frontend feature is implemented.

```mermaid
erDiagram
    User ||--o{ Ticket : "creates (createdById)"
    User |o--o{ Ticket : "is assigned (assigneeId, nullable)"
    Category ||--o{ Ticket : "classifies (categoryId)"
    Ticket ||--o{ Comment : "has (ticketId)"
    User ||--o{ Comment : "authors (authorId)"
    Ticket ||--o{ TicketHistory : "records (ticketId)"
    User ||--o{ TicketHistory : "acts (actorId)"

    User {
        uuid id PK "database-generated UUID"
        varchar120 name
        varchar254 email UK
        varchar255 passwordHash "bcrypt hash; never a plaintext password"
        Role role "EMPLOYEE by default"
        timestamptz createdAt "default now"
        timestamptz updatedAt "default now; Prisma updatedAt"
    }
    Category {
        uuid id PK
        varchar64 name UK "Hardware, Software, Network, Access seeded"
    }
    Ticket {
        uuid id PK
        varchar200 title
        text description
        TicketStatus status "OPEN by default"
        Priority priority "MEDIUM by default"
        uuid categoryId FK
        uuid createdById FK
        uuid assigneeId FK "nullable"
        timestamptz createdAt "default now"
        timestamptz updatedAt "default now; Prisma updatedAt"
    }
    Comment {
        uuid id PK
        uuid ticketId FK
        uuid authorId FK
        text body
        timestamptz createdAt "default now"
    }
    TicketHistory {
        uuid id PK
        uuid ticketId FK
        uuid actorId FK
        varchar64 field "e.g. status or assigneeId"
        text oldValue "nullable for unassigned/absent value"
        text newValue "nullable for unassigned/absent value"
        timestamptz createdAt "default now"
    }
```

Each ticket has exactly one creator and category, and zero or one assignee. Each
user/category can participate in zero or many tickets. Every comment and history
entry has exactly one ticket and one author/actor; a ticket can have zero or many
of either. Named Prisma relations disambiguate creator and assignee references to
the same User table.

| Enum | Database values |
| --- | --- |
| Role | EMPLOYEE, AGENT, ADMIN |
| Priority | LOW, MEDIUM, HIGH, URGENT |
| TicketStatus | OPEN, IN_PROGRESS, RESOLVED, CLOSED |

## Keys, actions and indexes

All IDs use PostgreSQL `uuid`, with the built-in `gen_random_uuid()` default, so
both SQL and Prisma inserts receive IDs. Timestamps use `timestamptz(3)`; `updatedAt`
is maintained by Prisma on updates, not by a database trigger for arbitrary SQL.
Emails and category names have database unique indexes. Email matching is ordinary
PostgreSQL case-sensitive matching; the seed normalizes emails to lowercase. Future
account creation must apply the same canonicalization before checking/inserting.

All **seven foreign keys** use `ON DELETE RESTRICT` and `ON UPDATE CASCADE`:

| Foreign key | Referenced key | Delete behavior |
| --- | --- | --- |
| Ticket.categoryId | Category.id | Cannot delete a category used by tickets |
| Ticket.createdById | User.id | Cannot delete a ticket creator while referenced |
| Ticket.assigneeId | User.id | Cannot delete an assigned user while referenced |
| Comment.ticketId | Ticket.id | Cannot delete a ticket with comments |
| Comment.authorId | User.id | Cannot delete a referenced comment author |
| TicketHistory.ticketId | Ticket.id | Cannot delete a ticket with history |
| TicketHistory.actorId | User.id | Cannot delete a referenced history actor |

This preserves authorship and audit references. Deleting tickets/users is not an
application feature in this stage. IDs should be treated as immutable; cascade on
ID update only prevents dangling references if an administrative correction occurs.

Indexes cover Ticket `status`, `priority`, `assigneeId`, `createdAt`, `categoryId`,
and `(createdById, createdAt)` for future employee lists. Comment and TicketHistory
each index `(ticketId, createdAt)` for chronological detail views and their
`authorId`/`actorId` foreign key for joins and referential checks. Primary and unique
keys have their own PostgreSQL indexes.

## Authorization boundary for the next stage

The User role defaults to **EMPLOYEE** in both Prisma and the SQL migration.
**Future public registration must not accept a privileged role from its request.**
Its DTO must omit `role`, reject unexpected fields, and the service must explicitly
create an EMPLOYEE. Only an authenticated, authorized admin operation may change
roles. A database default alone does not authorize or sanitize a request.

Assignee foreign keys guarantee that the user exists; a foreign key to User cannot
filter by role. The future assignment service must validate that the assignee is an
agent, and enforce the caller's Agent/Admin permissions. Employee ownership checks
and the permitted status transition sequence also belong to those later services.
No endpoint exists here that accepts user-supplied roles, assignments, or statuses.

## Seed behavior

The four category names are fixed. Three distinct environment-provided emails
identify the Admin, Agent, and Employee accounts. Passwords have no defaults; each
must be distinct, at least 16 characters, and no more than 72 UTF-8 bytes. This
explicitly avoids [bcrypt's input truncation limit](https://github.com/dcodeIO/bcrypt.js#security-considerations).
New account passwords use a random bcrypt salt and cost 12.

Seeding runs in one database transaction with an advisory lock so concurrent seed
runs cannot create duplicates. Existing categories/accounts keep their IDs. An
existing account with the expected role is left unchanged, including its password,
name, timestamps, and role. An email that already belongs to a different role
causes an error and rolls back all seed writes; startup never silently promotes it.
Changing environment passwords is **not** a password-reset mechanism. Changing
seed emails creates additional accounts, so keep them stable after initial setup.

## Migration workflow

The initial SQL was generated by Prisma `migrate diff --from-empty --to-schema
prisma/schema.prisma --script`, reviewed, and stored under
`apps/backend/prisma/migrations/20261207000000_initial_schema/migration.sql`.
The migration lock identifies PostgreSQL. Deployments use `prisma migrate deploy`,
which records the migration in `_prisma_migrations`; no `db push` or fake migration
baseline is used.

The non-root `migrate` Compose service uses the backend Dockerfile's dedicated
`db-tools` target, waits for PostgreSQL, deploys migrations, then explicitly seeds.
The API waits for `service_completed_successfully`; the frontend continues to wait
for API health. CLI, tests and seed tooling stay out of the API/worker runtime
image. Infrastructure images, named volumes and published ports stay unchanged.

Integration tests create a random `deskflow_verify_*` database on the existing
PostgreSQL server, deploy the committed migration twice, test seeding and relational
constraints, then drop only that temporary database in `finally`. The database
owner used for these development tests needs `CREATEDB`; that is already available
in the local Compose setup. No test drops or truncates the main DeskFlow database.
