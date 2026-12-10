-- Exported from the hosted database's migration history (supabase_migrations.schema_migrations)
-- on 2026-12-10. This migration was applied to production but its file was never committed.

-- 077_company_contact_directory.sql
--
-- Companies and Contacts screens. A company is shared: the same company can sit in several
-- PICs' lists. A sales manager sees only the companies and contacts their PIC works; an
-- admin sees all of them.
--
-- A PIC "works" a company when it owns the company's account, or has any prospect, warm
-- lead, inquiry, quotation or sale for it, or owns one of its customer accounts. A PIC
-- works a contact when that contact is on one of those records, or belongs to a company
-- whose account the PIC owns.
--
-- All three functions are called by the API with the service role only; the API passes
-- the caller's PIC and whether they are an admin (backend/src/services/directory.service.ts).

CREATE OR REPLACE FUNCTION public.company_ids_for_pic(p_pic_id UUID)
RETURNS TABLE (company_id UUID)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT id FROM public.companies WHERE account_owner_pic_id = p_pic_id
    UNION SELECT company_id FROM public.prospect_clients WHERE pic_id = p_pic_id AND company_id IS NOT NULL
    UNION SELECT company_id FROM public.warm_leads WHERE pic_id = p_pic_id AND company_id IS NOT NULL
    UNION SELECT company_id FROM public.inquiries WHERE pic_id = p_pic_id AND company_id IS NOT NULL
    UNION SELECT company_id FROM public.quotations WHERE pic_id = p_pic_id AND company_id IS NOT NULL
    UNION SELECT company_id FROM public.sales WHERE pic_id = p_pic_id AND company_id IS NOT NULL
    UNION SELECT company_id FROM public.customer_accounts WHERE owner_pic_id = p_pic_id;
$$;

-- One page of the company directory, by name.
-- Returns { "total": int, "rows": [ { id, name, industry, city, state, country,
--   account_owner_pic_id, owner_name, records } ] }, where records counts the company's
-- pipeline records the caller can see (all of them for an admin).
CREATE OR REPLACE FUNCTION public.list_companies_for_actor(
    p_pic_id UUID,
    p_is_admin BOOLEAN,
    p_search TEXT DEFAULT NULL,
    p_limit INTEGER DEFAULT 50,
    p_offset INTEGER DEFAULT 0
)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    WITH params AS (
        SELECT
            COALESCE(p_is_admin, false) AS is_admin,
            NULLIF(btrim(COALESCE(p_search, '')), '') AS search,
            LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200) AS lim,
            GREATEST(COALESCE(p_offset, 0), 0) AS off
    ),
    picked AS (
        SELECT company.*
        FROM public.companies company, params
        WHERE (params.is_admin OR (p_pic_id IS NOT NULL AND company.id IN (SELECT company_id FROM public.company_ids_for_pic(p_pic_id))))
          AND (params.search IS NULL
               OR company.name_normalized LIKE '%' || public.normalize_identity_text(params.search) || '%'
               OR company.address_city ILIKE '%' || params.search || '%'
               OR company.address_state ILIKE params.search)
    ),
    page AS (
        SELECT picked.*
        FROM picked, params
        ORDER BY lower(picked.name), picked.id
        LIMIT (SELECT lim FROM params) OFFSET (SELECT off FROM params)
    )
    SELECT jsonb_build_object(
        'total', (SELECT count(*) FROM picked),
        'rows', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'id', page.id,
                'name', page.name,
                'industry', page.industry,
                'city', page.address_city,
                'state', page.address_state,
                'country', page.address_country,
                'account_owner_pic_id', page.account_owner_pic_id,
                'owner_name', owner.name,
                'records',
                    (SELECT count(*) FROM public.prospect_clients r WHERE r.company_id = page.id AND (p_is_admin OR r.pic_id = p_pic_id))
                  + (SELECT count(*) FROM public.warm_leads r WHERE r.company_id = page.id AND (p_is_admin OR r.pic_id = p_pic_id))
                  + (SELECT count(*) FROM public.inquiries r WHERE r.company_id = page.id AND (p_is_admin OR r.pic_id = p_pic_id))
                  + (SELECT count(*) FROM public.quotations r WHERE r.company_id = page.id AND (p_is_admin OR r.pic_id = p_pic_id))
                  + (SELECT count(*) FROM public.sales r WHERE r.company_id = page.id AND (p_is_admin OR r.pic_id = p_pic_id))
            ) ORDER BY lower(page.name), page.id)
            FROM page
            LEFT JOIN public.pics owner ON owner.id = page.account_owner_pic_id
        ), '[]'::JSONB)
    );
$$;

-- One page of the contact directory, by name.
-- Returns { "total": int, "rows": [ { id, first_name, last_name, email_active, email_2,
--   phone_direct, phone_2, companies: [ { id, name } ] } ] }; companies lists only
-- companies the caller can see.
CREATE OR REPLACE FUNCTION public.list_contacts_for_actor(
    p_pic_id UUID,
    p_is_admin BOOLEAN,
    p_search TEXT DEFAULT NULL,
    p_limit INTEGER DEFAULT 50,
    p_offset INTEGER DEFAULT 0
)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    WITH params AS (
        SELECT
            COALESCE(p_is_admin, false) AS is_admin,
            NULLIF(btrim(COALESCE(p_search, '')), '') AS search,
            LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200) AS lim,
            GREATEST(COALESCE(p_offset, 0), 0) AS off
    ),
    -- (contact, company) pairs the caller can see.
    links AS (
        SELECT contact_id, company_id FROM public.prospect_clients, params WHERE contact_id IS NOT NULL AND (params.is_admin OR pic_id = p_pic_id)
        UNION SELECT contact_id, company_id FROM public.warm_leads, params WHERE contact_id IS NOT NULL AND (params.is_admin OR pic_id = p_pic_id)
        UNION SELECT contact_id, company_id FROM public.inquiries, params WHERE contact_id IS NOT NULL AND (params.is_admin OR pic_id = p_pic_id)
        UNION SELECT contact_id, company_id FROM public.quotations, params WHERE contact_id IS NOT NULL AND (params.is_admin OR pic_id = p_pic_id)
        UNION SELECT contact_id, company_id FROM public.customer_accounts, params WHERE contact_id IS NOT NULL AND (params.is_admin OR owner_pic_id = p_pic_id)
        UNION SELECT link.contact_id, link.company_id
              FROM public.company_contacts link
              JOIN public.companies company ON company.id = link.company_id, params
              WHERE params.is_admin OR company.account_owner_pic_id = p_pic_id
    ),
    picked AS (
        SELECT contact.*
        FROM public.contacts contact, params
        WHERE contact.id IN (SELECT contact_id FROM links)
          AND (params.search IS NULL
               OR (coalesce(contact.first_name, '') || ' ' || coalesce(contact.last_name, '')) ILIKE '%' || params.search || '%'
               OR contact.email_active ILIKE '%' || params.search || '%'
               OR contact.email_2 ILIKE '%' || params.search || '%'
               OR (length(public.normalize_phone(params.search)) >= 4
                   AND (contact.phone_direct_normalized LIKE '%' || public.normalize_phone(params.search) || '%'
                        OR contact.phone_2_normalized LIKE '%' || public.normalize_phone(params.search) || '%')))
    ),
    page AS (
        SELECT picked.*
        FROM picked
        ORDER BY lower(coalesce(picked.first_name, '') || ' ' || coalesce(picked.last_name, '')), picked.id
        LIMIT (SELECT lim FROM params) OFFSET (SELECT off FROM params)
    )
    SELECT jsonb_build_object(
        'total', (SELECT count(*) FROM picked),
        'rows', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'id', page.id,
                'first_name', page.first_name,
                'last_name', page.last_name,
                'email_active', page.email_active,
                'email_2', page.email_2,
                'phone_direct', page.phone_direct,
                'phone_2', page.phone_2,
                'companies', (
                    SELECT COALESCE(jsonb_agg(DISTINCT jsonb_build_object('id', company.id, 'name', company.name)), '[]'::JSONB)
                    FROM links
                    JOIN public.companies company ON company.id = links.company_id
                    WHERE links.contact_id = page.id
                )
            ) ORDER BY lower(coalesce(page.first_name, '') || ' ' || coalesce(page.last_name, '')), page.id)
            FROM page
        ), '[]'::JSONB)
    );
$$;

REVOKE ALL ON FUNCTION public.company_ids_for_pic(UUID) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.list_companies_for_actor(UUID, BOOLEAN, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.list_contacts_for_actor(UUID, BOOLEAN, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.company_ids_for_pic(UUID) TO service_role;

GRANT EXECUTE ON FUNCTION public.list_companies_for_actor(UUID, BOOLEAN, TEXT, INTEGER, INTEGER) TO service_role;

GRANT EXECUTE ON FUNCTION public.list_contacts_for_actor(UUID, BOOLEAN, TEXT, INTEGER, INTEGER) TO service_role;
