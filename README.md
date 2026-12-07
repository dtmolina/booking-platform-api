# Venue booking API

REST API for the venue booking demo: a NestJS application that owns the booking rules, PostgreSQL access through Prisma, staff authentication and transactional email. The web app lives in [booking-platform-web](https://github.com/dtmolina/booking-platform-web).

## Requirements

- Node.js 26 (see `.nvmrc`)
- Docker, for PostgreSQL 18 and Mailpit

## Local setup

```bash
cp .env.example .env
docker compose up -d        # PostgreSQL on 5432, Mailpit on 1025 (inbox at http://localhost:8025)
npm install                 # also generates the Prisma client
npm run db:deploy           # apply migrations as the schema owner
npm run db:seed             # sample spaces and rates
npm run start:dev           # http://localhost:4000/api/v1/health
```

OpenAPI documentation is served at http://localhost:4000/api/docs outside production.

## Scripts

| Script                        | Purpose                                                  |
| ----------------------------- | -------------------------------------------------------- |
| `npm run start:dev`           | Run with reload                                          |
| `npm run build` / `npm start` | Production build and run                                 |
| `npm run lint`                | ESLint with type-aware rules                             |
| `npm run typecheck`           | TypeScript, no emit                                      |
| `npm test`                    | Unit tests (`src/**/*.spec.ts`)                          |
| `npm run test:e2e`            | API tests against the full app (`test/**/*.e2e-spec.ts`) |

## Conventions

- All routes are under `/api/v1`.
- Success: `{ "data": ..., "meta": { ... } }`. Errors: `{ "error": { "code", "message", "details", "requestId" } }`.
- Every response carries an `X-Request-Id` header, also logged with each request.
- Configuration is validated at startup (`src/config/env.ts`); the API will not start with a missing or malformed variable.

## Guest bookings

- `POST /api/v1/public/bookings` creates a PENDING request. Send an `Idempotency-Key` header (8 to 64 chars, `[A-Za-z0-9_-]`) so a retried submit cannot create a second booking.
- `POST /api/v1/public/bookings/lookup` and `POST /api/v1/public/bookings/{reference}/cancel` need the reference **and** the booking email. Failures return a generic `BOOKING_NOT_FOUND`; 5 failures from one IP in 15 minutes return `LOOKUP_COOLDOWN`.
- Status changes follow a fixed table (`src/modules/bookings/booking-transitions.ts`). Confirming a booking auto-declines other pending requests on that date.
- Emails go out after the database commit. In local dev, open mailpit at http://localhost:8025.

Design documents: [requirements](https://claude.ai/artifact/7QZskpQT9K9aBg1Bq9kmYB) and [architecture](https://claude.ai/artifact/73hCdLS1tnbPDQYT2Qkr2a).
