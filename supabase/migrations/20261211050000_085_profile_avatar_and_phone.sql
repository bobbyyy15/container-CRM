-- 085: profile pictures and a work phone on Account Settings.
--
-- avatar_path is the picture's path inside the public "avatars" bucket, always
-- "<user id>/<file name>". The app builds the public URL from it. Storing the path
-- rather than a URL means nobody can point their avatar at an outside address that
-- would load for every teammate who sees it.
--
-- Each user may write only inside their own folder of the bucket. The bucket is public
-- for reading, so a picture shows anywhere in the app without signed URLs; the paths
-- carry a random user id and a timestamped file name.

ALTER TABLE public.profiles
    ADD COLUMN avatar_path TEXT,
    ADD COLUMN phone       TEXT;

ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_avatar_path_own_folder
        CHECK (avatar_path IS NULL OR avatar_path ~ ('^' || id::text || '/[A-Za-z0-9._-]{1,80}$')),
    ADD CONSTRAINT profiles_phone_length
        CHECK (phone IS NULL OR char_length(phone) <= 32);

-- profiles uses column-level grants (see docs/ACCOUNT_MODULE.md §6): users may read
-- their row and change only these columns. Role, status, email and username stay
-- admin-only.
GRANT SELECT (avatar_path, phone) ON public.profiles TO authenticated;
GRANT UPDATE (avatar_path, phone) ON public.profiles TO authenticated;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('avatars', 'avatars', true, 2097152, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "avatars: read own folder"
    ON storage.objects FOR SELECT TO authenticated
    USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "avatars: upload to own folder"
    ON storage.objects FOR INSERT TO authenticated
    WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "avatars: replace in own folder"
    ON storage.objects FOR UPDATE TO authenticated
    USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text)
    WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "avatars: delete from own folder"
    ON storage.objects FOR DELETE TO authenticated
    USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);
