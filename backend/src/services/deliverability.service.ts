import { supabaseAdmin } from '../config/supabase';
import type { Json } from '../types/database.types';
import { LeadService } from './lead.service';
import { findOutcome, matchKeys, parseValues, type DeliverabilityOutcome } from './deliverability.rules';

export type DeliverabilityActor = { userId: string; role?: string | null; picId?: string | null };

export type DeliverabilityResultRow = {
  raw_value: string;
  identity_type: 'phone' | 'email';
  company_name: string | null;
  contact_name: string | null;
  /** removed: newly suppressed; already_removed; updated: deliverability set; unmatched. */
  action: 'removed' | 'already_removed' | 'updated' | 'unmatched';
  detail: string;
};

const fullName = (c: any) => [c?.first_name, c?.last_name].filter(Boolean).join(' ') || null;

export class DeliverabilityError extends Error {
  constructor(message: string) { super(message); this.name = 'DeliverabilityError'; }
}

export const DeliverabilityService = {
  /**
   * Applies one outcome to every pasted value. Removal outcomes go through the shared
   * suppression list, exactly as before. Channel outcomes update the matching Prospect
   * Clients' SMS or email deliverability -- a sales manager's own prospects only, an
   * admin's anyone's -- and record a domain event per prospect changed.
   */
  async apply(outcomeKey: string, text: string, actor: DeliverabilityActor): Promise<DeliverabilityResultRow[]> {
    const outcome = findOutcome(outcomeKey);
    if (!outcome) throw new DeliverabilityError('Unknown deliverability outcome.');
    const values = parseValues(text);
    if (values.length === 0) throw new DeliverabilityError('Paste at least one phone number or email.');

    if (outcome.effect.kind === 'remove') return removeAll(outcome, values, actor);
    return updateProspects(outcome, values, actor);
  },
};

const removeAll = async (outcome: DeliverabilityOutcome, values: string[], actor: DeliverabilityActor) => {
  const rows = await LeadService.bulkAddRemovedEntries(values.join('\n'), `Deliverability: ${outcome.label}`, actor.userId);
  return (rows as any[]).map((r): DeliverabilityResultRow => ({
    raw_value: r.raw_value,
    identity_type: r.identity_type === 'email' ? 'email' : 'phone',
    company_name: r.company_name ?? null,
    contact_name: r.contact_name ?? null,
    action: r.was_new ? 'removed' : 'already_removed',
    detail: r.was_new ? 'Added to the Removed list' : 'Already suppressed',
  }));
};

const updateProspects = async (outcome: DeliverabilityOutcome, values: string[], actor: DeliverabilityActor) => {
  const effect = outcome.effect as Exclude<DeliverabilityOutcome['effect'], { kind: 'remove' }>;
  const isAdmin = actor.role === 'admin';
  if (!isAdmin && !actor.picId) throw new DeliverabilityError('You need a PIC identity to update deliverability.');

  const keysByValue = new Map(values.map(v => [v, matchKeys(v, outcome.channel)]));
  const allKeys = [...new Set([...keysByValue.values()].flat())];
  const [colA, colB] = outcome.channel === 'phone'
    ? ['phone_direct_normalized', 'phone_2_normalized']
    : ['email_active_normalized', 'email_2_normalized'];

  // Contacts whose phone or email matches any pasted value, in chunks to keep URLs short.
  const contacts: any[] = [];
  for (let i = 0; i < allKeys.length; i += 200) {
    const chunk = allKeys.slice(i, i + 200).map(k => `"${k}"`).join(',');
    const { data, error } = await supabaseAdmin
      .from('contacts')
      .select(`id, first_name, last_name, ${colA}, ${colB}`)
      .or(`${colA}.in.(${chunk}),${colB}.in.(${chunk})`);
    if (error) throw error;
    contacts.push(...(data ?? []));
  }

  const contactIds = [...new Set(contacts.map(c => c.id))];
  const prospects: any[] = [];
  for (let i = 0; i < contactIds.length; i += 200) {
    let query = supabaseAdmin
      .from('prospect_clients')
      .select('id, contact_id, source_data, companies(name)')
      .in('contact_id', contactIds.slice(i, i + 200));
    if (!isAdmin) query = query.eq('pic_id', actor.picId!);
    const { data, error } = await query;
    if (error) throw error;
    prospects.push(...(data ?? []));
  }

  const sourceKey = effect.kind === 'sms' ? 'sms_deliverability' : 'email_deliverability';
  const updatedIds = new Set<string>();
  for (const prospect of prospects) {
    const sourceData: Json = { ...((prospect.source_data as Record<string, Json | undefined>) ?? {}), [sourceKey]: effect.value };
    const { error } = await supabaseAdmin.from('prospect_clients').update({ source_data: sourceData }).eq('id', prospect.id);
    if (error) throw error;
    updatedIds.add(prospect.id);
  }

  if (updatedIds.size > 0) {
    const { error } = await supabaseAdmin.from('domain_events').insert([...updatedIds].map(id => ({
      entity_type: 'prospect',
      entity_id: id,
      event_type: 'deliverability_outcome',
      actor_id: actor.userId,
      payload: { outcome: outcome.key, field: sourceKey, value: effect.value },
    })));
    if (error) throw error;
  }

  return values.map((raw): DeliverabilityResultRow => {
    const keys = new Set(keysByValue.get(raw) ?? []);
    const matchedContacts = contacts.filter(c => keys.has(c[colA]) || keys.has(c[colB]));
    const matchedProspects = prospects.filter(p => matchedContacts.some(c => c.id === p.contact_id));
    const first = matchedProspects[0];
    const contact = matchedContacts.find(c => c.id === first?.contact_id) ?? matchedContacts[0];
    return {
      raw_value: raw,
      identity_type: outcome.channel,
      company_name: first?.companies?.name ?? null,
      contact_name: fullName(contact),
      action: matchedProspects.length > 0 ? 'updated' : 'unmatched',
      detail: matchedProspects.length > 0
        ? `${effect.kind === 'sms' ? 'SMS' : 'Email'} deliverability set to ${effect.value}${matchedProspects.length > 1 ? ` on ${matchedProspects.length} prospects` : ''}`
        : keys.size === 0
          ? `Not a valid ${outcome.channel === 'phone' ? 'phone number' : 'email'}`
          : isAdmin ? 'No prospect has this value' : 'None of your prospects has this value',
    };
  });
};
