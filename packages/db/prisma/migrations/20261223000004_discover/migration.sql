-- CreateEnum
CREATE TYPE "InterestStatus" AS ENUM ('pending', 'accepted', 'declined', 'withdrawn', 'expired');

-- CreateEnum
CREATE TYPE "ViewSource" AS ENUM ('discover', 'following', 'profile');

-- AlterTable
ALTER TABLE "posts" ADD COLUMN     "completions" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "views" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "follows" (
    "user_id" UUID NOT NULL,
    "startup_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "follows_pkey" PRIMARY KEY ("user_id","startup_id")
);

-- CreateTable
CREATE TABLE "passes" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "startup_id" UUID NOT NULL,
    "count" INTEGER NOT NULL,
    "passed_at" TIMESTAMPTZ(3) NOT NULL,
    "hidden_until" TIMESTAMPTZ(3) NOT NULL,
    "streak_then" INTEGER NOT NULL,
    "cleared_at" TIMESTAMPTZ(3),

    CONSTRAINT "passes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "interests" (
    "id" UUID NOT NULL,
    "investor_id" UUID NOT NULL,
    "startup_id" UUID NOT NULL,
    "post_id" UUID NOT NULL,
    "status" "InterestStatus" NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "responded_at" TIMESTAMPTZ(3),

    CONSTRAINT "interests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "matches" (
    "id" UUID NOT NULL,
    "interest_id" UUID NOT NULL,
    "investor_id" UUID NOT NULL,
    "startup_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "closed_at" TIMESTAMPTZ(3),

    CONSTRAINT "matches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "view_events" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "startup_id" UUID NOT NULL,
    "post_id" UUID,
    "source" "ViewSource" NOT NULL,
    "watched_ms" INTEGER NOT NULL,
    "completed" BOOLEAN NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "view_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seen_posts" (
    "user_id" UUID NOT NULL,
    "post_id" UUID NOT NULL,
    "completed" BOOLEAN NOT NULL,
    "seen_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "seen_posts_pkey" PRIMARY KEY ("user_id","post_id")
);

-- CreateTable
CREATE TABLE "feed_sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "post_ids" UUID[],
    "startup_ids" UUID[],
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "feed_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "follows_startup_id_created_at_idx" ON "follows"("startup_id", "created_at");

-- CreateIndex
CREATE INDEX "passes_user_id_startup_id_passed_at_idx" ON "passes"("user_id", "startup_id", "passed_at");

-- CreateIndex
CREATE INDEX "passes_startup_id_passed_at_idx" ON "passes"("startup_id", "passed_at");

-- CreateIndex
CREATE INDEX "interests_investor_id_startup_id_created_at_idx" ON "interests"("investor_id", "startup_id", "created_at");

-- CreateIndex
CREATE INDEX "interests_startup_id_created_at_idx" ON "interests"("startup_id", "created_at");

-- CreateIndex
CREATE INDEX "interests_status_created_at_idx" ON "interests"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "matches_interest_id_key" ON "matches"("interest_id");

-- CreateIndex
CREATE INDEX "matches_investor_id_created_at_idx" ON "matches"("investor_id", "created_at");

-- CreateIndex
CREATE INDEX "matches_startup_id_created_at_idx" ON "matches"("startup_id", "created_at");

-- CreateIndex
CREATE INDEX "view_events_startup_id_created_at_idx" ON "view_events"("startup_id", "created_at");

-- CreateIndex
CREATE INDEX "view_events_created_at_idx" ON "view_events"("created_at");

-- CreateIndex
CREATE INDEX "seen_posts_post_id_idx" ON "seen_posts"("post_id");

-- CreateIndex
CREATE INDEX "feed_sessions_created_at_idx" ON "feed_sessions"("created_at");

-- CreateIndex
CREATE INDEX "feed_sessions_user_id_idx" ON "feed_sessions"("user_id");

-- AddForeignKey
ALTER TABLE "follows" ADD CONSTRAINT "follows_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "follows" ADD CONSTRAINT "follows_startup_id_fkey" FOREIGN KEY ("startup_id") REFERENCES "startups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "passes" ADD CONSTRAINT "passes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "passes" ADD CONSTRAINT "passes_startup_id_fkey" FOREIGN KEY ("startup_id") REFERENCES "startups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interests" ADD CONSTRAINT "interests_investor_id_fkey" FOREIGN KEY ("investor_id") REFERENCES "investor_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interests" ADD CONSTRAINT "interests_startup_id_fkey" FOREIGN KEY ("startup_id") REFERENCES "startups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_interest_id_fkey" FOREIGN KEY ("interest_id") REFERENCES "interests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_investor_id_fkey" FOREIGN KEY ("investor_id") REFERENCES "investor_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_startup_id_fkey" FOREIGN KEY ("startup_id") REFERENCES "startups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "view_events" ADD CONSTRAINT "view_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "view_events" ADD CONSTRAINT "view_events_startup_id_fkey" FOREIGN KEY ("startup_id") REFERENCES "startups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seen_posts" ADD CONSTRAINT "seen_posts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seen_posts" ADD CONSTRAINT "seen_posts_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "feed_sessions" ADD CONSTRAINT "feed_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- One pending interest for each investor and startup, even when two requests arrive together.
CREATE UNIQUE INDEX "interests_one_pending" ON "interests"("investor_id", "startup_id") WHERE "status" = 'pending';
-- One open match for each investor and startup.
CREATE UNIQUE INDEX "matches_one_open" ON "matches"("investor_id", "startup_id") WHERE "closed_at" IS NULL;
-- The feed reads the newest live posts of every startup.
CREATE INDEX "posts_live_by_startup" ON "posts"("startup_id", "published_at" DESC, "id" DESC) WHERE "status" = 'published';
