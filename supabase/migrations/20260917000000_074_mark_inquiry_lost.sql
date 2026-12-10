-- Exported from the hosted database's migration history (supabase_migrations.schema_migrations)
-- on 2026-12-10. This migration was applied to production but its file was never committed.

-- Migration 074: a way to mark an inquiry Lost.
--
-- 'Lost' has been a valid inquiry status since migration 037, and the Monthly Report and
-- dashboard already count lost inquiries and group them by reason -- but nothing ever
-- wrote the status, so those figures could only ever be zero. This adds the write path:
-- an open inquiry is closed as Lost with a required reason, which lands in
-- rejection_reason where the loss-reason reports already read it.
--
-- Any quotation still open on the inquiry is closed as Rejected in the same transaction,
-- so a lost deal does not linger as a live quote.
--
-- Ownership (admin: any; otherwise the caller's own PIC) is checked by the API before this
-- runs, the same as every other pipeline action.

CREATE OR REPLACE FUNCTION public.mark_inquiry_lost(
    p_inquiry_id UUID,
    p_actor_id UUID,
    p_reason TEXT
)
RETURNS SETOF public.inquiries
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
    v_inquiry public.inquiries%ROWTYPE;
    v_closed_quotes INTEGER;
BEGIN
    IF NULLIF(btrim(p_reason), '') IS NULL THEN
        RAISE EXCEPTION 'A reason is required to mark an inquiry lost' USING ERRCODE = 'P0001';
    END IF;

    SELECT * INTO v_inquiry FROM public.inquiries WHERE id = p_inquiry_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Inquiry not found' USING ERRCODE = 'P0002';
    END IF;

    IF v_inquiry.status IN ('Converted to Sale', 'Removed', 'Lost') THEN
        RAISE EXCEPTION 'This inquiry is already %, so it cannot be marked lost', v_inquiry.status
            USING ERRCODE = 'P0001';
    END IF;

    UPDATE public.quotations
    SET status = 'Rejected', updated_at = NOW()
    WHERE inquiry_id = p_inquiry_id
      AND status IN ('Draft', 'Sent', 'Viewed', 'Accepted');
    GET DIAGNOSTICS v_closed_quotes = ROW_COUNT;

    UPDATE public.inquiries
    SET status = 'Lost',
        rejection_reason = btrim(p_reason),
        updated_at = NOW()
    WHERE id = p_inquiry_id
    RETURNING * INTO v_inquiry;

    INSERT INTO public.domain_events (entity_type, entity_id, event_type, actor_id, payload)
    VALUES ('inquiry', v_inquiry.id, 'inquiry_lost', p_actor_id,
            jsonb_build_object('reason', v_inquiry.rejection_reason, 'quotations_closed', v_closed_quotes));

    RETURN NEXT v_inquiry;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_inquiry_lost(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.mark_inquiry_lost(UUID, UUID, TEXT) TO service_role;
