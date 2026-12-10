-- 082: stop naming the salesperson who owns an existing account.
--
-- Sales managers only see their own PIC's records, but four messages told them who
-- else a company belonged to ("Acme is already an active client of Ken"). They now
-- say "another salesperson" instead. Admins can still look the owner up on the
-- Existing Accounts screen.
--
-- Only the message text changes. Each function is re-created from its live
-- definition with an exact text replacement, so nothing else in the bodies can
-- drift, and the migration fails if a message no longer matches what it expects.
-- CREATE OR REPLACE keeps each function's existing grants.

CREATE FUNCTION pg_temp.replace_in_function(p_fn REGPROCEDURE, p_old TEXT, p_new TEXT)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
    v_def TEXT := pg_get_functiondef(p_fn);
BEGIN
    IF position(p_old IN v_def) = 0 THEN
        RAISE EXCEPTION 'Expected text not found in %: %', p_fn, p_old;
    END IF;
    EXECUTE replace(v_def, p_old, p_new);
END;
$$;

-- Manual "New prospect".
SELECT pg_temp.replace_in_function(
    'public.create_manual_prospect(uuid, text, text, text, text, uuid, text, text, text, text, text, text, text, timestamptz, boolean)',
    $old$'% is already an active client of %. Existing accounts stay with the salesperson who won them, so it cannot be added as a prospect.',
            btrim(p_company_name), COALESCE(v_owner_name, 'another salesperson')$old$,
    $new$'% is already an active client of another salesperson. Existing accounts stay with the salesperson who won them, so it cannot be added as a prospect.',
            btrim(p_company_name)$new$
);

-- Insert/update guard on prospect_clients and warm_leads (catches every other path).
SELECT pg_temp.replace_in_function(
    'public.prevent_existing_account_in_lead_lists()',
    $old$'% is already an active client of %, so it cannot be added to another salesperson''s Prospects or Warm Leads',
      COALESCE(v_company_name, 'This company'), COALESCE(v_owner_name, 'another salesperson')$old$,
    $new$'% is already an active client of another salesperson, so it cannot be added to Prospects or Warm Leads',
      COALESCE(v_company_name, 'This company')$new$
);

-- Excel / paste import: the skipped-row reason shown in import history.
SELECT pg_temp.replace_in_function(
    'public.process_prospect_import_batch(jsonb, uuid, uuid, text)',
    $old$format('%s is already an active client of %s and cannot be added as a prospect',
                        v_company_name, COALESCE(v_owner_name, 'another salesperson'));$old$,
    $new$format('%s is already an active client of another salesperson and cannot be added as a prospect',
                        v_company_name);$new$
);

-- Recording a Won sale for a company another salesperson already holds.
SELECT pg_temp.replace_in_function(
    'public.sync_account_owner_from_won_sale()',
    $old$      SELECT name INTO v_owner_name FROM public.pics WHERE id = v_owner;
      RAISE EXCEPTION 'Existing account is owned by %; this sale cannot be assigned to another salesperson',
        COALESCE(v_owner_name, 'another salesperson')
        USING ERRCODE = 'P0001';$old$,
    $new$      RAISE EXCEPTION 'This company is already an existing account of another salesperson, so this sale cannot be recorded under a different one'
        USING ERRCODE = 'P0001';$new$
);

NOTIFY pgrst, 'reload schema';
