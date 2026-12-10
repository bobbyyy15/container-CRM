-- 080_transfer_pic_duplicates.sql
-- Transfer PIC (078), merge mode: don't leave the same person twice in one list.
--
-- A company/contact can sit in several salespeople's Prospects or Warm Leads (the duplicate
-- check is per PIC). Merging one PIC into another can therefore put two active rows for the
-- same company + contact in the target's list. The admin now chooses:
--   p_keep_duplicates = false -- keep the target's existing row; the source's copy still moves
--                                to the target (so nothing is left behind) but is retired:
--                                prospects -> lifecycle_status 'inactive', warm leads -> status
--                                'closed'. Neither status is used elsewhere, so a retired copy
--                                leaves the active lists and stays out of the Removed sheet and
--                                the suppression list. Its history is kept.
--   p_keep_duplicates = true  -- move everything as before.
-- Inquiries, quotations and sales are transactions, not list entries, and always move as-is.
--
-- pic_transfer_duplicates() lets the dialog show the count before the admin decides.

DROP FUNCTION IF EXISTS public.transfer_pic(UUID, UUID, TEXT, UUID);

-- Active rows of the source PIC that already have an active twin (same company and contact)
-- in the target user's active PIC.
CREATE OR REPLACE FUNCTION public.pic_transfer_duplicates(
    p_source_pic_id UUID,
    p_target_profile_id UUID
)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    WITH target AS (
        SELECT id FROM public.pics
        WHERE profile_id = p_target_profile_id AND status = 'active' AND id <> p_source_pic_id
        ORDER BY created_at
        LIMIT 1
    )
    SELECT jsonb_build_object(
        'prospects', (
            SELECT count(*) FROM public.prospect_clients s
            WHERE s.pic_id = p_source_pic_id AND s.lifecycle_status = 'active'
              AND EXISTS (
                SELECT 1 FROM public.prospect_clients t, target
                WHERE t.pic_id = target.id AND t.lifecycle_status = 'active'
                  AND t.company_id = s.company_id
                  AND t.contact_id IS NOT DISTINCT FROM s.contact_id)
        ),
        'warm_leads', (
            SELECT count(*) FROM public.warm_leads s
            WHERE s.pic_id = p_source_pic_id AND s.status = 'active'
              AND EXISTS (
                SELECT 1 FROM public.warm_leads t, target
                WHERE t.pic_id = target.id AND t.status = 'active'
                  AND t.company_id = s.company_id
                  AND t.contact_id IS NOT DISTINCT FROM s.contact_id)
        )
    );
$$;

CREATE OR REPLACE FUNCTION public.transfer_pic(
    p_source_pic_id UUID,
    p_target_profile_id UUID,
    p_mode TEXT,
    p_actor_id UUID,
    p_keep_duplicates BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_source public.pics%ROWTYPE;
    v_target_profile public.profiles%ROWTYPE;
    v_target_pic public.pics%ROWTYPE;
    v_actor_role TEXT;
    v_prospects INTEGER := 0;
    v_warm_leads INTEGER := 0;
    v_inquiries INTEGER := 0;
    v_quotations INTEGER := 0;
    v_sales INTEGER := 0;
    v_accounts INTEGER := 0;
    v_companies INTEGER := 0;
    v_dup_prospects INTEGER := 0;
    v_dup_warm_leads INTEGER := 0;
    v_result JSONB;
BEGIN
    IF p_mode NOT IN ('merge', 'relink') THEN
        RAISE EXCEPTION 'Transfer mode must be merge or relink' USING ERRCODE = 'P0001';
    END IF;

    SELECT role INTO v_actor_role FROM public.profiles WHERE id = p_actor_id AND status = 'active';
    IF v_actor_role IS DISTINCT FROM 'admin' THEN
        RAISE EXCEPTION 'Only an active admin can transfer a PIC' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_source FROM public.pics WHERE id = p_source_pic_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'PIC not found' USING ERRCODE = 'P0002';
    END IF;
    IF v_source.status <> 'active' THEN
        RAISE EXCEPTION 'This PIC is already inactive' USING ERRCODE = 'P0001';
    END IF;

    SELECT * INTO v_target_profile FROM public.profiles WHERE id = p_target_profile_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Target user not found' USING ERRCODE = 'P0002';
    END IF;
    IF v_target_profile.status <> 'active' THEN
        RAISE EXCEPTION 'The target user is inactive' USING ERRCODE = 'P0001';
    END IF;
    IF v_target_profile.role NOT IN ('admin', 'sales_manager') THEN
        RAISE EXCEPTION 'Only a sales manager or admin can own pipeline records' USING ERRCODE = 'P0001';
    END IF;
    IF v_source.profile_id IS NOT DISTINCT FROM p_target_profile_id THEN
        RAISE EXCEPTION 'This PIC already belongs to that user' USING ERRCODE = 'P0001';
    END IF;

    -- The target's current active PIC (sign-up creates one for everyone).
    SELECT * INTO v_target_pic
    FROM public.pics
    WHERE profile_id = p_target_profile_id AND status = 'active' AND id <> p_source_pic_id
    ORDER BY created_at
    LIMIT 1
    FOR UPDATE;

    IF p_mode = 'merge' THEN
        IF v_target_pic.id IS NULL THEN
            RAISE EXCEPTION 'The target user has no active PIC to merge into; give them this PIC instead'
                USING ERRCODE = 'P0001';
        END IF;

        -- Retire the source's copies of people the target already has, before moving.
        IF NOT COALESCE(p_keep_duplicates, false) THEN
            UPDATE public.prospect_clients s SET lifecycle_status = 'inactive'
            WHERE s.pic_id = v_source.id AND s.lifecycle_status = 'active'
              AND EXISTS (
                SELECT 1 FROM public.prospect_clients t
                WHERE t.pic_id = v_target_pic.id AND t.lifecycle_status = 'active'
                  AND t.company_id = s.company_id
                  AND t.contact_id IS NOT DISTINCT FROM s.contact_id);
            GET DIAGNOSTICS v_dup_prospects = ROW_COUNT;

            UPDATE public.warm_leads s SET status = 'closed'
            WHERE s.pic_id = v_source.id AND s.status = 'active'
              AND EXISTS (
                SELECT 1 FROM public.warm_leads t
                WHERE t.pic_id = v_target_pic.id AND t.status = 'active'
                  AND t.company_id = s.company_id
                  AND t.contact_id IS NOT DISTINCT FROM s.contact_id);
            GET DIAGNOSTICS v_dup_warm_leads = ROW_COUNT;
        END IF;

        UPDATE public.prospect_clients SET pic_id = v_target_pic.id WHERE pic_id = v_source.id;
        GET DIAGNOSTICS v_prospects = ROW_COUNT;
        UPDATE public.warm_leads SET pic_id = v_target_pic.id WHERE pic_id = v_source.id;
        GET DIAGNOSTICS v_warm_leads = ROW_COUNT;
        UPDATE public.inquiries SET pic_id = v_target_pic.id WHERE pic_id = v_source.id;
        GET DIAGNOSTICS v_inquiries = ROW_COUNT;
        UPDATE public.quotations SET pic_id = v_target_pic.id WHERE pic_id = v_source.id;
        GET DIAGNOSTICS v_quotations = ROW_COUNT;
        UPDATE public.sales SET pic_id = v_target_pic.id WHERE pic_id = v_source.id;
        GET DIAGNOSTICS v_sales = ROW_COUNT;
        UPDATE public.customer_accounts SET owner_pic_id = v_target_pic.id WHERE owner_pic_id = v_source.id;
        GET DIAGNOSTICS v_accounts = ROW_COUNT;
        UPDATE public.companies SET account_owner_pic_id = v_target_pic.id WHERE account_owner_pic_id = v_source.id;
        GET DIAGNOSTICS v_companies = ROW_COUNT;

        UPDATE public.pics SET status = 'inactive' WHERE id = v_source.id;
    ELSE
        IF v_target_pic.id IS NOT NULL THEN
            IF EXISTS (SELECT 1 FROM public.prospect_clients WHERE pic_id = v_target_pic.id)
               OR EXISTS (SELECT 1 FROM public.warm_leads WHERE pic_id = v_target_pic.id)
               OR EXISTS (SELECT 1 FROM public.inquiries WHERE pic_id = v_target_pic.id)
               OR EXISTS (SELECT 1 FROM public.quotations WHERE pic_id = v_target_pic.id)
               OR EXISTS (SELECT 1 FROM public.sales WHERE pic_id = v_target_pic.id)
               OR EXISTS (SELECT 1 FROM public.customer_accounts WHERE owner_pic_id = v_target_pic.id)
               OR EXISTS (SELECT 1 FROM public.companies WHERE account_owner_pic_id = v_target_pic.id) THEN
                RAISE EXCEPTION 'The target user''s own PIC already owns records; merge into it instead'
                    USING ERRCODE = 'P0001';
            END IF;
            UPDATE public.pics SET status = 'inactive' WHERE id = v_target_pic.id;
        END IF;

        UPDATE public.pics SET profile_id = p_target_profile_id WHERE id = v_source.id;

        SELECT count(*) INTO v_prospects FROM public.prospect_clients WHERE pic_id = v_source.id;
        SELECT count(*) INTO v_warm_leads FROM public.warm_leads WHERE pic_id = v_source.id;
        SELECT count(*) INTO v_inquiries FROM public.inquiries WHERE pic_id = v_source.id;
        SELECT count(*) INTO v_quotations FROM public.quotations WHERE pic_id = v_source.id;
        SELECT count(*) INTO v_sales FROM public.sales WHERE pic_id = v_source.id;
        SELECT count(*) INTO v_accounts FROM public.customer_accounts WHERE owner_pic_id = v_source.id;
        SELECT count(*) INTO v_companies FROM public.companies WHERE account_owner_pic_id = v_source.id;
    END IF;

    v_result := jsonb_build_object(
        'mode', p_mode,
        'source_pic_id', v_source.id,
        'source_pic_name', v_source.name,
        'previous_profile_id', v_source.profile_id,
        'target_profile_id', p_target_profile_id,
        'target_pic_id', CASE WHEN p_mode = 'merge' THEN v_target_pic.id ELSE v_source.id END,
        'retired_pic_id', CASE WHEN p_mode = 'merge' THEN v_source.id ELSE v_target_pic.id END,
        'keep_duplicates', COALESCE(p_keep_duplicates, false),
        'moved', jsonb_build_object(
            'prospects', v_prospects,
            'warm_leads', v_warm_leads,
            'inquiries', v_inquiries,
            'quotations', v_quotations,
            'sales', v_sales,
            'customer_accounts', v_accounts,
            'owned_companies', v_companies
        ),
        'duplicates_retired', jsonb_build_object(
            'prospects', v_dup_prospects,
            'warm_leads', v_dup_warm_leads
        )
    );

    INSERT INTO public.domain_events (entity_type, entity_id, event_type, actor_id, payload)
    VALUES ('pic', v_source.id, 'pic_transferred', p_actor_id, v_result);

    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.transfer_pic(UUID, UUID, TEXT, UUID, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.transfer_pic(UUID, UUID, TEXT, UUID, BOOLEAN) TO service_role;
REVOKE ALL ON FUNCTION public.pic_transfer_duplicates(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pic_transfer_duplicates(UUID, UUID) TO service_role;

NOTIFY pgrst, 'reload schema';
