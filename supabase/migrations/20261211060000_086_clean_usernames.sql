-- 086: usernames that work as a sign-in shortcut.
--
-- Usernames are now set by admins on the Users page and checked by the server
-- (backend/src/utils/usernames.ts): 3-32 characters, lowercase letters, numbers,
-- dots, dashes and underscores, starting with a letter or number, never an @.
--
-- 1. New accounts: the username taken from the email address is cleaned to that
--    shape (denrei+test@x.com becomes "denreitest"), so invited people can sign in
--    with it straight away. Everything else handle_new_user does is unchanged.
-- 2. Two usernames that differ only in capitals can no longer exist, since sign-in
--    ignores case. Existing data has no such pair.
--
-- Existing usernames are left as they are; an admin can change any that don't fit.

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  _username TEXT;
  _full_name TEXT;
  _profile_id UUID;
BEGIN
  IF NEW.raw_user_meta_data IS NOT NULL THEN
    _username := NEW.raw_user_meta_data->>'username';
    _full_name := NEW.raw_user_meta_data->>'full_name';
  END IF;

  IF _username IS NULL OR _username = '' THEN
    _username := split_part(NEW.email, '@', 1);
  END IF;

  -- Clean to the username rules: lowercase, allowed characters only, starts with a
  -- letter or number, at most 28 characters (room for the clash suffix below).
  _username := regexp_replace(lower(_username), '[^a-z0-9._-]', '', 'g');
  _username := regexp_replace(_username, '^[^a-z0-9]+', '');
  _username := left(_username, 28);
  IF length(_username) < 3 THEN
    _username := 'user' || substr(md5(random()::text), 1, 4);
  END IF;

  BEGIN
      INSERT INTO public.profiles (id, email, username, full_name)
      VALUES (NEW.id, NEW.email, _username, _full_name)
      RETURNING id INTO _profile_id;
  EXCEPTION WHEN unique_violation THEN
      INSERT INTO public.profiles (id, email, username, full_name)
      VALUES (NEW.id, NEW.email, _username || '_' || substr(md5(random()::text), 1, 3), _full_name)
      RETURNING id INTO _profile_id;
  END;

  -- Automatically create a PIC identity for the user so they can own pipeline data immediately.
  IF _profile_id IS NOT NULL THEN
      INSERT INTO public.pics (profile_id, name, status)
      VALUES (
          _profile_id,
          COALESCE(NULLIF(btrim(_full_name), ''), NULLIF(btrim(_username), ''), split_part(NEW.email, '@', 1)),
          'active'
      )
      ON CONFLICT DO NOTHING;
  END IF;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE WARNING 'Failed to create profile/PIC for user %: %', NEW.id, SQLERRM;
    RETURN NEW;
END;
$function$;

CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_lower_key ON public.profiles (lower(username));
