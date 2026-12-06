import { supabaseAdmin, supabaseDynamic } from '../config/supabase';
import type { Json, TablesUpdate } from '../types/database.types';
import { ImportRow } from '../schemas/import.schema';
import { formatPhoneNumber } from '../utils/formatters';
import { formatCountryAbbr, formatStateAbbr, formatCityTitleCase } from '../utils/places';
import {
  contactMatchKeys,
  historyEntries,
  ImportField,
  PlannedChange,
  planRowChanges,
  rowMatchKeys,
  UpdateMode,
  UpdateOutcome,
} from './import-modes.rules';

type RowOutcome = UpdateOutcome;

export type UpdateRowResult = {
  row: number;
  outcome: RowOutcome;
  company: string;
  detail: string;
  /** For import history only; not sent to the browser. */
  prospectId?: string | null;
};

const PAGE = 1000;
const CONCURRENCY = 6;

export const PROSPECT_SELECT = `id, pic_id, category, source_data, company_id, contact_id,
  companies(id, name, industry, address_street, address_city, address_state, address_country),
  contacts(id, first_name, last_name, phone_direct, phone_2, email_active, email_2)`;

/** What the sheet shows for a prospect, field by field, so a mode can compare against it. */
export const currentValues = (p: any): Partial<Record<ImportField, string>> => {
  const company = p.companies ?? {};
  const contact = p.contacts ?? {};
  const source = p.source_data ?? {};
  return {
    company: company.name ?? '',
    contact: `${contact.first_name ?? ''} ${contact.last_name ?? ''}`.trim(),
    phone: contact.phone_direct ?? '',
    phone2: contact.phone_2 ?? '',
    emailAddr: contact.email_active ?? '',
    email2: contact.email_2 ?? '',
    country: company.address_country ?? '',
    state: company.address_state ?? '',
    city: company.address_city ?? '',
    address: company.address_street ?? '',
    industry: company.industry ?? '',
    territory: source.service_locations ?? '',
    cat: p.category ?? '',
    sms: source.sms_deliverability ?? '',
    email: source.email_deliverability ?? '',
  };
};

export const FIELD_LABELS: Record<ImportField, string> = {
  company: 'Company', contact: 'Contact', phone: 'Phone', phone2: 'Phone 2', emailAddr: 'Email',
  email2: 'Email 2', country: 'Country', state: 'State', city: 'City', address: 'Address',
  industry: 'Industry', territory: 'Service locations', cat: 'Category', sms: 'SMS', email: 'Email deliverability',
};

/**
 * Writes one prospect's planned changes, the same way an edit in the sheet writes them:
 * company fields to the company, contact fields to the contact, the rest to the prospect.
 */
export const applyChanges = async (
  prospect: any,
  changes: PlannedChange[],
  actorId: string,
  eventType = 'prospect_import_updated',
) => {
  const company: TablesUpdate<'companies'> = {};
  const contact: TablesUpdate<'contacts'> = {};
  const prospectUpdate: TablesUpdate<'prospect_clients'> = {};
  const sourceData: { [key: string]: Json | undefined } = { ...(prospect.source_data ?? {}) };
  let sourceChanged = false;

  for (const { field, value } of changes) {
    switch (field) {
      case 'company': if (value) company.name = value; break;
      case 'industry': company.industry = value; break;
      case 'country': company.address_country = value ? formatCountryAbbr(value) : null; break;
      case 'state': company.address_state = value ? formatStateAbbr(value) : null; break;
      case 'city': company.address_city = value ? formatCityTitleCase(value) : null; break;
      case 'address': company.address_street = value; break;
      case 'contact': {
        const parts = (value ?? '').split(/\s+/).filter(Boolean);
        contact.first_name = parts[0] ?? '';
        contact.last_name = parts.slice(1).join(' ') || null;
        break;
      }
      case 'phone': contact.phone_direct = value ? formatPhoneNumber(value) : null; break;
      case 'phone2': contact.phone_2 = value ? formatPhoneNumber(value) : null; break;
      case 'emailAddr': contact.email_active = value; break;
      case 'email2': contact.email_2 = value; break;
      case 'cat':
        if (value) {
          prospectUpdate.category = value;
          prospectUpdate.lifecycle_status = value === 'Removed' ? 'removed' : 'active';
        }
        break;
      case 'territory': sourceData.service_locations = value; sourceChanged = true; break;
      case 'sms': sourceData.sms_deliverability = value; sourceChanged = true; break;
      case 'email': sourceData.email_deliverability = value; sourceChanged = true; break;
    }
  }
  if (sourceChanged) prospectUpdate.source_data = sourceData;

  if (Object.keys(company).length && prospect.company_id) {
    const { error } = await supabaseAdmin.from('companies').update(company).eq('id', prospect.company_id);
    if (error) throw error;
  }
  if (Object.keys(contact).length && prospect.contact_id) {
    const { error } = await supabaseAdmin.from('contacts').update(contact).eq('id', prospect.contact_id);
    if (error) throw error;
  }
  if (Object.keys(prospectUpdate).length) {
    const { error } = await supabaseAdmin.from('prospect_clients').update(prospectUpdate).eq('id', prospect.id);
    if (error) throw error;
  }

  await supabaseAdmin.from('domain_events').insert({
    entity_type: 'prospect',
    entity_id: prospect.id,
    event_type: eventType,
    actor_id: actorId,
    payload: { changes: changes.map(({ field, value, previous }) => ({ field, value, previous })) },
  });
};

export class ImportModesService {
  /**
   * Applies a sheet to prospects that already exist, under one of the update modes.
   * Rows are matched within the PIC the import would file them under: the sheet's PIC
   * column when it names an active PIC (admins only), otherwise the caller's own.
   */
  static async applyToExisting(
    rows: ImportRow[],
    mode: UpdateMode,
    actor: { userId: string; picId: string | null; isAdmin: boolean },
    rowOffset = 0,
    history: { batchId: string; filename?: string } | null = null,
  ) {
    if (!actor.picId) {
      throw new Error('Your account is not linked to an active PIC, so there are no prospects of yours to update. Ask an admin to link your profile to a PIC first.');
    }

    // Which PIC each row belongs to. Only an admin may reach into another PIC's list.
    const picByName = new Map<string, string>();
    if (actor.isAdmin) {
      const { data: pics, error } = await supabaseAdmin.from('pics').select('id, name').eq('status', 'active');
      if (error) throw error;
      for (const pic of pics ?? []) picByName.set(String(pic.name).trim().toLowerCase(), pic.id);
    }
    const rowPic = rows.map(row => picByName.get(String(row.pic ?? '').trim().toLowerCase()) ?? actor.picId!);
    const pics = [...new Set(rowPic)];

    // Every active prospect in those lists, indexed by its contact's emails and phones.
    const prospects = new Map<string, any>();
    const index = new Map<string, Set<string>>();
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await supabaseAdmin
        .from('prospect_clients')
        .select(PROSPECT_SELECT)
        .in('pic_id', pics)
        .eq('lifecycle_status', 'active')
        .order('id')
        .range(from, from + PAGE - 1);
      if (error) throw error;
      for (const p of data ?? []) {
        prospects.set(p.id, p);
        for (const key of contactMatchKeys(p.contacts as any)) {
          const indexKey = `${p.pic_id}|${key}`;
          if (!index.has(indexKey)) index.set(indexKey, new Set());
          index.get(indexKey)!.add(p.id);
        }
      }
      if (!data || data.length < PAGE) break;
    }

    const results: UpdateRowResult[] = rows.map((row, i) => ({
      row: rowOffset + i + 1,
      outcome: 'skipped',
      company: String(row.company_name ?? ''),
      detail: '',
    }));

    // Match first, so two rows that point at the same prospect are caught before anything is written.
    const plans: { i: number; prospect: any; changes: PlannedChange[] }[] = [];
    const claimed = new Map<string, number>();
    rows.forEach((row, i) => {
      const keys = rowMatchKeys(row as Record<string, unknown>);
      if (keys.size === 0) {
        results[i].detail = 'No email or phone to match on';
        return;
      }
      const matches = new Set<string>();
      for (const key of keys) for (const id of index.get(`${rowPic[i]}|${key}`) ?? []) matches.add(id);

      if (matches.size === 0) {
        results[i].outcome = 'unmatched';
        results[i].detail = 'No prospect in this list has that email or phone';
        return;
      }
      if (matches.size > 1) {
        results[i].outcome = 'conflict';
        results[i].detail = `Email or phone matches ${matches.size} prospects; edit them in the sheet instead`;
        return;
      }
      const prospectId = [...matches][0];
      const prospect = prospects.get(prospectId);
      results[i].prospectId = prospectId;
      results[i].company = prospect.companies?.name ?? results[i].company;
      if (claimed.has(prospectId)) {
        results[i].outcome = 'conflict';
        results[i].detail = `Same prospect as sheet row ${results[claimed.get(prospectId)!].row}; only the first is applied`;
        return;
      }
      claimed.set(prospectId, i);

      const { changes, ignored } = planRowChanges(row as Record<string, unknown>, currentValues(prospect), mode);
      const ignoredNote = ignored.length
        ? ` Ignored: ${ignored.map(item => `${FIELD_LABELS[item.field]} "${item.value}" (${item.reason})`).join('; ')}.`
        : '';
      if (changes.length === 0) {
        results[i].outcome = 'unchanged';
        results[i].detail = `Already up to date.${ignoredNote}`;
        return;
      }
      results[i].detail = `${changes.map(change => FIELD_LABELS[change.field]).join(', ')}.${ignoredNote}`;
      plans.push({ i, prospect, changes });
    });

    for (let start = 0; start < plans.length; start += CONCURRENCY) {
      await Promise.all(plans.slice(start, start + CONCURRENCY).map(async ({ i, prospect, changes }) => {
        try {
          await applyChanges(prospect, changes, actor.userId);
          results[i].outcome = 'updated';
        } catch (error: any) {
          results[i].outcome = 'error';
          results[i].detail = String(error?.message ?? 'Could not save this row');
        }
      }));
    }

    // Record the chunk in import history. The changes are already saved, so a failure here
    // is reported alongside the result instead of failing the import.
    let historyError: string | undefined;
    if (history) {
      const entries = historyEntries(results, rows as Record<string, unknown>[]);
      // supabaseDynamic until migration 075 is applied and the types are regenerated;
      // then switch back to supabaseAdmin so the arguments are checked.
      const { error } = await supabaseDynamic.rpc('record_prospect_update_batch', {
        p_batch_id: history.batchId,
        p_actor_id: actor.userId,
        p_mode: mode,
        p_filename: history.filename ?? null,
        p_rows: entries.rows,
        p_counts: entries.counts,
      });
      if (error) historyError = `The changes were saved, but import history could not record them: ${error.message}`;
    }

    const count = (outcome: RowOutcome) => results.filter(r => r.outcome === outcome).length;
    return {
      mode,
      batchId: history?.batchId,
      historyError,
      totalCount: rows.length,
      updatedCount: count('updated'),
      unchangedCount: count('unchanged'),
      unmatchedCount: count('unmatched'),
      conflictCount: count('conflict'),
      skippedCount: count('skipped'),
      errorCount: count('error'),
      // Every row except the ones left as they were, so the dialog can list what happened.
      rows: results.filter(r => r.outcome !== 'unchanged').map(({ prospectId: _prospectId, ...rest }) => rest),
    };
  }
}
