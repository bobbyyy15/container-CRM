-- 078_transfer_pic.sql
-- Admin "Transfer PIC": hand a departing user's book of records to someone else.
--
-- A PIC is the owner identity on pipeline rows (prospect_clients, warm_leads, inquiries,
-- quotations, sales). It outlives the user account, but until now nothing in the app could
-- move it, so a departed user's records were visible only to admins and nobody could work them.
--
-- Two modes, both in one transaction:
--   'merge'  -- move every pipeline row from the source PIC into the target user's active PIC,
--               then mark the source PIC inactive. Use when the records join someone's
--               existing book.
--   'relink' -- give the source PIC itself to the target user (profile_id = target), so the
--               records, their history and future notifications follow it unchanged. The
--               target's current PIC, usually the empty one created at sign-up, is retired;
--               if it already owns records, use 'merge' instead.
--
-- What 'merge' moves: pipeline rows (prospect_clients, warm_leads, inquiries, quotations,
-- sales), customer_accounts.owner_pic_id and companies.account_owner_pic_id. Moving sales also
-- fires sync_account_owner_from_won_sale (056), which recomputes each company's owner from its
-- earliest Won sale, so the direct companies update only catches owners with no sale behind them.
-- Active prospects and warm leads pass prevent_existing_account_in_lead_lists (056/061) because
-- a company with an account owner has no active lead rows; if the data disagrees, the guard's
-- error aborts the whole transfer and nothing moves.
--
-- daily_activity (and google_sheet_links) stay with the source PIC in both modes: activity is a
-- record of what that person did, not ownership of clients.

CREATE OR REPLACE FUNCTION public.transfer_pic(
    p_source_pic_id UUID,
    p_target_profile_id UUID,
    p_mode TEXT,
    p_actor_id UUID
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
        'moved', jsonb_build_object(
            'prospects', v_prospects,
            'warm_leads', v_warm_leads,
            'inquiries', v_inquiries,
            'quotations', v_quotations,
            'sales', v_sales,
            'customer_accounts', v_accounts,
            'owned_companies', v_companies
        )
    );

    INSERT INTO public.domain_events (entity_type, entity_id, event_type, actor_id, payload)
    VALUES ('pic', v_source.id, 'pic_transferred', p_actor_id, v_result);

    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.transfer_pic(UUID, UUID, TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.transfer_pic(UUID, UUID, TEXT, UUID) TO service_role;

NOTIFY pgrst, 'reload schema';
