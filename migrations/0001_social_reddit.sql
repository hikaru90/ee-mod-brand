-- Brand's first own migration (its tables were made by core migrations 0076–0254 and adopted into
-- mod_brand by the host before this runs). Owner wish f841cf30: a social post can target Reddit and
-- keeps the subreddit it went (or goes) to, without the r/ prefix. Add-only: the previous release
-- runs against this schema during blue/green and after a rollback; it ignores the new column.
-- Networks are a jsonb array with no CHECK on its values, so 'reddit' needs no constraint change;
-- a post without files (text only) needs none either (no constraint ties uploads to media rows).
ALTER TABLE "brand_social_posts" ADD COLUMN "subreddit" text CONSTRAINT "brand_social_posts_subreddit_check" CHECK ("subreddit" IS NULL OR "subreddit" ~ '^[A-Za-z0-9_]{2,21}$');
