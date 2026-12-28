-- Brand › Personas (owner 2026-12-28): the invented people who stand for the company's customers.
-- One row each; everything on the page is one JSON document (personas/types.ts), saved field by field.
-- Deleting archives. Add-only: the previous release runs against this schema and never reads the table.
CREATE TABLE "brand_personas" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "content" jsonb NOT NULL,
  "created_by" text NOT NULL,
  "updated_by" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "archived_at" timestamp with time zone
);
