-- 088_opt_out_keeps_open_deals.sql
--
-- When a client opts out (a company block, or a bulk paste on the Removed Sheet), its
-- contacts are suppressed and its prospects and warm leads leave outreach for every PIC,
-- as before. What changes:
--
--   * Open inquiries and quotations are no longer removed or rejected. Before, SM1
--     blocking a company silently rejected SM2's live quotation there.
--   * Instead, each owner of an open inquiry or quotation gets a 'client_opted_out'
--     notification, so they can coordinate with the client. The person who did the
--     removal is not notified, and an owner who still has an unread notice for the
--     same client doesn't get a second one.
--
-- A record someone removes directly (remove_pipeline_entry on that inquiry or quotation)
-- is still removed: that is the caller's explicit choice, and already permission-checked.

CREATE OR REPLACE FUNCTION public.notify_opt_out_owners(
    p_company_id UUID,
    p_contact_id UUID,
    p_actor_id UUID,
    p_reason TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_entity UUID;
    v_entity_type TEXT;
    v_name TEXT;
    v_actor TEXT;
    v_reason TEXT := NULLIF(btrim(p_reason), '');
    v_parts TEXT[];
    v_total INTEGER;
    v_count INTEGER := 0;
    r RECORD;
BEGIN
    IF p_company_id IS NOT NULL THEN
        v_entity := p_company_id;
        v_entity_type := 'company';
        SELECT c.name INTO v_name FROM public.companies c WHERE c.id = p_company_id;
    ELSIF p_contact_id IS NOT NULL THEN
        v_entity := p_contact_id;
        v_entity_type := 'contact';
        SELECT NULLIF(btrim(co.first_name || ' ' || COALESCE(co.last_name, '')), '') INTO v_name
        FROM public.contacts co WHERE co.id = p_contact_id;
    ELSE
        RETURN 0;
    END IF;
    v_name := COALESCE(v_name, 'A client');

    SELECT NULLIF(btrim(pr.full_name), '') INTO v_actor FROM public.profiles pr WHERE pr.id = p_actor_id;
    v_actor := COALESCE(v_actor, 'Someone');

    FOR r IN
        WITH open_work AS (
            -- An inquiry that already has an open quotation is counted once, as the quotation.
            SELECT i.pic_id, 1 AS inquiries, 0 AS quotations
            FROM public.inquiries i
            WHERE (CASE WHEN p_company_id IS NOT NULL THEN i.company_id = p_company_id ELSE i.contact_id = p_contact_id END)
              AND i.status NOT IN ('Removed', 'Won', 'Lost', 'Converted to Sale', 'Validation Rejected')
              AND NOT EXISTS (
                  SELECT 1 FROM public.quotations q2
                  WHERE q2.inquiry_id = i.id AND q2.status NOT IN ('Converted', 'Rejected')
              )
            UNION ALL
            SELECT q.pic_id, 0, 1
            FROM public.quotations q
            WHERE (CASE WHEN p_company_id IS NOT NULL THEN q.company_id = p_company_id ELSE q.contact_id = p_contact_id END)
              AND q.status NOT IN ('Converted', 'Rejected')
        )
        SELECT p.profile_id, SUM(w.inquiries)::INTEGER AS inquiries, SUM(w.quotations)::INTEGER AS quotations
        FROM open_work w
        JOIN public.pics p ON p.id = w.pic_id
        JOIN public.profiles pr ON pr.id = p.profile_id AND pr.status = 'active'
        WHERE p.profile_id IS DISTINCT FROM p_actor_id
        GROUP BY p.profile_id
    LOOP
        CONTINUE WHEN EXISTS (
            SELECT 1 FROM public.notifications n
            WHERE n.profile_id = r.profile_id AND n.type = 'client_opted_out'
              AND n.entity_id = v_entity AND NOT n.read
        );

        v_parts := ARRAY[]::TEXT[];
        IF r.inquiries > 0 THEN
            v_parts := v_parts || (r.inquiries || ' open ' || CASE WHEN r.inquiries = 1 THEN 'inquiry' ELSE 'inquiries' END);
        END IF;
        IF r.quotations > 0 THEN
            v_parts := v_parts || (r.quotations || ' open ' || CASE WHEN r.quotations = 1 THEN 'quotation' ELSE 'quotations' END);
        END IF;
        v_total := r.inquiries + r.quotations;

        INSERT INTO public.notifications (profile_id, type, title, message, entity_type, entity_id)
        VALUES (
            r.profile_id,
            'client_opted_out',
            v_name || ' opted out',
            v_actor || ' removed ' || v_name || ' from outreach'
                || COALESCE(' (' || v_reason || ')', '') || '. Your '
                || array_to_string(v_parts, ' and ')
                || CASE WHEN v_total = 1 THEN ' was' ELSE ' were' END
                || ' kept. Check with the client before going ahead.',
            v_entity_type,
            v_entity
        );
        v_count := v_count + 1;
    END LOOP;

    RETURN v_count;
END;
$function$;

CREATE OR REPLACE FUNCTION public.bulk_add_removed_entries(
    p_identifiers TEXT[],
    p_reason TEXT,
    p_actor_id UUID,
    p_block_company BOOLEAN DEFAULT false
)
RETURNS TABLE(raw_value TEXT, identity_type TEXT, normalized_value TEXT, company_name TEXT, contact_name TEXT, was_new BOOLEAN)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_raw TEXT;
    v_type TEXT;
    v_norm TEXT;
    v_phone_alt TEXT;
    v_company_id UUID;
    v_contact_id UUID;
    v_company_name TEXT;
    v_contact_name TEXT;
    v_existing_id UUID;
    v_inserted BOOLEAN;
    v_contact_row RECORD;
    v_reason_text TEXT;
    v_blocked UUID[] := ARRAY[]::UUID[];
    v_new_company BOOLEAN;
BEGIN
    IF COALESCE(array_length(p_identifiers, 1), 0) > 1000 THEN
        RAISE EXCEPTION 'Paste at most 1,000 lines at a time.' USING ERRCODE = 'P0001';
    END IF;

    v_reason_text := COALESCE(NULLIF(btrim(p_reason), ''), CASE WHEN p_block_company THEN 'Bulk paste (Company Block)' ELSE 'Bulk paste' END);

    FOREACH v_raw IN ARRAY p_identifiers LOOP
        v_raw := btrim(v_raw);
        CONTINUE WHEN v_raw = '';
        v_phone_alt := NULL;

        -- Classify the line (same rules as before).
        IF v_raw LIKE '%@%' THEN
            v_type := 'email';
            v_norm := public.normalize_email(v_raw);
        ELSE
            v_norm := public.normalize_phone(v_raw);
            IF v_norm IS NOT NULL AND length(v_norm) >= 7 THEN
                v_type := 'phone';
                IF length(v_norm) = 11 AND left(v_norm, 1) = '1' THEN
                    v_phone_alt := substr(v_norm, 2);
                END IF;
            ELSE
                v_type := 'company';
                v_norm := public.normalize_identity_text(v_raw);
            END IF;
        END IF;

        -- 1. Exact match only.
        IF v_type = 'email' THEN
            SELECT co.id, NULLIF(btrim(co.first_name || ' ' || COALESCE(co.last_name, '')), '')
            INTO v_contact_id, v_contact_name
            FROM public.contacts co
            WHERE co.email_active_normalized = v_norm OR co.email_2_normalized = v_norm
            ORDER BY co.created_at ASC
            LIMIT 1;
        ELSIF v_type = 'phone' THEN
            SELECT co.id, NULLIF(btrim(co.first_name || ' ' || COALESCE(co.last_name, '')), '')
            INTO v_contact_id, v_contact_name
            FROM public.contacts co
            WHERE co.phone_direct_normalized IN (v_norm, v_phone_alt)
               OR co.phone_2_normalized IN (v_norm, v_phone_alt)
            ORDER BY co.created_at ASC
            LIMIT 1;
        ELSIF v_norm IS NOT NULL AND length(v_norm) >= 3 THEN
            SELECT c.id, c.name INTO v_company_id, v_company_name
            FROM public.companies c
            WHERE c.name_normalized = v_norm
            ORDER BY c.created_at ASC
            LIMIT 1;
        END IF;

        -- The matched contact's company: its primary link, else its latest pipeline record.
        IF v_contact_id IS NOT NULL AND v_company_id IS NULL THEN
            SELECT c.id, c.name INTO v_company_id, v_company_name
            FROM public.companies c
            WHERE c.id = COALESCE(
                (SELECT cc.company_id FROM public.company_contacts cc
                  WHERE cc.contact_id = v_contact_id ORDER BY cc.is_primary DESC, cc.company_id LIMIT 1),
                (SELECT i.company_id FROM public.inquiries i
                  WHERE i.contact_id = v_contact_id ORDER BY i.created_at DESC LIMIT 1),
                (SELECT w.company_id FROM public.warm_leads w
                  WHERE w.contact_id = v_contact_id ORDER BY w.created_at DESC LIMIT 1),
                (SELECT pc.company_id FROM public.prospect_clients pc
                  WHERE pc.contact_id = v_contact_id ORDER BY pc.created_at DESC LIMIT 1)
            );
        END IF;

        -- 2. Suppression record handling
        IF p_block_company AND v_company_id IS NOT NULL THEN
            v_new_company := NOT (v_company_id = ANY(v_blocked));
            IF v_new_company THEN
                v_blocked := array_append(v_blocked, v_company_id);
                IF array_length(v_blocked, 1) > 100 THEN
                    RAISE EXCEPTION 'This paste would block more than 100 companies. Block at most 100 at a time.' USING ERRCODE = 'P0001';
                END IF;
            END IF;

            SELECT re.id INTO v_existing_id
            FROM public.removed_entries re
            WHERE re.identity_type = 'company'
              AND re.normalized_value = v_company_id::text
            LIMIT 1;

            IF v_existing_id IS NULL THEN
                INSERT INTO public.removed_entries (
                    identity_type, normalized_value, company_id, contact_id, reason, source, created_by
                )
                VALUES (
                    'company', v_company_id::text, v_company_id, NULL,
                    v_reason_text, 'deliverability', p_actor_id
                )
                ON CONFLICT (identity_type, normalized_value) WHERE normalized_value IS NOT NULL
                DO UPDATE SET reason = EXCLUDED.reason;
                v_inserted := TRUE;
            ELSE
                v_inserted := FALSE;
            END IF;

            -- Expand all contacts in this company so every person appears on the Removed Sheet
            FOR v_contact_row IN (
                SELECT DISTINCT c.id, c.first_name, c.last_name, c.email_active_normalized, c.phone_direct_normalized
                FROM public.contacts c
                WHERE c.id IN (
                    SELECT contact_id FROM public.company_contacts WHERE company_id = v_company_id
                    UNION
                    SELECT contact_id FROM public.prospect_clients WHERE company_id = v_company_id AND contact_id IS NOT NULL
                    UNION
                    SELECT contact_id FROM public.warm_leads WHERE company_id = v_company_id AND contact_id IS NOT NULL
                    UNION
                    SELECT contact_id FROM public.inquiries WHERE company_id = v_company_id AND contact_id IS NOT NULL
                    UNION
                    SELECT contact_id FROM public.sales WHERE company_id = v_company_id AND contact_id IS NOT NULL
                )
            ) LOOP
                INSERT INTO public.removed_entries (
                    company_id, contact_id, identity_type, normalized_value, reason, source, created_by
                )
                VALUES (
                    v_company_id, v_contact_row.id, 'company',
                    v_contact_row.id::text,
                    v_reason_text, 'deliverability', p_actor_id
                )
                ON CONFLICT (identity_type, normalized_value) WHERE normalized_value IS NOT NULL
                DO UPDATE SET company_id = EXCLUDED.company_id, contact_id = EXCLUDED.contact_id, reason = EXCLUDED.reason;

                IF v_contact_row.email_active_normalized IS NOT NULL THEN
                    INSERT INTO public.removed_entries (company_id, contact_id, identity_type, normalized_value, reason, source, created_by)
                    VALUES (v_company_id, v_contact_row.id, 'email', v_contact_row.email_active_normalized, v_reason_text, 'deliverability', p_actor_id)
                    ON CONFLICT DO NOTHING;
                END IF;

                IF v_contact_row.phone_direct_normalized IS NOT NULL THEN
                    INSERT INTO public.removed_entries (company_id, contact_id, identity_type, normalized_value, reason, source, created_by)
                    VALUES (v_company_id, v_contact_row.id, 'phone', v_contact_row.phone_direct_normalized, v_reason_text, 'deliverability', p_actor_id)
                    ON CONFLICT DO NOTHING;
                END IF;
            END LOOP;

            -- 3. Take the company out of outreach for every PIC. Open inquiries and
            --    quotations stay with their owners, who are told about the opt-out.
            UPDATE public.prospect_clients
            SET lifecycle_status = 'removed', removed_at = NOW()
            WHERE company_id = v_company_id AND lifecycle_status != 'removed';

            UPDATE public.warm_leads
            SET status = 'removed', removed_at = NOW()
            WHERE company_id = v_company_id AND status != 'removed';

            IF v_new_company THEN
                PERFORM public.notify_opt_out_owners(v_company_id, NULL, p_actor_id, p_reason);
            END IF;

        ELSE
            -- Normal contact / identity suppression
            SELECT re.id INTO v_existing_id
            FROM public.removed_entries re
            WHERE re.identity_type = v_type
              AND re.normalized_value = COALESCE(v_norm, v_raw)
            LIMIT 1;

            IF v_existing_id IS NULL THEN
                INSERT INTO public.removed_entries (
                    identity_type, normalized_value, company_id, contact_id, reason, source, created_by
                )
                VALUES (
                    v_type, COALESCE(v_norm, v_raw), v_company_id, v_contact_id,
                    v_reason_text, 'deliverability', p_actor_id
                )
                ON CONFLICT (identity_type, normalized_value) WHERE normalized_value IS NOT NULL
                DO UPDATE SET company_id = EXCLUDED.company_id, contact_id = EXCLUDED.contact_id, reason = EXCLUDED.reason;
                v_inserted := TRUE;
            ELSE
                UPDATE public.removed_entries re
                SET company_id = COALESCE(re.company_id, v_company_id),
                    contact_id = COALESCE(re.contact_id, v_contact_id)
                WHERE re.id = v_existing_id;
                v_inserted := FALSE;
            END IF;

            -- Cascade remove active pipeline stages for this specific entity
            IF v_contact_id IS NOT NULL THEN
                UPDATE public.prospect_clients
                SET lifecycle_status = 'removed', removed_at = NOW()
                WHERE contact_id = v_contact_id AND lifecycle_status = 'active';

                UPDATE public.warm_leads
                SET status = 'removed', removed_at = NOW()
                WHERE contact_id = v_contact_id AND status = 'active';

                PERFORM public.notify_opt_out_owners(NULL, v_contact_id, p_actor_id, p_reason);
            ELSIF v_company_id IS NOT NULL THEN
                UPDATE public.prospect_clients
                SET lifecycle_status = 'removed', removed_at = NOW()
                WHERE company_id = v_company_id AND lifecycle_status = 'active';

                UPDATE public.warm_leads
                SET status = 'removed', removed_at = NOW()
                WHERE company_id = v_company_id AND status = 'active';

                PERFORM public.notify_opt_out_owners(v_company_id, NULL, p_actor_id, p_reason);
            END IF;
        END IF;

        raw_value := v_raw;
        identity_type := CASE WHEN p_block_company AND v_company_id IS NOT NULL THEN 'company' ELSE v_type END;
        normalized_value := COALESCE(v_norm, v_raw);
        company_name := v_company_name;
        contact_name := v_contact_name;
        was_new := v_inserted;
        RETURN NEXT;

        v_company_id := NULL; v_contact_id := NULL;
        v_company_name := NULL; v_contact_name := NULL;
        v_existing_id := NULL;
    END LOOP;
END;
$function$;


CREATE OR REPLACE FUNCTION public.remove_pipeline_entry(
    p_stage TEXT,
    p_entity_id UUID,
    p_actor_id UUID,
    p_reason TEXT,
    p_block_company BOOLEAN DEFAULT false
)
RETURNS public.removed_entries
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_company_id UUID;
    v_contact_id UUID;
    v_removed public.removed_entries%ROWTYPE;
    v_contact_row RECORD;
    v_company_name TEXT;
BEGIN
    IF NULLIF(btrim(p_reason), '') IS NULL THEN
        RAISE EXCEPTION 'A removal reason is required';
    END IF;

    IF p_stage = 'prospect' THEN
        SELECT company_id, contact_id INTO v_company_id, v_contact_id
        FROM public.prospect_clients WHERE id = p_entity_id FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Prospect not found' USING ERRCODE = 'P0002'; END IF;
        UPDATE public.prospect_clients SET lifecycle_status = 'removed', removed_at = NOW() WHERE id = p_entity_id;
    ELSIF p_stage = 'warm_lead' THEN
        SELECT company_id, contact_id INTO v_company_id, v_contact_id
        FROM public.warm_leads WHERE id = p_entity_id FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Warm lead not found' USING ERRCODE = 'P0002'; END IF;
        UPDATE public.warm_leads SET status = 'removed', removed_at = NOW() WHERE id = p_entity_id;
    ELSIF p_stage = 'inquiry' THEN
        SELECT company_id, contact_id INTO v_company_id, v_contact_id
        FROM public.inquiries WHERE id = p_entity_id FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Inquiry not found' USING ERRCODE = 'P0002'; END IF;
        UPDATE public.inquiries SET status = 'Removed' WHERE id = p_entity_id;
    ELSIF p_stage = 'quotation' THEN
        SELECT company_id, contact_id INTO v_company_id, v_contact_id
        FROM public.quotations WHERE id = p_entity_id FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Quotation not found' USING ERRCODE = 'P0002'; END IF;
        IF (SELECT status FROM public.quotations WHERE id = p_entity_id) = 'Converted' THEN
            RAISE EXCEPTION 'Converted quotations cannot be removed' USING ERRCODE = 'P0001';
        END IF;
        UPDATE public.quotations SET status = 'Rejected' WHERE id = p_entity_id;
    ELSE
        RAISE EXCEPTION 'Unsupported pipeline stage';
    END IF;

    IF v_company_id IS NOT NULL THEN
        SELECT name INTO v_company_name FROM public.companies WHERE id = v_company_id;
    END IF;

    -- If company-level opt-out / block is selected:
    IF p_block_company AND v_company_id IS NOT NULL THEN
        -- 1. Insert parent company suppression record
        INSERT INTO public.removed_entries (company_id, contact_id, identity_type, normalized_value, reason, source, created_by)
        VALUES (v_company_id, NULL, 'company', v_company_id::text, btrim(p_reason), p_stage, p_actor_id)
        ON CONFLICT (identity_type, normalized_value) WHERE normalized_value IS NOT NULL
        DO UPDATE SET reason = EXCLUDED.reason
        RETURNING * INTO v_removed;

        -- 2. Insert suppression rows for ALL contacts belonging to this company so they all appear listed on the Removed Sheet
        FOR v_contact_row IN (
            SELECT DISTINCT c.id, c.first_name, c.last_name, c.email_active_normalized, c.phone_direct_normalized
            FROM public.contacts c
            WHERE c.id IN (
                SELECT contact_id FROM public.company_contacts WHERE company_id = v_company_id
                UNION
                SELECT contact_id FROM public.prospect_clients WHERE company_id = v_company_id AND contact_id IS NOT NULL
                UNION
                SELECT contact_id FROM public.warm_leads WHERE company_id = v_company_id AND contact_id IS NOT NULL
                UNION
                SELECT contact_id FROM public.inquiries WHERE company_id = v_company_id AND contact_id IS NOT NULL
                UNION
                SELECT contact_id FROM public.sales WHERE company_id = v_company_id AND contact_id IS NOT NULL
            )
        ) LOOP
            INSERT INTO public.removed_entries (company_id, contact_id, identity_type, normalized_value, reason, source, created_by)
            VALUES (
                v_company_id, v_contact_row.id, 'company',
                v_contact_row.id::text,
                btrim(p_reason), p_stage, p_actor_id
            )
            ON CONFLICT (identity_type, normalized_value) WHERE normalized_value IS NOT NULL
            DO UPDATE SET company_id = EXCLUDED.company_id, contact_id = EXCLUDED.contact_id, reason = EXCLUDED.reason;

            IF v_contact_row.email_active_normalized IS NOT NULL THEN
                INSERT INTO public.removed_entries (company_id, contact_id, identity_type, normalized_value, reason, source, created_by)
                VALUES (v_company_id, v_contact_row.id, 'email', v_contact_row.email_active_normalized, btrim(p_reason), p_stage, p_actor_id)
                ON CONFLICT DO NOTHING;
            END IF;

            IF v_contact_row.phone_direct_normalized IS NOT NULL THEN
                INSERT INTO public.removed_entries (company_id, contact_id, identity_type, normalized_value, reason, source, created_by)
                VALUES (v_company_id, v_contact_row.id, 'phone', v_contact_row.phone_direct_normalized, btrim(p_reason), p_stage, p_actor_id)
                ON CONFLICT DO NOTHING;
            END IF;
        END LOOP;

        -- 3. Take the company out of outreach for every PIC. Open inquiries and
        --    quotations stay with their owners, who are told about the opt-out.
        UPDATE public.prospect_clients
        SET lifecycle_status = 'removed', removed_at = NOW()
        WHERE company_id = v_company_id AND lifecycle_status != 'removed';

        UPDATE public.warm_leads
        SET status = 'removed', removed_at = NOW()
        WHERE company_id = v_company_id AND status != 'removed';

        PERFORM public.notify_opt_out_owners(v_company_id, NULL, p_actor_id, p_reason);
    ELSE
        INSERT INTO public.removed_entries (company_id, contact_id, identity_type, normalized_value, reason, source, created_by)
        VALUES (v_company_id, v_contact_id, 'contact', COALESCE(v_contact_id::text, v_company_id::text), btrim(p_reason), p_stage, p_actor_id)
        ON CONFLICT (identity_type, normalized_value) WHERE normalized_value IS NOT NULL
        DO UPDATE SET reason = EXCLUDED.reason, company_id = EXCLUDED.company_id, contact_id = EXCLUDED.contact_id
        RETURNING * INTO v_removed;
    END IF;

    INSERT INTO public.domain_events (entity_type, entity_id, event_type, actor_id, payload)
    VALUES (p_stage, p_entity_id, 'removed', p_actor_id, jsonb_build_object(
        'reason', btrim(p_reason),
        'removed_entry_id', v_removed.id,
        'blocked_company', p_block_company
    ));
    RETURN v_removed;
END;
$function$;

-- Only the API (service role) calls these (079).
REVOKE ALL ON FUNCTION public.notify_opt_out_owners(UUID, UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.notify_opt_out_owners(UUID, UUID, UUID, TEXT) TO service_role;
REVOKE ALL ON FUNCTION public.bulk_add_removed_entries(TEXT[], TEXT, UUID, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bulk_add_removed_entries(TEXT[], TEXT, UUID, BOOLEAN) TO service_role;
REVOKE ALL ON FUNCTION public.remove_pipeline_entry(TEXT, UUID, UUID, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.remove_pipeline_entry(TEXT, UUID, UUID, TEXT, BOOLEAN) TO service_role;
