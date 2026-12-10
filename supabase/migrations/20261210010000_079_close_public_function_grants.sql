-- 079_close_public_function_grants.sql
--
-- Supabase gives EXECUTE on every new function in public to anon and authenticated unless a
-- migration revokes it, and several SECURITY DEFINER functions never did. On 2026-12-10 the
-- hosted database showed anon (anyone holding the public key that ships in the frontend, no
-- sign-in needed) could run:
--
--   get_monthly_report, get_dashboard_charts   organization-wide sales figures, any PIC
--   upsert_daily_activity                      overwrite any PIC's activity counts
--   bulk_insert_inventory, create_manual_inquiry  write rows under any actor id passed in
--   next_document_number                       burn sale and contract numbers
--   get_pic_id, get_stock_for_spec             look up PIC ids and stock
--
-- and customer_accounts_view and contracts_view (owned by postgres, no security_invoker) gave
-- any signed-in user every PIC's customers and contracts, bypassing row-level security.
--
-- The app never calls these directly: the browser uses Supabase only for sign-in and Realtime,
-- and the API calls every function with the service role. So the browser roles lose access and
-- the service role keeps it.
--
-- Left alone on purpose:
--   user_has_pipeline_access -- the row-level security policies on the pipeline tables call it
--                               as the querying role, so revoking it would break those policies.
--   trigger functions        -- triggers do not check EXECUTE when they fire.

REVOKE ALL ON FUNCTION public.get_monthly_report(DATE, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_dashboard_charts(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.upsert_daily_activity(UUID, DATE, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, TEXT, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bulk_insert_inventory(UUID, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_manual_inquiry(UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, UUID, UUID, INTEGER, NUMERIC, TEXT, TEXT, TEXT, DATE, DATE, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.next_document_number(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_pic_id(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_stock_for_spec(TEXT, TEXT) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.get_monthly_report(DATE, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_dashboard_charts(UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.upsert_daily_activity(UUID, DATE, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, TEXT, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.bulk_insert_inventory(UUID, JSONB) TO service_role;
GRANT EXECUTE ON FUNCTION public.create_manual_inquiry(UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, UUID, UUID, INTEGER, NUMERIC, TEXT, TEXT, TEXT, DATE, DATE, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.next_document_number(TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_pic_id(UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_stock_for_spec(TEXT, TEXT) TO service_role;

-- Views: the API reads them with the service role. Browser roles get nothing, and the views
-- now respect the caller's row-level security if a grant is ever added back.
REVOKE ALL ON public.customer_accounts_view FROM anon, authenticated;
REVOKE ALL ON public.contracts_view FROM anon, authenticated;
ALTER VIEW public.customer_accounts_view SET (security_invoker = true);
ALTER VIEW public.contracts_view SET (security_invoker = true);
GRANT SELECT ON public.customer_accounts_view TO service_role;
GRANT SELECT ON public.contracts_view TO service_role;

-- Stop the next new function from being exposed the same way. Functions created later by the
-- migration role are no longer executable by the browser roles unless a migration grants it.
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
