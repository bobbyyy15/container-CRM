-- 084: system settings an admin can change, and a log of admin actions.
--
-- app_settings holds one JSON value per section of the System settings page:
--
--   signup         { require_approval, allowed_domains[], default_role }
--   documents      { quote_validity_days, contract_prefix, company { name, address, phone, email, website } }
--   reasons        { removal[], loss[] }
--   outreach       { signature, templates[] }
--   notifications  { inquiry_pending_validation, inquiry_approved, inquiry_rejected }  (false = off)
--
-- A missing key means "behave as before", so nothing changes until an admin saves.
-- The server validates every value before writing it (backend settings registry).
--
-- admin_audit_log records role and status changes, PIC assignments and transfers,
-- access grants and settings changes, written by the server.
--
-- Both tables are service-role only.

CREATE TABLE public.app_settings (
    key        TEXT PRIMARY KEY,
    value      JSONB NOT NULL,
    updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX app_settings_updated_by_idx ON public.app_settings (updated_by);

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.app_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.app_settings TO service_role;

CREATE TABLE public.admin_audit_log (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id    UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    action      TEXT NOT NULL,
    target_type TEXT,
    target_id   TEXT,
    summary     TEXT NOT NULL,
    details     JSONB,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX admin_audit_log_created_at_idx ON public.admin_audit_log (created_at DESC);
CREATE INDEX admin_audit_log_actor_id_idx ON public.admin_audit_log (actor_id);

ALTER TABLE public.admin_audit_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.admin_audit_log FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.admin_audit_log TO service_role;

-- One setting's value, or NULL when it was never saved.
CREATE FUNCTION public.app_setting(p_key TEXT)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT value FROM public.app_settings WHERE key = p_key;
$$;

REVOKE ALL ON FUNCTION public.app_setting(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_setting(TEXT) TO service_role;

-- Sign-up: new accounts take the configured default role, and start inactive (an
-- admin activates them on Users) when approval is required or their email domain
-- isn't on the allowed list. Runs on the profile handle_new_user creates for every
-- new sign-in, password or Google.
CREATE FUNCTION public.apply_signup_policy()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_policy  JSONB := public.app_setting('signup');
    v_domains JSONB;
    v_domain  TEXT;
BEGIN
    IF v_policy IS NULL THEN
        RETURN NEW;
    END IF;

    IF v_policy->>'default_role' IN ('sales_manager', 'procurement', 'operations') THEN
        NEW.role := v_policy->>'default_role';
    END IF;

    IF COALESCE((v_policy->>'require_approval')::boolean, false) THEN
        NEW.status := 'inactive';
    END IF;

    v_domains := v_policy->'allowed_domains';
    IF jsonb_typeof(v_domains) = 'array' AND jsonb_array_length(v_domains) > 0 THEN
        v_domain := lower(split_part(COALESCE(NEW.email, ''), '@', 2));
        IF NOT EXISTS (
            SELECT 1 FROM jsonb_array_elements_text(v_domains) d WHERE lower(btrim(d)) = v_domain
        ) THEN
            NEW.status := 'inactive';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.apply_signup_policy() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_signup_policy() TO service_role;

CREATE TRIGGER apply_signup_policy_trigger
    BEFORE INSERT ON public.profiles
    FOR EACH ROW EXECUTE FUNCTION public.apply_signup_policy();

-- Notifications: drop a notification whose type an admin switched off.
CREATE FUNCTION public.skip_disabled_notifications()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    IF COALESCE(public.app_setting('notifications')->>NEW.type, 'true') = 'false' THEN
        RETURN NULL;
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.skip_disabled_notifications() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.skip_disabled_notifications() TO service_role;

CREATE TRIGGER skip_disabled_notifications_trigger
    BEFORE INSERT ON public.notifications
    FOR EACH ROW EXECUTE FUNCTION public.skip_disabled_notifications();

-- Contract numbers: the prefix comes from settings (default CT, as before). Each
-- prefix has its own counter, so a new prefix starts again at 0001.
CREATE OR REPLACE FUNCTION public.generate_contract_number()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
    IF NEW.contract_number IS NULL OR NEW.contract_number = '' THEN
        NEW.contract_number := public.next_document_number(
            COALESCE(NULLIF(btrim(public.app_setting('documents')->>'contract_prefix'), ''), 'CT')
        );
    END IF;
    RETURN NEW;
END;
$function$;

NOTIFY pgrst, 'reload schema';
