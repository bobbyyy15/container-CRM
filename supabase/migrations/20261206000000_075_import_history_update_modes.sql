-- Exported from the hosted database's migration history (supabase_migrations.schema_migrations)
-- on 2026-12-10. This migration was applied to production but its file was never committed.

-- 075_import_history_update_modes.sql
--
-- The Update matching, Replace existing and Fill empty import modes change prospects that
-- already exist. Until now they left no trace in import history: import_batches had no
-- notion of a mode, and import_rows only accepted Append's outcomes. Only the per-prospect
-- domain events recorded what happened, and there was no record of the file as a whole.
--
-- This migration:
--   1. gives every batch a mode (existing batches are all Append) and counters for the
--      outcomes only the update modes produce: updated, unchanged, unmatched;
--   2. lets import_rows carry those outcomes;
--   3. adds record_prospect_update_batch, which the API calls once per chunk after it has
--      applied the chunk. Like process_prospect_import_batch (migration 064) it is
--      additive, so a large sheet sent in several chunks is one history entry.
--
-- Unchanged rows are counted on the batch but not stored row by row: they are the bulk of
-- a typical re-import and carry nothing to review.

ALTER TABLE public.import_batches
  ADD COLUMN IF NOT EXISTS mode TEXT NOT NULL DEFAULT 'append',
  ADD COLUMN IF NOT EXISTS updated_rows INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS unchanged_rows INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS unmatched_rows INTEGER NOT NULL DEFAULT 0;

ALTER TABLE public.import_batches DROP CONSTRAINT IF EXISTS import_batches_mode_check;

ALTER TABLE public.import_batches ADD CONSTRAINT import_batches_mode_check
  CHECK (mode IN ('append', 'update_matching', 'replace_existing', 'fill_empty'));

ALTER TABLE public.import_rows DROP CONSTRAINT IF EXISTS import_rows_status_check;

ALTER TABLE public.import_rows ADD CONSTRAINT import_rows_status_check
  CHECK (status IN ('imported', 'duplicate', 'removed', 'conflict', 'skipped', 'error',
                    'updated', 'unmatched'));

-- p_rows: one element per stored row, each
--   { "row_number": int, "status": text, "reason": text|null,
--     "prospect_id": uuid|null, "raw_data": object }
-- p_counts: totals for the whole chunk, including the unchanged rows that are not stored:
--   { "total": int, "updated": int, "unchanged": int, "unmatched": int,
--     "conflict": int, "skipped": int, "error": int }
CREATE OR REPLACE FUNCTION public.record_prospect_update_batch(
    p_batch_id UUID,
    p_actor_id UUID,
    p_mode TEXT,
    p_filename TEXT,
    p_rows JSONB,
    p_counts JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_existing RECORD;
    v_item JSONB;
    v_status TEXT;
BEGIN
    IF p_batch_id IS NULL OR p_actor_id IS NULL THEN
        RAISE EXCEPTION 'A batch id and an actor are required' USING ERRCODE = 'P0001';
    END IF;
    IF p_mode NOT IN ('update_matching', 'replace_existing', 'fill_empty') THEN
        RAISE EXCEPTION 'Unknown update mode: %', p_mode USING ERRCODE = 'P0001';
    END IF;
    IF jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) > 5000 THEN
        RAISE EXCEPTION 'Rows must be an array of at most 5000 entries' USING ERRCODE = 'P0001';
    END IF;

    -- A later chunk must belong to the same person and the same mode as the first, so a
    -- reused batch id cannot fold one user's run into another's history.
    SELECT created_by, mode INTO v_existing FROM public.import_batches WHERE id = p_batch_id;
    IF FOUND AND (v_existing.created_by <> p_actor_id OR v_existing.mode <> p_mode) THEN
        RAISE EXCEPTION 'This batch id belongs to a different import' USING ERRCODE = 'P0001';
    END IF;

    INSERT INTO public.import_batches (
        id, filename, mode, status, created_by, completed_at,
        total_rows, updated_rows, unchanged_rows, unmatched_rows,
        conflict_rows, skipped_rows, error_rows
    )
    VALUES (
        p_batch_id, NULLIF(btrim(p_filename), ''), p_mode, 'completed', p_actor_id, NOW(),
        COALESCE((p_counts->>'total')::INTEGER, 0),
        COALESCE((p_counts->>'updated')::INTEGER, 0),
        COALESCE((p_counts->>'unchanged')::INTEGER, 0),
        COALESCE((p_counts->>'unmatched')::INTEGER, 0),
        COALESCE((p_counts->>'conflict')::INTEGER, 0),
        COALESCE((p_counts->>'skipped')::INTEGER, 0),
        COALESCE((p_counts->>'error')::INTEGER, 0)
    )
    ON CONFLICT (id) DO UPDATE
    SET total_rows     = public.import_batches.total_rows     + EXCLUDED.total_rows,
        updated_rows   = public.import_batches.updated_rows   + EXCLUDED.updated_rows,
        unchanged_rows = public.import_batches.unchanged_rows + EXCLUDED.unchanged_rows,
        unmatched_rows = public.import_batches.unmatched_rows + EXCLUDED.unmatched_rows,
        conflict_rows  = public.import_batches.conflict_rows  + EXCLUDED.conflict_rows,
        skipped_rows   = public.import_batches.skipped_rows   + EXCLUDED.skipped_rows,
        error_rows     = public.import_batches.error_rows     + EXCLUDED.error_rows,
        completed_at   = NOW();

    FOR v_item IN SELECT value FROM jsonb_array_elements(p_rows)
    LOOP
        v_status := v_item->>'status';
        IF v_status NOT IN ('updated', 'unmatched', 'conflict', 'skipped', 'error') THEN
            RAISE EXCEPTION 'Unknown row status: %', v_status USING ERRCODE = 'P0001';
        END IF;

        -- Row numbers are the sheet's own, sent by the API. A repeated row number
        -- replaces the earlier record instead of failing on the (batch_id, row_number)
        -- key. (The batch counters above are still added, so a resent chunk counts twice.)
        INSERT INTO public.import_rows (batch_id, row_number, raw_data, status, reason, prospect_id)
        VALUES (
            p_batch_id,
            (v_item->>'row_number')::INTEGER,
            COALESCE(v_item->'raw_data', '{}'::JSONB),
            v_status,
            NULLIF(v_item->>'reason', ''),
            NULLIF(v_item->>'prospect_id', '')::UUID
        )
        ON CONFLICT (batch_id, row_number) DO UPDATE
        SET raw_data = EXCLUDED.raw_data,
            status = EXCLUDED.status,
            reason = EXCLUDED.reason,
            prospect_id = EXCLUDED.prospect_id;
    END LOOP;

    RETURN p_batch_id;
END;
$$;

REVOKE ALL ON FUNCTION public.record_prospect_update_batch(UUID, UUID, TEXT, TEXT, JSONB, JSONB) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.record_prospect_update_batch(UUID, UUID, TEXT, TEXT, JSONB, JSONB) TO service_role;
