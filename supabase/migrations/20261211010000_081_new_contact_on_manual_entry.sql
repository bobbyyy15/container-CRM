-- 081_new_contact_on_manual_entry.sql
-- Ask before attaching a new record to a contact that's already on file.
--
-- find_or_create_company_contact matches a person by email or phone first, and a matched
-- contact brings their company with them. So a new prospect typed as "Maria Lopez, ABC
-- Trucking" with a phone that already belongs to "tester 3, testing company 4" was silently
-- saved under tester 3, and the name and company typed were dropped.
--
-- The New prospect / warm lead / inquiry dialogs now look the email/phone up first
-- (find_contact_by_identity) and, on a match, ask: add to that contact, save as a new
-- contact, or cancel. "Save as a new contact" passes p_new_contact = true, which skips the
-- identity match: the company is matched or created by name, and a new contact is created
-- with the details typed, even though it shares a phone or email with someone else.
--
-- Both lookups now take the oldest matching contact (ORDER BY created_at, id), so the
-- contact the dialog names is the one the record is attached to.
--
-- Bodies are otherwise unchanged from 056-077 (exported from production).

DROP FUNCTION IF EXISTS public.find_or_create_company_contact(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.create_manual_prospect(UUID, TEXT, TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ);
DROP FUNCTION IF EXISTS public.create_manual_warm_lead(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, TEXT, BOOLEAN, TEXT, DATE, TEXT);
DROP FUNCTION IF EXISTS public.create_manual_inquiry(UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, UUID, UUID, INTEGER, NUMERIC, TEXT, TEXT, TEXT, DATE, DATE, TEXT);

CREATE OR REPLACE FUNCTION public.find_or_create_company_contact(
    p_company_name TEXT,
    p_contact_person TEXT,
    p_phone TEXT,
    p_email TEXT,
    p_state_province TEXT,
    p_country TEXT,
    p_new_contact BOOLEAN DEFAULT false,
    OUT o_company_id UUID,
    OUT o_contact_id UUID
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_company_norm TEXT := public.normalize_identity_text(p_company_name);
    v_phone_norm TEXT := public.normalize_phone(p_phone);
    v_email_norm TEXT := public.normalize_email(p_email);
    v_first_name TEXT;
    v_last_name TEXT;
BEGIN
    -- 1. Identity first: is this person already on file? (Skipped when the user chose
    --    "Save as a new contact".)
    IF NOT COALESCE(p_new_contact, false) AND (v_email_norm IS NOT NULL OR v_phone_norm IS NOT NULL) THEN
        SELECT id INTO o_contact_id
        FROM public.contacts
        WHERE (v_email_norm IS NOT NULL AND v_email_norm IN (email_active_normalized, email_2_normalized))
           OR (v_phone_norm IS NOT NULL AND v_phone_norm IN (phone_direct_normalized, phone_2_normalized))
        ORDER BY created_at, id
        LIMIT 1;
    END IF;

    -- 2. A known contact keeps the company they already belong to.
    IF o_contact_id IS NOT NULL THEN
        SELECT cc.company_id INTO o_company_id
        FROM public.company_contacts cc
        WHERE cc.contact_id = o_contact_id
        ORDER BY cc.is_primary DESC, cc.company_id
        LIMIT 1;
    END IF;

    -- 3. Otherwise fall back to matching (or creating) the company by name.
    IF o_company_id IS NULL THEN
        IF v_company_norm IS NULL THEN
            RAISE EXCEPTION 'Company name is required' USING ERRCODE = 'P0001';
        END IF;

        SELECT id INTO o_company_id
        FROM public.companies
        WHERE name_normalized = v_company_norm
          AND public.normalize_identity_text(address_state) IS NOT DISTINCT FROM public.normalize_identity_text(p_state_province)
          AND public.normalize_identity_text(address_country) IS NOT DISTINCT FROM public.normalize_identity_text(p_country)
        LIMIT 1;

        IF o_company_id IS NULL THEN
            INSERT INTO public.companies (name, address_state, address_country)
            VALUES (btrim(p_company_name), NULLIF(btrim(p_state_province), ''), NULLIF(btrim(p_country), ''))
            RETURNING id INTO o_company_id;
        END IF;
    END IF;

    -- A new contact needs a name, or (when deliberately split off) at least a phone or email.
    IF o_contact_id IS NULL AND (
        NULLIF(btrim(p_contact_person), '') IS NOT NULL
        OR (COALESCE(p_new_contact, false) AND (v_email_norm IS NOT NULL OR v_phone_norm IS NOT NULL))
    ) THEN
        v_first_name := split_part(btrim(COALESCE(p_contact_person, '')), ' ', 1);
        v_last_name := NULLIF(btrim(substr(btrim(COALESCE(p_contact_person, '')), length(v_first_name) + 1)), '');
        INSERT INTO public.contacts (first_name, last_name, phone_direct, email_active)
        VALUES (v_first_name, v_last_name, NULLIF(btrim(p_phone), ''), NULLIF(btrim(p_email), ''))
        RETURNING id INTO o_contact_id;
    END IF;

    IF o_contact_id IS NOT NULL THEN
        INSERT INTO public.company_contacts (company_id, contact_id, is_primary)
        VALUES (o_company_id, o_contact_id, true)
        ON CONFLICT (company_id, contact_id) DO NOTHING;
    END IF;
END;
$$;

-- What the dialogs show before saving: the contact an email or phone already belongs to.
CREATE OR REPLACE FUNCTION public.find_contact_by_identity(p_phone TEXT, p_email TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_phone_norm TEXT := public.normalize_phone(p_phone);
    v_email_norm TEXT := public.normalize_email(p_email);
    v_contact public.contacts%ROWTYPE;
    v_company_name TEXT;
BEGIN
    IF v_email_norm IS NULL AND v_phone_norm IS NULL THEN
        RETURN NULL;
    END IF;

    SELECT * INTO v_contact
    FROM public.contacts
    WHERE (v_email_norm IS NOT NULL AND v_email_norm IN (email_active_normalized, email_2_normalized))
       OR (v_phone_norm IS NOT NULL AND v_phone_norm IN (phone_direct_normalized, phone_2_normalized))
    ORDER BY created_at, id
    LIMIT 1;
    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    SELECT company.name INTO v_company_name
    FROM public.company_contacts cc
    JOIN public.companies company ON company.id = cc.company_id
    WHERE cc.contact_id = v_contact.id
    ORDER BY cc.is_primary DESC, cc.company_id
    LIMIT 1;

    RETURN jsonb_build_object(
        'contact_id', v_contact.id,
        'contact_name', NULLIF(btrim(concat_ws(' ', v_contact.first_name, v_contact.last_name)), ''),
        'company_name', v_company_name,
        'matched_on', CASE
            WHEN v_email_norm IS NOT NULL AND v_email_norm IN (v_contact.email_active_normalized, v_contact.email_2_normalized) THEN 'email'
            ELSE 'phone'
        END
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.create_manual_prospect(
    p_actor_id UUID,
    p_company_name TEXT,
    p_contact_person TEXT DEFAULT NULL,
    p_phone TEXT DEFAULT NULL,
    p_email TEXT DEFAULT NULL,
    p_pic_id UUID DEFAULT NULL,
    p_category TEXT DEFAULT 'Proceed',
    p_sms_deliverability TEXT DEFAULT NULL,
    p_industry TEXT DEFAULT NULL,
    p_service_location TEXT DEFAULT NULL,
    p_country TEXT DEFAULT NULL,
    p_state_province TEXT DEFAULT NULL,
    p_city TEXT DEFAULT NULL,
    p_date_added TIMESTAMPTZ DEFAULT NULL,
    p_new_contact BOOLEAN DEFAULT false
)
RETURNS SETOF public.prospect_clients
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_company_id UUID;
    v_contact_id UUID;
    v_prospect public.prospect_clients%ROWTYPE;
    v_email_norm TEXT := public.normalize_email(p_email);
    v_phone_norm TEXT := public.normalize_phone(p_phone);
    v_owner_pic_id UUID;
    v_owner_name TEXT;
    v_existing_id UUID;
BEGIN
    IF p_category NOT IN ('Proceed', 'Removed') THEN
        RAISE EXCEPTION 'Category must be Proceed or Removed' USING ERRCODE = 'P0001';
    END IF;

    SELECT o_company_id, o_contact_id INTO v_company_id, v_contact_id
    FROM public.find_or_create_company_contact(p_company_name, p_contact_person, p_phone, p_email, p_state_province, p_country, p_new_contact);

    IF p_city IS NOT NULL AND NULLIF(btrim(p_city), '') IS NOT NULL THEN
        UPDATE public.companies SET address_city = btrim(p_city) WHERE id = v_company_id AND address_city IS NULL;
    END IF;
    IF p_industry IS NOT NULL AND NULLIF(btrim(p_industry), '') IS NOT NULL THEN
        UPDATE public.companies SET industry = btrim(p_industry) WHERE id = v_company_id AND industry IS NULL;
    END IF;

    IF public.is_pipeline_identity_removed(v_company_id, v_contact_id, p_email, NULL, p_phone, NULL) THEN
        RAISE EXCEPTION 'This company or contact is on the removed/suppression list' USING ERRCODE = 'P0001';
    END IF;

    -- Somebody's existing client is nobody's prospect.
    SELECT company.account_owner_pic_id, pic.name
    INTO v_owner_pic_id, v_owner_name
    FROM public.companies company
    LEFT JOIN public.pics pic ON pic.id = company.account_owner_pic_id
    WHERE company.id = v_company_id;

    IF v_owner_pic_id IS NOT NULL AND v_owner_pic_id IS DISTINCT FROM p_pic_id THEN
        RAISE EXCEPTION '% is already an active client of %. Existing accounts stay with the salesperson who won them, so it cannot be added as a prospect.',
            btrim(p_company_name), COALESCE(v_owner_name, 'another salesperson')
            USING ERRCODE = 'P0001';
    END IF;
    IF v_owner_pic_id IS NOT NULL THEN
        RAISE EXCEPTION '% is already your own active client. Work it from Existing Accounts rather than adding it back to Prospects.',
            btrim(p_company_name)
            USING ERRCODE = 'P0001';
    END IF;

    -- A duplicate only within this PIC's own list. The same prospect sitting in another
    -- salesperson's list is expected and must not block this one.
    SELECT prospect.id INTO v_existing_id
    FROM public.prospect_clients prospect
    WHERE prospect.company_id = v_company_id
      AND prospect.pic_id IS NOT DISTINCT FROM p_pic_id
      AND prospect.lifecycle_status = 'active'
      AND (
        (v_contact_id IS NOT NULL AND prospect.contact_id = v_contact_id)
        OR (v_contact_id IS NULL AND prospect.contact_id IS NULL)
      )
    ORDER BY prospect.created_at DESC
    LIMIT 1;

    IF v_existing_id IS NOT NULL AND p_category <> 'Removed' THEN
        RAISE EXCEPTION '% is already in your prospect list.', btrim(p_company_name)
            USING ERRCODE = 'P0001';
    END IF;

    INSERT INTO public.prospect_clients (
        company_id, contact_id, pic_id, category, lifecycle_status, source_data, created_at
    ) VALUES (
        v_company_id, v_contact_id, p_pic_id, p_category,
        CASE WHEN p_category = 'Removed' THEN 'removed' ELSE 'active' END,
        jsonb_build_object(
            'sms_deliverability', p_sms_deliverability,
            'service_locations', p_service_location,
            'manual_entry', true
        ),
        COALESCE(p_date_added, NOW())
    )
    RETURNING * INTO v_prospect;

    IF p_category = 'Removed' THEN
        IF v_email_norm IS NOT NULL THEN
            INSERT INTO public.removed_entries (company_id, contact_id, identity_type, normalized_value, reason, source, created_by)
            VALUES (v_company_id, v_contact_id, 'email', v_email_norm, 'Marked Removed on manual entry', 'manual', p_actor_id)
            ON CONFLICT (identity_type, normalized_value) WHERE normalized_value IS NOT NULL DO NOTHING;
        ELSIF v_phone_norm IS NOT NULL THEN
            INSERT INTO public.removed_entries (company_id, contact_id, identity_type, normalized_value, reason, source, created_by)
            VALUES (v_company_id, v_contact_id, 'phone', v_phone_norm, 'Marked Removed on manual entry', 'manual', p_actor_id)
            ON CONFLICT (identity_type, normalized_value) WHERE normalized_value IS NOT NULL DO NOTHING;
        ELSE
            INSERT INTO public.removed_entries (company_id, contact_id, identity_type, reason, source, created_by)
            VALUES (v_company_id, v_contact_id, 'contact', 'Marked Removed on manual entry', 'manual', p_actor_id);
        END IF;
    END IF;

    INSERT INTO public.domain_events (entity_type, entity_id, event_type, actor_id, payload)
    VALUES ('prospect', v_prospect.id, 'prospect_created_manually', p_actor_id, jsonb_build_object('company_id', v_company_id, 'contact_id', v_contact_id));

    RETURN NEXT v_prospect;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_manual_warm_lead(
    p_actor_id UUID,
    p_company_name TEXT,
    p_contact_person TEXT DEFAULT NULL,
    p_phone TEXT DEFAULT NULL,
    p_email TEXT DEFAULT NULL,
    p_state_province TEXT DEFAULT NULL,
    p_country TEXT DEFAULT NULL,
    p_pic_id UUID DEFAULT NULL,
    p_notes TEXT DEFAULT NULL,
    p_previous_inquiry_indicator BOOLEAN DEFAULT false,
    p_source TEXT DEFAULT NULL,
    p_follow_up_date DATE DEFAULT NULL,
    p_follow_up_notes TEXT DEFAULT NULL,
    p_new_contact BOOLEAN DEFAULT false
)
RETURNS SETOF public.warm_leads
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_company_id UUID;
    v_contact_id UUID;
    v_warm_lead public.warm_leads%ROWTYPE;
BEGIN
    SELECT o_company_id, o_contact_id INTO v_company_id, v_contact_id
    FROM public.find_or_create_company_contact(p_company_name, p_contact_person, p_phone, p_email, p_state_province, p_country, p_new_contact);

    IF v_contact_id IS NULL THEN
        RAISE EXCEPTION 'A contact person, email, or phone is required for a warm lead' USING ERRCODE = 'P0001';
    END IF;

    IF public.is_pipeline_identity_removed(v_company_id, v_contact_id, p_email, NULL, p_phone, NULL) THEN
        RAISE EXCEPTION 'This company or contact is on the removed/suppression list' USING ERRCODE = 'P0001';
    END IF;

    INSERT INTO public.warm_leads (
        source_prospect_id, company_id, contact_id, pic_id, status,
        notes, previous_inquiry_indicator, source, follow_up_date, follow_up_notes,
        state_province, country
    ) VALUES (
        NULL, v_company_id, v_contact_id, p_pic_id, 'active',
        NULLIF(btrim(p_notes), ''), COALESCE(p_previous_inquiry_indicator, false), NULLIF(btrim(p_source), ''),
        p_follow_up_date, NULLIF(btrim(p_follow_up_notes), ''),
        NULLIF(btrim(p_state_province), ''), NULLIF(btrim(p_country), '')
    )
    RETURNING * INTO v_warm_lead;

    INSERT INTO public.domain_events (entity_type, entity_id, event_type, actor_id, payload)
    VALUES ('warm_lead', v_warm_lead.id, 'warm_lead_created_manually', p_actor_id, jsonb_build_object('company_id', v_company_id, 'contact_id', v_contact_id));

    RETURN NEXT v_warm_lead;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_manual_inquiry(
    p_actor_id UUID,
    p_warm_lead_id UUID DEFAULT NULL,
    p_company_name TEXT DEFAULT NULL,
    p_contact_person TEXT DEFAULT NULL,
    p_phone TEXT DEFAULT NULL,
    p_email TEXT DEFAULT NULL,
    p_state_province TEXT DEFAULT NULL,
    p_country TEXT DEFAULT NULL,
    p_pic_id UUID DEFAULT NULL,
    p_container_size_id UUID DEFAULT NULL,
    p_container_condition_id UUID DEFAULT NULL,
    p_quantity INTEGER DEFAULT NULL,
    p_asking_price NUMERIC DEFAULT NULL,
    p_requirements TEXT DEFAULT NULL,
    p_special_requirements TEXT DEFAULT NULL,
    p_remarks TEXT DEFAULT NULL,
    p_follow_up_date DATE DEFAULT NULL,
    p_needed_by_date DATE DEFAULT NULL,
    p_city TEXT DEFAULT NULL,
    p_new_contact BOOLEAN DEFAULT false
)
RETURNS SETOF public.inquiries
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_warm_lead public.warm_leads%ROWTYPE;
    v_company_id UUID;
    v_contact_id UUID;
    v_pic_id UUID;
    v_state TEXT;
    v_country TEXT;
    v_inquiry public.inquiries%ROWTYPE;
BEGIN
    IF p_quantity IS NULL OR p_quantity < 1 THEN
        RAISE EXCEPTION 'Quantity must be at least 1' USING ERRCODE = 'P0001';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.container_sizes WHERE id = p_container_size_id) THEN
        RAISE EXCEPTION 'Unknown container size' USING ERRCODE = 'P0001';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.container_conditions WHERE id = p_container_condition_id) THEN
        RAISE EXCEPTION 'Unknown container condition' USING ERRCODE = 'P0001';
    END IF;

    IF p_warm_lead_id IS NOT NULL THEN
        SELECT * INTO v_warm_lead FROM public.warm_leads WHERE id = p_warm_lead_id FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Warm lead not found' USING ERRCODE = 'P0002'; END IF;
        v_company_id := v_warm_lead.company_id;
        v_contact_id := v_warm_lead.contact_id;
        v_pic_id := COALESCE(p_pic_id, v_warm_lead.pic_id);
        v_state := COALESCE(NULLIF(btrim(p_state_province), ''), v_warm_lead.state_province);
        v_country := COALESCE(NULLIF(btrim(p_country), ''), v_warm_lead.country);
    ELSE
        SELECT o_company_id, o_contact_id INTO v_company_id, v_contact_id
        FROM public.find_or_create_company_contact(p_company_name, p_contact_person, p_phone, p_email, p_state_province, p_country, p_new_contact);
        v_pic_id := p_pic_id;
        v_state := NULLIF(btrim(p_state_province), '');
        v_country := NULLIF(btrim(p_country), '');
    END IF;

    -- find_or_create_company_contact takes no city, so record it on the company when it
    -- has none yet rather than overwriting an address already on file.
    IF NULLIF(btrim(p_city), '') IS NOT NULL AND v_company_id IS NOT NULL THEN
        UPDATE public.companies SET address_city = btrim(p_city)
        WHERE id = v_company_id AND (address_city IS NULL OR btrim(address_city) = '');
    END IF;

    IF public.is_pipeline_identity_removed(v_company_id, v_contact_id, p_email, NULL, p_phone, NULL) THEN
        RAISE EXCEPTION 'This company or contact is on the removed/suppression list' USING ERRCODE = 'P0001';
    END IF;

    INSERT INTO public.inquiries (
        source_warm_lead_id, company_id, contact_id, pic_id,
        container_size_id, container_condition_id, quantity, needed_by_date,
        asking_price, requirements, special_requirements, remarks, follow_up_date,
        state_province, country, status
    ) VALUES (
        p_warm_lead_id, v_company_id, v_contact_id, v_pic_id,
        p_container_size_id, p_container_condition_id, p_quantity, p_needed_by_date,
        p_asking_price, NULLIF(btrim(p_requirements), ''), NULLIF(btrim(p_special_requirements), ''),
        NULLIF(btrim(p_remarks), ''), p_follow_up_date,
        v_state, v_country, 'Pending Validation'
    )
    RETURNING * INTO v_inquiry;

    IF p_warm_lead_id IS NOT NULL THEN
        UPDATE public.warm_leads SET status = 'converted', converted_at = NOW() WHERE id = p_warm_lead_id;
    END IF;

    INSERT INTO public.domain_events (entity_type, entity_id, event_type, actor_id, payload)
    VALUES (
        'inquiry', v_inquiry.id,
        CASE WHEN p_warm_lead_id IS NOT NULL THEN 'inquiry_created' ELSE 'inquiry_created_manually' END,
        p_actor_id, jsonb_build_object('warm_lead_id', p_warm_lead_id, 'company_id', v_company_id, 'contact_id', v_contact_id)
    );

    PERFORM public.notify_procurement_of_new_ticket(v_inquiry);

    RETURN NEXT v_inquiry;
END;
$$;

-- Server-only, like the rest (079).
REVOKE ALL ON FUNCTION public.find_or_create_company_contact(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.find_or_create_company_contact(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN) TO service_role;
REVOKE ALL ON FUNCTION public.find_contact_by_identity(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.find_contact_by_identity(TEXT, TEXT) TO service_role;
REVOKE ALL ON FUNCTION public.create_manual_prospect(UUID, TEXT, TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_manual_prospect(UUID, TEXT, TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, BOOLEAN) TO service_role;
REVOKE ALL ON FUNCTION public.create_manual_warm_lead(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, TEXT, BOOLEAN, TEXT, DATE, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_manual_warm_lead(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, TEXT, BOOLEAN, TEXT, DATE, TEXT, BOOLEAN) TO service_role;
REVOKE ALL ON FUNCTION public.create_manual_inquiry(UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, UUID, UUID, INTEGER, NUMERIC, TEXT, TEXT, TEXT, DATE, DATE, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_manual_inquiry(UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, UUID, UUID, INTEGER, NUMERIC, TEXT, TEXT, TEXT, DATE, DATE, TEXT, BOOLEAN) TO service_role;

NOTIFY pgrst, 'reload schema';
