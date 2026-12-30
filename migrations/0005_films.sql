-- Brand › Video: films as documents. A film's row holds the document as it stands and its version; every
-- version stays, so any step can be taken back and a finished film names the document it was made from. A
-- render is one attempt at the finished MP4, with the sound kit it was made with. The film library holds the
-- clips, pictures and music films are cut from (bytes next to the social posts' files, by their hash). The
-- newest sound kit is the company's. Add-only: the previous release ignores all of it.
CREATE TABLE "brand_films" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "version" integer NOT NULL DEFAULT 1,
  "film" jsonb NOT NULL,
  "created_by" text NOT NULL,
  "created_by_kind" text NOT NULL CONSTRAINT "brand_films_created_by_kind_check" CHECK ("created_by_kind" IN ('user', 'agent')),
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  "archived_at" timestamptz
);
CREATE TABLE "brand_film_versions" (
  "film_id" uuid NOT NULL REFERENCES "brand_films" ("id") ON DELETE CASCADE,
  "version" integer NOT NULL,
  "film" jsonb NOT NULL,
  "by" text NOT NULL,
  "at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("film_id", "version")
);
CREATE TABLE "brand_film_renders" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "film_id" uuid NOT NULL REFERENCES "brand_films" ("id") ON DELETE CASCADE,
  "version" integer NOT NULL,
  "status" text NOT NULL DEFAULT 'waiting' CONSTRAINT "brand_film_renders_status_check" CHECK ("status" IN ('waiting', 'drawing', 'done', 'failed')),
  "progress" real NOT NULL DEFAULT 0,
  "engine" integer NOT NULL,
  "kit" jsonb NOT NULL,
  "set_id" uuid,
  "post_id" uuid,
  "problem" text,
  "created_by" text NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "finished_at" timestamptz
);
CREATE INDEX "brand_film_renders_film_idx" ON "brand_film_renders" ("film_id", "created_at");
CREATE TABLE "brand_film_files" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "kind" text NOT NULL CONSTRAINT "brand_film_files_kind_check" CHECK ("kind" IN ('clip', 'picture', 'music')),
  "name" text NOT NULL,
  "source" text NOT NULL,
  "mime" text,
  "sha256" text,
  "sound_sha256" text,
  "seconds" real,
  "width" integer,
  "height" integer,
  "size" bigint NOT NULL,
  "created_by" text NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX "brand_film_files_name" ON "brand_film_files" ("name");
CREATE TABLE "brand_sound_kits" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "kit" jsonb NOT NULL,
  "created_by" text NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
