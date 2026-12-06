import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env } from './env';
import type { Database } from '../types/database.types';

// We use the service key in the backend to bypass RLS when necessary (like writing audit logs)
// or we can instantiate a user-scoped client if we pass the JWT.
export const supabaseAdmin = createClient<Database>(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
  },
});

/**
 * The same client without table types, for the few helpers that pick a table or function
 * name at run time (generic delete, catalog usage counts, analytics cohorts), which the
 * typed client cannot check. Use `supabaseAdmin` everywhere else.
 */
export const supabaseDynamic = supabaseAdmin as unknown as SupabaseClient;
