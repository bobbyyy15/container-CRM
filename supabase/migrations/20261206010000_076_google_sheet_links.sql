-- Exported from the hosted database's migration history (supabase_migrations.schema_migrations)
-- on 2026-12-10. This migration was applied to production but its file was never committed.

-- 076_google_sheet_links.sql
--
-- Two-way sync between a user's Prospect list and a Google Sheet in their own Drive.
-- One link per user. The API creates the spreadsheet (drive.file scope: the app can only
-- open files it created), writes the user's prospects into it, and on each "Sync now"
-- compares the CRM, the sheet and the snapshot below to decide which side changed each
-- cell (backend/src/services/sheet-sync.rules.ts).
--
-- snapshot: the values both sides agreed on at the end of the last sync, as
--   { "<prospect id>": { "<field>": "<value>", ... }, ... }
-- It is replaced whole after every sync. Unlinking deletes this row, not the spreadsheet.

CREATE TABLE IF NOT EXISTS public.google_sheet_links (
    profile_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    pic_id UUID NOT NULL REFERENCES public.pics(id) ON DELETE CASCADE,
    spreadsheet_id TEXT NOT NULL,
    spreadsheet_url TEXT NOT NULL,
    snapshot JSONB NOT NULL DEFAULT '{}'::JSONB,
    last_synced_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_google_sheet_links_pic ON public.google_sheet_links(pic_id);

-- Only the API (service role) reads or writes links. No policies: authenticated users have
-- no direct access.
ALTER TABLE public.google_sheet_links ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.google_sheet_links FROM anon, authenticated;
