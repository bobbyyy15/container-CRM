import { google, type sheets_v4 } from 'googleapis';
import { getGoogleOAuthConfig } from '../config/env';
import { supabaseAdmin } from '../config/supabase';

/** A Sheets API client acting as the user, from the Google account they connected. */
export const sheetsClientFor = async (actorId: string): Promise<sheets_v4.Sheets> => {
  const googleConfig = getGoogleOAuthConfig();
  const { data: credential, error } = await supabaseAdmin
    .from('google_oauth_credentials')
    .select('refresh_token')
    .eq('user_id', actorId)
    .maybeSingle();
  if (error || !credential) {
    throw new Error('Connect a Google account in System Settings before linking a Google Sheet.');
  }
  const auth = new google.auth.OAuth2(googleConfig.clientId, googleConfig.clientSecret, googleConfig.redirectUri);
  auth.setCredentials({ refresh_token: credential.refresh_token });
  return google.sheets({ version: 'v4', auth });
};

/**
 * Turns a Google API failure into a message a user can act on. Accounts connected before
 * Sheets support existed have no Drive scope until they reconnect; a sheet that was
 * deleted or moved out of reach answers 404.
 */
export const googleSheetsError = (err: any, action: string): Error => {
  const reason = err?.response?.data?.error;
  const message = String(err?.message ?? '');
  if (
    err?.code === 401 || reason === 'invalid_scope' || reason === 'insufficient_scope' ||
    message.includes('insufficient authentication scopes') || message.includes('invalid_grant')
  ) {
    return new Error('Your Google connection does not include Sheets access yet. Go to System Settings, disconnect Google, and reconnect to grant it.');
  }
  if (err?.code === 404) {
    return new Error('The linked Google Sheet could not be found. It may have been deleted. Unlink it and link again to start a new one.');
  }
  if (err?.code === 403) {
    return new Error('Google refused access to the linked sheet. Only the person who linked it can sync it.');
  }
  return new Error(`${action} failed: ${message || 'unknown error'}`);
};
