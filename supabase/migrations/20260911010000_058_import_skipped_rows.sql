-- Exported from the hosted database's migration history (supabase_migrations.schema_migrations)
-- on 2026-12-10. This migration was applied to production but its file was never committed.

-- "Recorded for review" should mean something is wrong. Until now a row that simply had
-- no company name, or no email and no phone, was filed under status 'error' alongside
-- genuine faults -- so a messy-but-normal source sheet (a carrier census export, say)
-- reported dozens of rows "for review" that nobody could ever fix.
--
-- Incomplete source rows now get their own status, 'skipped', and their own counter.
-- 'error' goes back to meaning an unexpected failure worth a person's attention.
--
-- This also clears the rows produced by the trigger defect migration 057 fixed: every
-- insert into prospect_clients raised `record "new" has no field "status"`, so whole
-- batches were recorded as errors that were never the data's fault. Those rows are
-- deleted and the batch counters recomputed from what remains, because import history
-- is read as a worklist and that backlog is not work.

ALTER TABLE public.import_batches
  ADD COLUMN IF NOT EXISTS skipped_rows INTEGER NOT NULL DEFAULT 0;

ALTER TABLE public.import_rows DROP CONSTRAINT IF EXISTS import_rows_status_check;

ALTER TABLE public.import_rows ADD CONSTRAINT import_rows_status_check
  CHECK (status IN ('imported', 'duplicate', 'removed', 'conflict', 'skipped', 'error'));

-- Reclassify the incomplete rows already on record, so old batches read the same way
-- new ones will.
UPDATE public.import_rows
SET status = 'skipped'
WHERE status = 'error'
  AND reason IN ('Missing company name', 'At least one email or phone is required');

DELETE FROM public.import_rows
WHERE status = 'error'
  AND reason LIKE '%has no field "status"%';

-- The counters are denormalized onto the batch, so recompute them from the rows rather
-- than trying to adjust each one by hand.
WITH tally AS (
  SELECT
    batch_id,
    count(*) FILTER (WHERE status = 'imported') AS imported,
    count(*) FILTER (WHERE status = 'duplicate') AS duplicates,
    count(*) FILTER (WHERE status = 'removed') AS removed,
    count(*) FILTER (WHERE status = 'conflict') AS conflicts,
    count(*) FILTER (WHERE status = 'skipped') AS skipped,
    count(*) FILTER (WHERE status = 'error') AS errors
  FROM public.import_rows
  GROUP BY batch_id
)
UPDATE public.import_batches batch
SET
  imported_rows = COALESCE(tally.imported, 0),
  duplicate_rows = COALESCE(tally.duplicates, 0),
  removed_rows = COALESCE(tally.removed, 0),
  conflict_rows = COALESCE(tally.conflicts, 0),
  skipped_rows = COALESCE(tally.skipped, 0),
  error_rows = COALESCE(tally.errors, 0)
FROM tally
WHERE tally.batch_id = batch.id;

-- A batch whose every row was deleted above has no tally row to join against.
UPDATE public.import_batches batch
SET imported_rows = 0, duplicate_rows = 0, removed_rows = 0,
    conflict_rows = 0, skipped_rows = 0, error_rows = 0
WHERE NOT EXISTS (SELECT 1 FROM public.import_rows entry WHERE entry.batch_id = batch.id);

CREATE OR REPLACE FUNCTION public.process_prospect_import_batch(
    p_rows JSONB,
    p_actor_id UUID,
    p_batch_id UUID DEFAULT NULL,
    p_filename TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_batch_id UUID := COALESCE(p_batch_id, gen_random_uuid());
    v_item RECORD;
    v_row JSONB;
    v_company_name TEXT;
    v_company_norm TEXT;
    v_contact_name TEXT;
    v_first_name TEXT;
    v_last_name TEXT;
    v_email_1 TEXT;
    v_email_2 TEXT;
    v_phone_1 TEXT;
    v_phone_2 TEXT;
    v_company_id UUID;
    v_contact_id UUID;
    v_prospect_id UUID;
    v_match_count INTEGER;
    v_imported INTEGER := 0;
    v_without_contact INTEGER := 0;
    v_duplicates INTEGER := 0;
    v_removed INTEGER := 0;
    v_conflicts INTEGER := 0;
    v_skipped INTEGER := 0;
    v_errors INTEGER := 0;
    v_reason TEXT;
BEGIN
    IF jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) = 0 OR jsonb_array_length(p_rows) > 5000 THEN
        RAISE EXCEPTION 'Import must contain between 1 and 5000 rows';
    END IF;

    -- Serialize prospect imports so two simultaneous batches cannot race past duplicate checks.
    PERFORM pg_advisory_xact_lock(20260826012000);

    INSERT INTO public.import_batches (id, filename, total_rows, created_by)
    VALUES (v_batch_id, NULLIF(btrim(p_filename), ''), jsonb_array_length(p_rows), p_actor_id);

    FOR v_item IN SELECT value, ordinality::INTEGER AS row_number FROM jsonb_array_elements(p_rows) WITH ORDINALITY
    LOOP
        v_row := v_item.value;
        v_company_name := NULLIF(btrim(v_row->>'company_name'), '');
        v_company_norm := public.normalize_identity_text(v_company_name);
        v_contact_name := NULLIF(btrim(v_row->>'contact_person'), '');
        v_email_1 := public.normalize_email(v_row->>'email_active');
        v_email_2 := public.normalize_email(v_row->>'email_2');
        v_phone_1 := public.normalize_phone(v_row->>'contact_number_direct');
        v_phone_2 := public.normalize_phone(v_row->>'contact_number_2');
        v_company_id := NULL;
        v_contact_id := NULL;
        v_prospect_id := NULL;
        v_reason := NULL;

        BEGIN
            -- Incomplete source data is skipped, not errored: there is nothing here for
            -- a person to act on, and mixing it into the review queue buries the rows
            -- that genuinely need attention.
            IF v_company_norm IS NULL THEN
                INSERT INTO public.import_rows (batch_id, row_number, raw_data, status, reason)
                VALUES (v_batch_id, v_item.row_number, v_row, 'skipped', 'No company name in the source row');
                v_skipped := v_skipped + 1;
                CONTINUE;
            END IF;
            IF v_email_1 IS NULL AND v_email_2 IS NULL AND v_phone_1 IS NULL AND v_phone_2 IS NULL THEN
                INSERT INTO public.import_rows (batch_id, row_number, raw_data, status, reason)
                VALUES (v_batch_id, v_item.row_number, v_row, 'skipped', 'No email or phone in the source row');
                v_skipped := v_skipped + 1;
                CONTINUE;
            END IF;

            IF lower(COALESCE(btrim(v_row->>'category'), '')) = 'removed' THEN
                IF v_email_1 IS NOT NULL THEN
                    INSERT INTO public.removed_entries (identity_type, normalized_value, reason, source, created_by)
                    VALUES ('email', v_email_1, 'Marked Removed in import', 'import', p_actor_id)
                    ON CONFLICT (identity_type, normalized_value) WHERE normalized_value IS NOT NULL DO NOTHING;
                ELSIF v_email_2 IS NOT NULL THEN
                    INSERT INTO public.removed_entries (identity_type, normalized_value, reason, source, created_by)
                    VALUES ('email', v_email_2, 'Marked Removed in import', 'import', p_actor_id)
                    ON CONFLICT (identity_type, normalized_value) WHERE normalized_value IS NOT NULL DO NOTHING;
                ELSE
                    INSERT INTO public.removed_entries (identity_type, normalized_value, reason, source, created_by)
                    VALUES ('phone', COALESCE(v_phone_1, v_phone_2), 'Marked Removed in import', 'import', p_actor_id)
                    ON CONFLICT (identity_type, normalized_value) WHERE normalized_value IS NOT NULL DO NOTHING;
                END IF;
                INSERT INTO public.import_rows (batch_id, row_number, raw_data, status, reason)
                VALUES (v_batch_id, v_item.row_number, v_row, 'removed', 'Marked Removed in source sheet');
                v_removed := v_removed + 1;
                CONTINUE;
            END IF;

            SELECT count(*), (array_agg(id))[1] INTO v_match_count, v_company_id
            FROM public.companies
            WHERE name_normalized = v_company_norm
              AND public.normalize_identity_text(address_country) IS NOT DISTINCT FROM public.normalize_identity_text(v_row->>'country')
              AND public.normalize_identity_text(address_state) IS NOT DISTINCT FROM public.normalize_identity_text(v_row->>'state_province')
              AND public.normalize_identity_text(address_city) IS NOT DISTINCT FROM public.normalize_identity_text(v_row->>'city');

            IF v_match_count > 1 THEN
                v_reason := 'Multiple companies match the same normalized identity';
                INSERT INTO public.import_rows (batch_id, row_number, raw_data, status, reason)
                VALUES (v_batch_id, v_item.row_number, v_row, 'conflict', v_reason);
                v_conflicts := v_conflicts + 1;
                CONTINUE;
            END IF;

            SELECT count(DISTINCT id), (array_agg(DISTINCT id))[1] INTO v_match_count, v_contact_id
            FROM public.contacts
            WHERE (v_email_1 IS NOT NULL AND v_email_1 IN (email_active_normalized, email_2_normalized))
               OR (v_email_2 IS NOT NULL AND v_email_2 IN (email_active_normalized, email_2_normalized))
               OR (v_phone_1 IS NOT NULL AND v_phone_1 IN (phone_direct_normalized, phone_2_normalized))
               OR (v_phone_2 IS NOT NULL AND v_phone_2 IN (phone_direct_normalized, phone_2_normalized));

            IF v_match_count > 1 THEN
                v_reason := 'Email or phone matches more than one contact';
                INSERT INTO public.import_rows (batch_id, row_number, raw_data, status, reason)
                VALUES (v_batch_id, v_item.row_number, v_row, 'conflict', v_reason);
                v_conflicts := v_conflicts + 1;
                CONTINUE;
            END IF;

            IF public.is_pipeline_identity_removed(v_company_id, v_contact_id, v_email_1, v_email_2, v_phone_1, v_phone_2) THEN
                v_reason := 'Identity is on the removed/suppression list';
                INSERT INTO public.import_rows (batch_id, row_number, raw_data, status, reason, company_id, contact_id)
                VALUES (v_batch_id, v_item.row_number, v_row, 'removed', v_reason, v_company_id, v_contact_id);
                v_removed := v_removed + 1;
                CONTINUE;
            END IF;

            IF v_contact_id IS NOT NULL THEN
                IF v_company_id IS NULL OR NOT EXISTS (
                    SELECT 1 FROM public.company_contacts
                    WHERE company_id = v_company_id AND contact_id = v_contact_id
                ) THEN
                    v_reason := 'Existing contact is linked to a different company identity';
                    INSERT INTO public.import_rows (batch_id, row_number, raw_data, status, reason, company_id, contact_id)
                    VALUES (v_batch_id, v_item.row_number, v_row, 'conflict', v_reason, v_company_id, v_contact_id);
                    v_conflicts := v_conflicts + 1;
                    CONTINUE;
                END IF;

                SELECT id INTO v_prospect_id
                FROM public.prospect_clients
                WHERE company_id = v_company_id AND contact_id = v_contact_id
                ORDER BY created_at DESC LIMIT 1;

                IF v_prospect_id IS NOT NULL THEN
                    v_reason := 'Contact already exists in the pipeline';
                    INSERT INTO public.import_rows (batch_id, row_number, raw_data, status, reason, company_id, contact_id, prospect_id)
                    VALUES (v_batch_id, v_item.row_number, v_row, 'duplicate', v_reason, v_company_id, v_contact_id, v_prospect_id);
                    v_duplicates := v_duplicates + 1;
                    CONTINUE;
                END IF;
            ELSIF v_company_id IS NOT NULL THEN
                -- No contact identity to match on this row. Treat a second contact-less row
                -- for the same company as a duplicate instead of creating another
                -- contact-less prospect every time the sheet is re-imported.
                SELECT id INTO v_prospect_id
                FROM public.prospect_clients
                WHERE company_id = v_company_id AND contact_id IS NULL
                ORDER BY created_at DESC LIMIT 1;

                IF v_prospect_id IS NOT NULL THEN
                    v_reason := 'Company already exists in the pipeline without a contact';
                    INSERT INTO public.import_rows (batch_id, row_number, raw_data, status, reason, company_id, prospect_id)
                    VALUES (v_batch_id, v_item.row_number, v_row, 'duplicate', v_reason, v_company_id, v_prospect_id);
                    v_duplicates := v_duplicates + 1;
                    CONTINUE;
                END IF;
            END IF;

            IF v_company_id IS NULL THEN
                INSERT INTO public.companies (name, industry, address_street, address_city, address_state, address_country)
                VALUES (
                    v_company_name, NULLIF(btrim(v_row->>'industry'), ''), NULLIF(btrim(v_row->>'address'), ''),
                    NULLIF(btrim(v_row->>'city'), ''), NULLIF(btrim(v_row->>'state_province'), ''), NULLIF(btrim(v_row->>'country'), '')
                ) RETURNING id INTO v_company_id;
            END IF;

            -- No named contact on this row and no existing contact matched by email/phone:
            -- create the company on its own rather than a fake "Unknown Contact".
            IF v_contact_id IS NULL AND v_contact_name IS NOT NULL THEN
                v_first_name := split_part(v_contact_name, ' ', 1);
                v_last_name := NULLIF(btrim(substr(v_contact_name, length(v_first_name) + 1)), '');
                INSERT INTO public.contacts (first_name, last_name, phone_direct, phone_2, email_active, email_2)
                VALUES (
                    v_first_name, v_last_name, NULLIF(btrim(v_row->>'contact_number_direct'), ''),
                    NULLIF(btrim(v_row->>'contact_number_2'), ''), NULLIF(btrim(v_row->>'email_active'), ''), NULLIF(btrim(v_row->>'email_2'), '')
                ) RETURNING id INTO v_contact_id;
            END IF;

            IF v_contact_id IS NOT NULL THEN
                INSERT INTO public.company_contacts (company_id, contact_id, is_primary)
                VALUES (v_company_id, v_contact_id, true)
                ON CONFLICT (company_id, contact_id) DO NOTHING;
            END IF;

            INSERT INTO public.prospect_clients (company_id, contact_id, category, lifecycle_status, source_data)
            VALUES (
                v_company_id, v_contact_id,
                COALESCE(NULLIF(btrim(v_row->>'category'), ''), 'Proceed'), 'active',
                v_row || jsonb_build_object('contact_missing', v_contact_id IS NULL)
            )
            RETURNING id INTO v_prospect_id;

            INSERT INTO public.import_rows (batch_id, row_number, raw_data, status, company_id, contact_id, prospect_id)
            VALUES (v_batch_id, v_item.row_number, v_row, 'imported', v_company_id, v_contact_id, v_prospect_id);
            v_imported := v_imported + 1;
            IF v_contact_id IS NULL THEN
                v_without_contact := v_without_contact + 1;
            END IF;
        EXCEPTION WHEN OTHERS THEN
            INSERT INTO public.import_rows (batch_id, row_number, raw_data, status, reason)
            VALUES (v_batch_id, v_item.row_number, v_row, 'error', SQLERRM);
            v_errors := v_errors + 1;
        END;
    END LOOP;

    UPDATE public.import_batches SET
        status = 'completed', imported_rows = v_imported, duplicate_rows = v_duplicates,
        removed_rows = v_removed, conflict_rows = v_conflicts, skipped_rows = v_skipped,
        error_rows = v_errors, completed_at = NOW()
    WHERE id = v_batch_id;

    RETURN jsonb_build_object(
        'batchId', v_batch_id, 'totalCount', jsonb_array_length(p_rows), 'importedCount', v_imported,
        'withoutContactCount', v_without_contact,
        'duplicateCount', v_duplicates, 'removedCount', v_removed, 'conflictCount', v_conflicts,
        'skippedCount', v_skipped, 'errorCount', v_errors
    );
END;
$$;

NOTIFY pgrst, 'reload schema';
