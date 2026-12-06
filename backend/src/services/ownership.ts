import { supabaseAdmin } from '../config/supabase';

/**
 * Record ownership for pipeline actions.
 *
 * The backend talks to Supabase with the service role, so RLS does not stand between a
 * request and a row: a handler that checks only the caller's role lets a Sales Manager act
 * on another PIC's record just by sending its id. List endpoints were already PIC-scoped;
 * this is the matching check for the actions that take an id.
 *
 * Admins may act on any record. Everyone else may act only on records stamped with their
 * own PIC -- and a caller with no PIC identity owns nothing.
 */

export type OwnershipActor = { role?: string | null; picId?: string | null };

export class OwnershipError extends Error {
  constructor(message: string, public status: 403 | 404) {
    super(message);
    this.name = 'OwnershipError';
  }
}

/** The pure rule, kept separate so it can be tested without a database. */
export const ownsRecord = (actor: OwnershipActor, rowPicId: string | null | undefined): boolean => {
  if (actor.role === 'admin') return true;
  return Boolean(actor.picId) && rowPicId === actor.picId;
};

export type OwnedTable = 'prospect_clients' | 'warm_leads' | 'inquiries' | 'quotations';

/** The table behind each stage name the remove endpoint accepts. */
export const STAGE_TABLES: Record<'prospect' | 'warm_lead' | 'inquiry' | 'quotation', OwnedTable> = {
  prospect: 'prospect_clients',
  warm_lead: 'warm_leads',
  inquiry: 'inquiries',
  quotation: 'quotations',
};

/** How each stage is named in an error message. */
export const STAGE_LABELS: Record<keyof typeof STAGE_TABLES, string> = {
  prospect: 'Prospect',
  warm_lead: 'Warm Lead',
  inquiry: 'Inquiry',
  quotation: 'Quotation',
};

/**
 * Throws OwnershipError (404 when the record does not exist, 403 when it belongs to
 * another PIC) unless the actor may act on the record.
 */
export const assertOwnsRecord = async (
  table: OwnedTable,
  id: string,
  actor: OwnershipActor,
  label: string,
): Promise<void> => {
  const { data, error } = await supabaseAdmin
    .from(table)
    .select('pic_id')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new OwnershipError(`${label} not found.`, 404);
  if (!ownsRecord(actor, (data as { pic_id: string | null }).pic_id)) {
    throw new OwnershipError(`You can only act on ${label} records owned by your own PIC.`, 403);
  }
};

/** The status an error should be answered with: the ownership status, or the fallback. */
export const statusFor = (error: unknown, fallback = 400): number =>
  error instanceof OwnershipError ? error.status : fallback;
