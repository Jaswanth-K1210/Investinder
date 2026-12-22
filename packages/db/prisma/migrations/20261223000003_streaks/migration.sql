-- CreateEnum
CREATE TYPE "StreakWindowStatus" AS ENUM ('open', 'kept', 'at_risk', 'shielded', 'missed');

-- CreateEnum
CREATE TYPE "BadgeKind" AS ENUM ('ironclad', 'founding_startup');

-- CreateTable
CREATE TABLE "cadence_changes" (
    "id" UUID NOT NULL,
    "startup_id" UUID NOT NULL,
    "cadence_days" INTEGER NOT NULL,
    "time_zone" TEXT NOT NULL,
    "requested_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "cadence_changes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shield_uses" (
    "startup_id" UUID NOT NULL,
    "window_closed_at" TIMESTAMPTZ(3) NOT NULL,
    "used_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "shield_uses_pkey" PRIMARY KEY ("startup_id","window_closed_at")
);

-- CreateTable
CREATE TABLE "streaks" (
    "startup_id" UUID NOT NULL,
    "current" INTEGER NOT NULL DEFAULT 0,
    "longest" INTEGER NOT NULL DEFAULT 0,
    "cadence_days" INTEGER NOT NULL,
    "at_risk" BOOLEAN NOT NULL DEFAULT false,
    "shields_used" INTEGER NOT NULL DEFAULT 0,
    "first_day" VARCHAR(10),
    "last_day" VARCHAR(10),
    "stale_at" TIMESTAMPTZ(3),

    CONSTRAINT "streaks_pkey" PRIMARY KEY ("startup_id")
);

-- CreateTable
CREATE TABLE "streak_windows" (
    "startup_id" UUID NOT NULL,
    "index" INTEGER NOT NULL,
    "first_day" VARCHAR(10) NOT NULL,
    "last_day" VARCHAR(10) NOT NULL,
    "opens_at" TIMESTAMPTZ(3) NOT NULL,
    "closes_at" TIMESTAMPTZ(3) NOT NULL,
    "cadence_days" INTEGER NOT NULL,
    "time_zone" TEXT NOT NULL,
    "status" "StreakWindowStatus" NOT NULL,
    "points" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "streak_windows_pkey" PRIMARY KEY ("startup_id","index")
);

-- CreateTable
CREATE TABLE "badges" (
    "startup_id" UUID NOT NULL,
    "kind" "BadgeKind" NOT NULL,
    "earned_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "badges_pkey" PRIMARY KEY ("startup_id","kind")
);

-- CreateTable
CREATE TABLE "streak_reminders" (
    "startup_id" UUID NOT NULL,
    "closes_at" TIMESTAMPTZ(3) NOT NULL,
    "hours_before" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "streak_reminders_pkey" PRIMARY KEY ("startup_id","closes_at","hours_before")
);

-- CreateIndex
CREATE INDEX "cadence_changes_startup_id_requested_at_idx" ON "cadence_changes"("startup_id", "requested_at");

-- CreateIndex
CREATE INDEX "streaks_stale_at_idx" ON "streaks"("stale_at");

-- CreateIndex
CREATE INDEX "streak_windows_status_closes_at_idx" ON "streak_windows"("status", "closes_at");

-- AddForeignKey
ALTER TABLE "cadence_changes" ADD CONSTRAINT "cadence_changes_startup_id_fkey" FOREIGN KEY ("startup_id") REFERENCES "startups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shield_uses" ADD CONSTRAINT "shield_uses_startup_id_fkey" FOREIGN KEY ("startup_id") REFERENCES "startups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "streaks" ADD CONSTRAINT "streaks_startup_id_fkey" FOREIGN KEY ("startup_id") REFERENCES "startups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "streak_windows" ADD CONSTRAINT "streak_windows_startup_id_fkey" FOREIGN KEY ("startup_id") REFERENCES "startups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "badges" ADD CONSTRAINT "badges_startup_id_fkey" FOREIGN KEY ("startup_id") REFERENCES "startups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "streak_reminders" ADD CONSTRAINT "streak_reminders_startup_id_fkey" FOREIGN KEY ("startup_id") REFERENCES "startups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Every startup has one row here. New ones get it when they are created.
INSERT INTO "streaks" ("startup_id", "cadence_days", "stale_at")
SELECT "id", "cadence_days", 'epoch' FROM "startups";
