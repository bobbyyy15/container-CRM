-- 083: let an admin give a user access to another PIC's records.
--
-- A sales manager normally sees only the records stamped with their own PIC. A grant
-- lets them also open one other PIC's Prospects and Warm leads, to cover for someone
-- on leave or to help with their list. The grantee keeps their own PIC, so anything
-- they create, and every sale they close, still counts as theirs.
--
--   can_edit = false  view only
--   can_edit = true   view and work the records (edit cells, move to warm leads,
--                     remove, create an inquiry). Deleting and handing records to
--                     someone else stay with the owner and admins.
--   expires_at        optional end date; NULL means until an admin removes it.
--
-- A grant on a PIC that is no longer active (for example after Transfer PIC merged it
-- away) is ignored. The server reads this table with the service role; nothing is
-- exposed to the anon or authenticated roles.

CREATE TABLE public.pic_access_grants (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    grantee_profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    pic_id             UUID NOT NULL REFERENCES public.pics(id) ON DELETE CASCADE,
    can_edit           BOOLEAN NOT NULL DEFAULT false,
    expires_at         TIMESTAMPTZ,
    granted_by         UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT pic_access_grants_one_per_pair UNIQUE (grantee_profile_id, pic_id)
);

CREATE INDEX pic_access_grants_pic_id_idx ON public.pic_access_grants (pic_id);
CREATE INDEX pic_access_grants_granted_by_idx ON public.pic_access_grants (granted_by);

ALTER TABLE public.pic_access_grants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.pic_access_grants FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.pic_access_grants TO service_role;

NOTIFY pgrst, 'reload schema';
