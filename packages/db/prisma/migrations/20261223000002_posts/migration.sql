-- CreateEnum
CREATE TYPE "PostFormat" AS ENUM ('video', 'screen_recording', 'metrics_card', 'text_photo');

-- CreateEnum
CREATE TYPE "PostStatus" AS ENUM ('draft', 'uploading', 'processing', 'published', 'failed', 'removed');

-- CreateEnum
CREATE TYPE "AssetStatus" AS ENUM ('waiting', 'transcoding', 'ready');

-- CreateTable
CREATE TABLE "posts" (
    "id" UUID NOT NULL,
    "startup_id" UUID NOT NULL,
    "client_key" UUID NOT NULL,
    "format" "PostFormat" NOT NULL,
    "caption" TEXT NOT NULL DEFAULT '',
    "tags" TEXT[],
    "status" "PostStatus" NOT NULL DEFAULT 'draft',
    "base_points" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "failure" TEXT,
    "process_tries" INTEGER NOT NULL DEFAULT 0,
    "published_at" TIMESTAMPTZ(3),
    "ready_at" TIMESTAMPTZ(3),
    "edited_at" TIMESTAMPTZ(3),
    "deleted_at" TIMESTAMPTZ(3),
    "removed_at" TIMESTAMPTZ(3),
    "duplicate_at" TIMESTAMPTZ(3),
    "duplicate_of_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "posts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "media_assets" (
    "id" UUID NOT NULL,
    "post_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "content_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "original_key" TEXT,
    "upload_id" TEXT,
    "uploaded_at" TIMESTAMPTZ(3),
    "status" "AssetStatus" NOT NULL DEFAULT 'waiting',
    "duration_ms" INTEGER,
    "width" INTEGER,
    "height" INTEGER,
    "playback_key" TEXT,
    "thumbnail_key" TEXT,
    "transcode_ref" TEXT,
    "frame_hashes" BYTEA,

    CONSTRAINT "media_assets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "posts_startup_id_published_at_idx" ON "posts"("startup_id", "published_at");

-- CreateIndex
CREATE INDEX "posts_status_published_at_idx" ON "posts"("status", "published_at");

-- CreateIndex
CREATE UNIQUE INDEX "posts_startup_id_client_key_key" ON "posts"("startup_id", "client_key");

-- CreateIndex
CREATE UNIQUE INDEX "media_assets_post_id_position_key" ON "media_assets"("post_id", "position");

-- AddForeignKey
ALTER TABLE "posts" ADD CONSTRAINT "posts_startup_id_fkey" FOREIGN KEY ("startup_id") REFERENCES "startups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "storage_deletions" (
    "id" UUID NOT NULL,
    "prefix" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "storage_deletions_pkey" PRIMARY KEY ("id")
);
