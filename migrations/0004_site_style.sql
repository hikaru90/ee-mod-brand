-- Reading a website's style (Brand › Extract): what the browser measured on the page, and the design system
-- built from it. Both live on the extraction session; NULL for brand guides and for sessions from before.
-- Add-only: the previous release ignores them.
ALTER TABLE "brand_extraction_sessions" ADD COLUMN "measured" jsonb;
ALTER TABLE "brand_extraction_sessions" ADD COLUMN "found" jsonb;
