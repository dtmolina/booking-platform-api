-- CreateEnum
CREATE TYPE "SpaceKind" AS ENUM ('INDOOR', 'OUTDOOR');

-- CreateEnum
CREATE TYPE "Session" AS ENUM ('DAYTIME', 'EVENING', 'FULL_DAY');

-- CreateEnum
CREATE TYPE "DayBand" AS ENUM ('MON_THU', 'FRI_SUN', 'SATURDAY');

-- CreateEnum
CREATE TYPE "BookingStatus" AS ENUM ('PENDING', 'CONFIRMED', 'DECLINED', 'CANCELLED', 'COMPLETED');

-- CreateEnum
CREATE TYPE "Occasion" AS ENUM ('WEDDING', 'CORPORATE', 'CELEBRATION', 'OTHER');

-- CreateEnum
CREATE TYPE "ActorType" AS ENUM ('GUEST', 'STAFF', 'SYSTEM');

-- CreateEnum
CREATE TYPE "BookingEventType" AS ENUM ('CREATED', 'CONFIRMED', 'DECLINED', 'CANCELLED', 'COMPLETED', 'DEPOSIT_RECEIVED', 'NOTE');

-- CreateEnum
CREATE TYPE "StaffRole" AS ENUM ('ADMIN', 'STAFF');

-- CreateEnum
CREATE TYPE "PasswordTokenPurpose" AS ENUM ('SET', 'RESET');

-- CreateTable
CREATE TABLE "space" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "slug" VARCHAR(80) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "kind" "SpaceKind" NOT NULL,
    "summary" VARCHAR(200) NOT NULL,
    "description" TEXT NOT NULL,
    "max_capacity" INTEGER NOT NULL,
    "area_sqm" INTEGER,
    "layouts" JSONB NOT NULL DEFAULT '[]',
    "inclusions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "season_start_month" SMALLINT,
    "season_end_month" SMALLINT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "space_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "space_rate" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "space_id" UUID NOT NULL,
    "session" "Session" NOT NULL,
    "day_band" "DayBand" NOT NULL,
    "price_cents" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "space_rate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "booking" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "reference" VARCHAR(9) NOT NULL,
    "space_id" UUID NOT NULL,
    "event_date" DATE NOT NULL,
    "session" "Session" NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "status" "BookingStatus" NOT NULL DEFAULT 'PENDING',
    "occasion" "Occasion" NOT NULL,
    "guests" INTEGER NOT NULL,
    "event_name" VARCHAR(120),
    "notes" VARCHAR(2000),
    "first_name" VARCHAR(80) NOT NULL,
    "last_name" VARCHAR(80) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "phone" VARCHAR(25) NOT NULL,
    "company" VARCHAR(120),
    "space_hire_cents" INTEGER NOT NULL,
    "tax_cents" INTEGER NOT NULL,
    "total_cents" INTEGER NOT NULL,
    "deposit_cents" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "deposit_received_at" TIMESTAMPTZ(3),
    "status_reason" VARCHAR(500),
    "cancelled_by" "ActorType",
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "booking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "booking_event" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "booking_id" UUID NOT NULL,
    "type" "BookingEventType" NOT NULL,
    "from_status" "BookingStatus",
    "to_status" "BookingStatus",
    "actor_type" "ActorType" NOT NULL,
    "actor_staff_id" UUID,
    "note" VARCHAR(2000),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "booking_event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff_user" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "email" VARCHAR(254) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "role" "StaffRole" NOT NULL DEFAULT 'STAFF',
    "password_hash" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "failed_login_count" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(3),
    "last_login_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "staff_user_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refresh_token" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "staff_user_id" UUID NOT NULL,
    "family_id" UUID NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "replaced_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_token_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "password_token" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "staff_user_id" UUID NOT NULL,
    "purpose" "PasswordTokenPurpose" NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "used_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "password_token_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "space_slug_key" ON "space"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "space_rate_space_id_session_day_band_key" ON "space_rate"("space_id", "session", "day_band");

-- CreateIndex
CREATE UNIQUE INDEX "booking_reference_key" ON "booking"("reference");

-- CreateIndex
CREATE INDEX "booking_status_event_date_idx" ON "booking"("status", "event_date");

-- CreateIndex
CREATE INDEX "booking_event_date_idx" ON "booking"("event_date");

-- CreateIndex
CREATE INDEX "booking_email_idx" ON "booking"("email");

-- CreateIndex
CREATE INDEX "booking_event_booking_id_created_at_idx" ON "booking_event"("booking_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "staff_user_email_key" ON "staff_user"("email");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_token_token_hash_key" ON "refresh_token"("token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_token_replaced_by_id_key" ON "refresh_token"("replaced_by_id");

-- CreateIndex
CREATE INDEX "refresh_token_family_id_idx" ON "refresh_token"("family_id");

-- CreateIndex
CREATE INDEX "refresh_token_staff_user_id_idx" ON "refresh_token"("staff_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "password_token_token_hash_key" ON "password_token"("token_hash");

-- CreateIndex
CREATE INDEX "password_token_staff_user_id_idx" ON "password_token"("staff_user_id");

-- AddForeignKey
ALTER TABLE "space_rate" ADD CONSTRAINT "space_rate_space_id_fkey" FOREIGN KEY ("space_id") REFERENCES "space"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking" ADD CONSTRAINT "booking_space_id_fkey" FOREIGN KEY ("space_id") REFERENCES "space"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_event" ADD CONSTRAINT "booking_event_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_event" ADD CONSTRAINT "booking_event_actor_staff_id_fkey" FOREIGN KEY ("actor_staff_id") REFERENCES "staff_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_token" ADD CONSTRAINT "refresh_token_staff_user_id_fkey" FOREIGN KEY ("staff_user_id") REFERENCES "staff_user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_token" ADD CONSTRAINT "refresh_token_replaced_by_id_fkey" FOREIGN KEY ("replaced_by_id") REFERENCES "refresh_token"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "password_token" ADD CONSTRAINT "password_token_staff_user_id_fkey" FOREIGN KEY ("staff_user_id") REFERENCES "staff_user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Integrity rules Prisma cannot express. These are the last line of defence
-- for booking rules that two concurrent requests could otherwise break.
-- ---------------------------------------------------------------------------

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- One active (pending or confirmed) booking per space per overlapping time.
-- Full day overlaps Daytime and Evening, so it conflicts with both.
ALTER TABLE "booking" ADD CONSTRAINT "booking_no_overlap"
  EXCLUDE USING gist ("space_id" WITH =, tstzrange("starts_at", "ends_at", '[)') WITH &&)
  WHERE ("status" IN ('PENDING', 'CONFIRMED'));

-- Exclusive use: all confirmed bookings on one date must be in the same space.
ALTER TABLE "booking" ADD CONSTRAINT "booking_exclusive_use"
  EXCLUDE USING gist ("event_date" WITH =, "space_id" WITH <>)
  WHERE ("status" = 'CONFIRMED');

ALTER TABLE "booking"
  ADD CONSTRAINT "booking_guests_positive" CHECK ("guests" > 0),
  ADD CONSTRAINT "booking_time_order" CHECK ("ends_at" > "starts_at"),
  ADD CONSTRAINT "booking_amounts_non_negative" CHECK (
    "space_hire_cents" >= 0 AND "tax_cents" >= 0 AND "total_cents" >= 0 AND "deposit_cents" >= 0
  ),
  ADD CONSTRAINT "booking_total_matches" CHECK ("total_cents" = "space_hire_cents" + "tax_cents"),
  ADD CONSTRAINT "booking_deposit_within_total" CHECK ("deposit_cents" <= "total_cents"),
  ADD CONSTRAINT "booking_email_lower" CHECK ("email" = lower("email")),
  ADD CONSTRAINT "booking_reference_format" CHECK ("reference" ~ '^EV-[A-HJ-NP-Z2-9]{6}$'),
  ADD CONSTRAINT "booking_currency_format" CHECK ("currency" ~ '^[A-Z]{3}$');

-- Guest lookup matches reference and email case-insensitively.
CREATE INDEX "booking_lookup_idx" ON "booking" (lower("reference"), "email");

ALTER TABLE "space"
  ADD CONSTRAINT "space_capacity_positive" CHECK ("max_capacity" > 0),
  ADD CONSTRAINT "space_area_positive" CHECK ("area_sqm" IS NULL OR "area_sqm" > 0),
  ADD CONSTRAINT "space_season_valid" CHECK (
    ("season_start_month" IS NULL AND "season_end_month" IS NULL)
    OR ("season_start_month" BETWEEN 1 AND 12 AND "season_end_month" BETWEEN 1 AND 12)
  ),
  ADD CONSTRAINT "space_slug_format" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$');

ALTER TABLE "space_rate"
  ADD CONSTRAINT "space_rate_price_non_negative" CHECK ("price_cents" >= 0);

ALTER TABLE "staff_user"
  ADD CONSTRAINT "staff_user_email_lower" CHECK ("email" = lower("email")),
  ADD CONSTRAINT "staff_user_failed_logins_non_negative" CHECK ("failed_login_count" >= 0);
