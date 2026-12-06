import { supabaseAdmin } from '../config/supabase';

/**
 * In-app notifications for hand-offs between roles.
 *
 * Until now only inquiry tickets notified anyone (written inside the SQL functions). The
 * other hand-offs -- a sale Operations has to set up, a contract or pickup someone else
 * moved on a salesperson's deal -- happen in API handlers, which know who acted, so they
 * are written here. Nobody is notified about their own action.
 *
 * A notification is a courtesy, never part of the action: a failure here is logged and
 * swallowed, so it can never undo or fail a sale or contract that already committed.
 */

export type NotificationInput = {
  type: string;
  title: string;
  message: string;
  entityType: 'inquiry' | 'quotation' | 'sale' | 'contract';
  entityId: string;
};

const insertFor = async (profileIds: (string | null | undefined)[], actorProfileId: string | null | undefined, input: NotificationInput) => {
  const recipients = [...new Set(profileIds.filter((id): id is string => Boolean(id) && id !== actorProfileId))];
  if (recipients.length === 0) return;
  const { error } = await supabaseAdmin.from('notifications').insert(recipients.map(profile_id => ({
    profile_id,
    type: input.type,
    title: input.title,
    message: input.message,
    entity_type: input.entityType,
    entity_id: input.entityId,
  })));
  if (error) throw error;
};

const safely = async (label: string, work: () => Promise<void>) => {
  try {
    await work();
  } catch (error: any) {
    console.error(`[notify] ${label} failed:`, error?.message ?? error);
  }
};

export const NotifyService = {
  /** Every active user with `role`, except the actor. */
  async role(role: 'operations' | 'procurement' | 'admin', actorProfileId: string | null | undefined, input: NotificationInput) {
    await safely(`${input.type} -> ${role}`, async () => {
      const { data, error } = await supabaseAdmin.from('profiles').select('id').eq('role', role).eq('status', 'active');
      if (error) throw error;
      await insertFor((data ?? []).map(p => p.id), actorProfileId, input);
    });
  },

  /** The user behind a PIC (pics.profile_id), unless they are the actor. */
  async picOwner(picId: string | null | undefined, actorProfileId: string | null | undefined, input: NotificationInput) {
    if (!picId) return;
    await safely(`${input.type} -> pic owner`, async () => {
      const { data, error } = await supabaseAdmin.from('pics').select('profile_id').eq('id', picId).maybeSingle();
      if (error) throw error;
      await insertFor([data?.profile_id], actorProfileId, input);
    });
  },

  /** A specific user, unless they are the actor. */
  async profile(profileId: string | null | undefined, actorProfileId: string | null | undefined, input: NotificationInput) {
    await safely(`${input.type} -> profile`, () => insertFor([profileId], actorProfileId, input));
  },
};

/** A short, human reference for a sale: its invoice or release number, else its id. */
export const saleRef = (sale: { invoice_number?: string | null; sale_number?: string | null; id: string }) =>
  sale.invoice_number || sale.sale_number || `SAL-${sale.id.slice(0, 8).toUpperCase()}`;
