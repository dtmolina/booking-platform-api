# Database

PostgreSQL 18, managed with Prisma 7 migrations (`prisma/migrations`). The schema is in `prisma/schema.prisma`; rules Prisma cannot express are raw SQL at the end of the migration that introduces them.

## Entity relationships

```mermaid
erDiagram
  space ||--o{ space_rate : "priced by (9 per space)"
  space ||--o{ booking : "booked as"
  booking ||--o{ booking_event : "history"
  staff_user ||--o{ booking_event : "acted (optional)"
  staff_user ||--o{ refresh_token : "sessions"
  staff_user ||--o{ password_token : "set and reset links"
  refresh_token |o--o| refresh_token : "replaced by"

  space {
    uuid id PK
    varchar slug UK
    varchar name
    SpaceKind kind
    int max_capacity
    jsonb layouts
    text[] inclusions
    smallint season_start_month
    smallint season_end_month
    bool active
  }
  space_rate {
    uuid id PK
    uuid space_id FK
    Session session
    DayBand day_band
    int price_cents
  }
  booking {
    uuid id PK
    varchar reference UK
    uuid space_id FK
    date event_date
    Session session
    timestamptz starts_at
    timestamptz ends_at
    BookingStatus status
    varchar email
    int space_hire_cents
    int tax_cents
    int total_cents
    int deposit_cents
    char currency
  }
  booking_event {
    uuid id PK
    uuid booking_id FK
    BookingEventType type
    ActorType actor_type
    uuid actor_staff_id FK
  }
  staff_user {
    uuid id PK
    varchar email UK
    StaffRole role
    text password_hash
    bool active
  }
  refresh_token {
    uuid id PK
    uuid staff_user_id FK
    uuid family_id
    char token_hash UK
  }
  password_token {
    uuid id PK
    uuid staff_user_id FK
    PasswordTokenPurpose purpose
    char token_hash UK
  }
```

## Rules enforced by the database

| Constraint                      | Rule                                                                                                                                                                         |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `booking_no_overlap`            | Exclusion: one pending or confirmed booking per space per overlapping `[starts_at, ends_at)`. Full day overlaps Daytime and Evening.                                         |
| `booking_exclusive_use`         | Exclusion: all confirmed bookings on one `event_date` must be in the same space.                                                                                             |
| `booking_*` checks              | Guests above 0; end after start; amounts non-negative; total = hire + tax; deposit within total; email lower-case; reference `EV-` + 6 unambiguous characters; ISO currency. |
| `space_*` checks                | Capacity and area positive; season months both null or both 1 to 12; slug is lower-case kebab.                                                                               |
| `space_rate_price_non_negative` | Rates are never negative; one rate per space, session and day band (unique).                                                                                                 |
| `staff_user_*` checks           | Email lower-case; failed login count non-negative.                                                                                                                           |
| Foreign keys                    | A space with bookings cannot be deleted (deactivate it); rates, events and tokens go with their parent; staff removal keeps booking history (actor set null).                |

`test/constraints.e2e-spec.ts` proves each rule against a real database, including five concurrent requests for one slot where exactly one succeeds.

## Indexes

| Index                                                  | Serves                                                    |
| ------------------------------------------------------ | --------------------------------------------------------- |
| `booking (status, event_date)`                         | Availability, admin lists filtered by status, nightly job |
| `booking (event_date)`                                 | Calendar ranges, exclusive-use checks                     |
| `booking (email)`, `booking (lower(reference), email)` | Guest lookup by reference and email                       |
| GiST indexes behind both exclusion constraints         | Overlap checks                                            |
| `booking_event (booking_id, created_at)`               | Timelines                                                 |
| Unique token hashes, `refresh_token (family_id)`       | Token lookup and family revocation                        |

## Roles

| Role            | Rights                                           | Used by                                                         |
| --------------- | ------------------------------------------------ | --------------------------------------------------------------- |
| `booking_owner` | Owns the schema                                  | `prisma migrate deploy` and the seed (`MIGRATION_DATABASE_URL`) |
| `booking_app`   | SELECT, INSERT, UPDATE, DELETE on tables; no DDL | The running API (`DATABASE_URL`)                                |

Locally `docker/postgres/init.sql` creates `booking_app` and grants it default privileges on everything `booking_owner` creates.

## Workflow

```bash
npm run db:migrate          # create and apply a migration in development
npm run db:deploy           # apply pending migrations (CI, staging, production)
npm run db:seed             # idempotent sample spaces and rates
```

Migrations are forward-only. A mistake is fixed with a new migration, never by editing an applied one. Backup and restore are documented with the deployment work.
