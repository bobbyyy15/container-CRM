import { supabase } from '../config/supabase'

/**
 * Saves small preferences (theme, currency, name) on the account's user_metadata.
 *
 * Writes go one at a time: two updates sent together (say, theme and currency
 * clicked in quick succession) can overwrite each other on the auth server, which
 * merges each one into the metadata it read before the other finished.
 */
let queue: Promise<unknown> = Promise.resolve()

export const saveAccountPref = (data: Record<string, unknown>) => {
  queue = queue.then(() => supabase.auth.updateUser({ data })).catch(() => {})
  return queue
}
