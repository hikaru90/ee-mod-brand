-- The design system (Brand › Design system): what everything the company sends out is made of. It lives
-- on the visual set, so a design system has the versions a style has (draft, in use, retired); NULL = the
-- set brings none of its own and the module derives one from its colours and fonts. A designed social post
-- keeps what it was made from next to its rendered files. Fonts, logos and pictures the parts use are
-- company-level files. Add-only: the previous release ignores all of it.
ALTER TABLE "brand_visual_sets" ADD COLUMN "design" jsonb;
ALTER TABLE "brand_social_posts" ADD COLUMN "design" jsonb;
CREATE TABLE "brand_design_assets" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "kind" text NOT NULL CONSTRAINT "brand_design_assets_kind_check" CHECK ("kind" IN ('font', 'logo', 'image')),
  "name" text NOT NULL,
  "weight" text,
  "style" text,
  "mime" text NOT NULL,
  "bytes" bytea NOT NULL,
  "created_by" text NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX "brand_design_assets_picture_name" ON "brand_design_assets" ("name") WHERE "kind" <> 'font';
CREATE UNIQUE INDEX "brand_design_assets_font_face" ON "brand_design_assets" ("name", "weight", "style") WHERE "kind" = 'font';
