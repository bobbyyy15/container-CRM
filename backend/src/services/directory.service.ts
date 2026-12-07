import { supabaseAdmin } from '../config/supabase';
import type { TablesUpdate } from '../types/database.types';
import { formatPhoneNumber } from '../utils/formatters';
import { formatCityTitleCase, formatCountryAbbr, formatStateAbbr } from '../utils/places';
import { OwnershipError } from './ownership';

/**
 * The Companies and Contacts screens (migration 077).
 *
 * A company is shared between PICs. An admin sees and edits every company and contact. A
 * sales manager sees only the companies and contacts their PIC works, and only their own
 * PIC's pipeline records inside a company. They may edit a company, and its contacts,
 * only when their PIC owns the company's account.
 */

export type DirectoryActor = { picId: string | null; isAdmin: boolean };

const notFound = (what: string) => new OwnershipError(`${what} not found.`, 404);

const isVisibleCompany = async (actor: DirectoryActor, companyId: string) => {
  if (actor.isAdmin) return true;
  if (!actor.picId) return false;
  const { data, error } = await supabaseAdmin
    .rpc('company_ids_for_pic', { p_pic_id: actor.picId })
    .eq('company_id', companyId)
    .limit(1);
  if (error) throw error;
  return ((data as unknown[] | null) ?? []).length > 0;
};

/** Every company a contact is tied to, by any link: membership or a pipeline record. */
/** Every company each contact is linked to, through a direct link or any pipeline record. */
const companiesOfContacts = async (contactIds: string[]) => {
  const byContact = new Map<string, Set<string>>(contactIds.map(id => [id, new Set<string>()]));
  if (!contactIds.length) return byContact;
  const queries = await Promise.all([
    supabaseAdmin.from('company_contacts').select('contact_id, company_id').in('contact_id', contactIds),
    supabaseAdmin.from('prospect_clients').select('contact_id, company_id').in('contact_id', contactIds),
    supabaseAdmin.from('warm_leads').select('contact_id, company_id').in('contact_id', contactIds),
    supabaseAdmin.from('inquiries').select('contact_id, company_id').in('contact_id', contactIds),
    supabaseAdmin.from('quotations').select('contact_id, company_id').in('contact_id', contactIds),
    supabaseAdmin.from('customer_accounts').select('contact_id, company_id').in('contact_id', contactIds),
  ]);
  for (const { data, error } of queries) {
    if (error) throw error;
    for (const row of data ?? []) {
      if (row.contact_id && row.company_id) byContact.get(row.contact_id)?.add(row.company_id);
    }
  }
  return byContact;
};

const companiesOfContact = async (contactId: string) =>
  [...((await companiesOfContacts([contactId])).get(contactId) ?? [])];

/** The companies among `companyIds` whose account the caller's PIC owns. */
const ownedCompanies = async (actor: DirectoryActor, companyIds: string[]) => {
  if (!companyIds.length || !actor.picId) return new Set<string>();
  const { data, error } = await supabaseAdmin
    .from('companies').select('id').in('id', companyIds).eq('account_owner_pic_id', actor.picId);
  if (error) throw error;
  return new Set((data ?? []).map(row => row.id));
};

const blankToNull = (value: string | undefined) => (value === undefined ? undefined : value.trim() || null);

export class DirectoryService {
  static async listCompanies(actor: DirectoryActor, search: string, limit: number, offset: number) {
    const { data, error } = await supabaseAdmin.rpc('list_companies_for_actor', {
      p_pic_id: actor.picId, p_is_admin: actor.isAdmin, p_search: search || null, p_limit: limit, p_offset: offset,
    });
    if (error) throw error;
    return data;
  }

  static async listContacts(actor: DirectoryActor, search: string, limit: number, offset: number) {
    const { data, error } = await supabaseAdmin.rpc('list_contacts_for_actor', {
      p_pic_id: actor.picId, p_is_admin: actor.isAdmin, p_search: search || null, p_limit: limit, p_offset: offset,
    });
    if (error) throw error;
    const page = data as unknown as { total: number; rows: { id: string }[] };
    // can_edit uses the same rule as updateContact, so the screen only offers Edit when a
    // save would be allowed.
    if (actor.isAdmin) return { ...page, rows: page.rows.map(row => ({ ...row, can_edit: true })) };
    const links = await companiesOfContacts(page.rows.map(row => row.id));
    const owned = await ownedCompanies(actor, [...new Set([...links.values()].flatMap(ids => [...ids]))]);
    return {
      ...page,
      rows: page.rows.map(row => ({ ...row, can_edit: [...(links.get(row.id) ?? [])].some(id => owned.has(id)) })),
    };
  }

  /** One company with its contacts and the pipeline records the caller may see. */
  static async getCompany(actor: DirectoryActor, companyId: string) {
    // A company the caller cannot see answers 404, so its existence is not revealed.
    if (!(await isVisibleCompany(actor, companyId))) throw notFound('Company');

    const { data: company, error } = await supabaseAdmin
      .from('companies')
      .select('id, name, industry, address_street, address_city, address_state, address_country, address_postal_code, account_owner_pic_id, account_claimed_at, pics:account_owner_pic_id(name)')
      .eq('id', companyId)
      .maybeSingle();
    if (error) throw error;
    if (!company) throw notFound('Company');

    const ownsAccount = Boolean(actor.picId) && company.account_owner_pic_id === actor.picId;
    // Records: always scoped to the caller's PIC unless admin, even for the account owner.
    const scoped = <T extends { eq: (column: string, value: string) => T }>(query: T, column = 'pic_id') =>
      actor.isAdmin ? query : query.eq(column, actor.picId!);

    const contactSelect = 'id, first_name, last_name, email_active, email_2, phone_direct, phone_2';
    const [prospects, warmLeads, inquiries, quotations, sales, accounts, members] = await Promise.all([
      scoped(supabaseAdmin.from('prospect_clients').select(`id, category, lifecycle_status, created_at, pic_id, pics(name), contacts(${contactSelect})`).eq('company_id', companyId)),
      scoped(supabaseAdmin.from('warm_leads').select(`id, status, created_at, pic_id, pics(name), contacts(${contactSelect})`).eq('company_id', companyId)),
      scoped(supabaseAdmin.from('inquiries').select(`id, status, quantity, created_at, pic_id, pics(name), contacts(${contactSelect})`).eq('company_id', companyId)),
      scoped(supabaseAdmin.from('quotations').select(`id, status, total_amount, created_at, pic_id, pics(name), contacts(${contactSelect})`).eq('company_id', companyId)),
      scoped(supabaseAdmin.from('sales').select('id, sale_number, status, revenue, total_units, sale_date, pic_id, pics(name)').eq('company_id', companyId)),
      scoped(supabaseAdmin.from('customer_accounts').select(`id, client_code, first_transaction_date, owner_pic_id, contacts(${contactSelect})`).eq('company_id', companyId), 'owner_pic_id'),
      // Contacts listed on the company itself: the admin and the account owner see them all.
      actor.isAdmin || ownsAccount
        ? supabaseAdmin.from('company_contacts').select(`is_primary, role_title, contacts(${contactSelect})`).eq('company_id', companyId)
        : Promise.resolve({ data: [], error: null }),
    ]);
    for (const result of [prospects, warmLeads, inquiries, quotations, sales, accounts, members]) {
      if (result.error) throw result.error;
    }

    const contacts = new Map<string, any>();
    const addContact = (contact: any) => { if (contact?.id && !contacts.has(contact.id)) contacts.set(contact.id, contact); };
    for (const row of (members.data ?? []) as any[]) addContact(row.contacts);
    for (const list of [prospects, warmLeads, inquiries, quotations, accounts]) {
      for (const row of (list.data ?? []) as any[]) addContact(row.contacts);
    }
    // The account owner also sees contacts on other PICs' records of this company (an
    // admin's queries above already cover every record).
    if (ownsAccount && !actor.isAdmin) {
      for (const table of ['prospect_clients', 'warm_leads', 'inquiries', 'quotations', 'customer_accounts'] as const) {
        const { data, error: listError } = await supabaseAdmin.from(table).select(`contacts(${contactSelect})`).eq('company_id', companyId);
        if (listError) throw listError;
        for (const row of (data ?? []) as any[]) addContact(row.contacts);
      }
    }

    const strip = (rows: any[] | null) => (rows ?? []).map(({ contacts: contact, pics, ...rest }) => ({
      ...rest,
      pic_name: pics?.name ?? null,
      contact_name: contact ? `${contact.first_name ?? ''} ${contact.last_name ?? ''}`.trim() : null,
    }));

    const { pics: owner, ...profile } = company as any;
    return {
      company: { ...profile, owner_name: owner?.name ?? null },
      canEdit: actor.isAdmin || ownsAccount,
      contacts: [...contacts.values()].sort((a, b) =>
        `${a.first_name} ${a.last_name ?? ''}`.localeCompare(`${b.first_name} ${b.last_name ?? ''}`)),
      records: {
        prospects: strip(prospects.data),
        warmLeads: strip(warmLeads.data),
        inquiries: strip(inquiries.data),
        quotations: strip(quotations.data),
        sales: strip(sales.data),
        customerAccounts: strip(accounts.data),
      },
      scope: actor.isAdmin ? 'all' : 'own',
    };
  }

  static async updateCompany(
    actor: DirectoryActor,
    companyId: string,
    payload: { name?: string; industry?: string; address_street?: string; address_city?: string; address_state?: string; address_country?: string; address_postal_code?: string },
  ) {
    if (!(await isVisibleCompany(actor, companyId))) throw notFound('Company');
    const { data: company, error } = await supabaseAdmin
      .from('companies').select('id, account_owner_pic_id').eq('id', companyId).maybeSingle();
    if (error) throw error;
    if (!company) throw notFound('Company');
    if (!actor.isAdmin && (!actor.picId || company.account_owner_pic_id !== actor.picId)) {
      throw new OwnershipError('Only an admin or the PIC who owns this account can edit the company.', 403);
    }

    const update: TablesUpdate<'companies'> = {};
    if (payload.name !== undefined) {
      if (!payload.name.trim()) throw new Error('Company name cannot be empty.');
      update.name = payload.name.trim();
    }
    if (payload.industry !== undefined) update.industry = blankToNull(payload.industry);
    if (payload.address_street !== undefined) update.address_street = blankToNull(payload.address_street);
    if (payload.address_city !== undefined) update.address_city = payload.address_city.trim() ? formatCityTitleCase(payload.address_city) : null;
    if (payload.address_state !== undefined) update.address_state = payload.address_state.trim() ? formatStateAbbr(payload.address_state) : null;
    if (payload.address_country !== undefined) update.address_country = payload.address_country.trim() ? formatCountryAbbr(payload.address_country) : null;
    if (payload.address_postal_code !== undefined) update.address_postal_code = blankToNull(payload.address_postal_code);
    if (!Object.keys(update).length) throw new Error('Nothing to change.');

    const { data, error: updateError } = await supabaseAdmin
      .from('companies').update(update).eq('id', companyId).select('*').single();
    if (updateError) throw updateError;
    return data;
  }

  static async updateContact(
    actor: DirectoryActor,
    contactId: string,
    payload: { first_name?: string; last_name?: string; phone_direct?: string; phone_2?: string; email_active?: string; email_2?: string },
  ) {
    const companyIds = await companiesOfContact(contactId);
    if (!actor.isAdmin) {
      if (!(await ownedCompanies(actor, companyIds)).size) {
        // Tell apart "not yours to edit" from "not yours to see", without revealing the contact.
        const visible = (await Promise.all(companyIds.map(id => isVisibleCompany(actor, id)))).some(Boolean);
        if (!visible) throw notFound('Contact');
        throw new OwnershipError('Only an admin or the PIC who owns the account of one of its companies can edit this contact.', 403);
      }
    }

    const update: TablesUpdate<'contacts'> = {};
    if (payload.first_name !== undefined) {
      if (!payload.first_name.trim()) throw new Error('First name cannot be empty.');
      update.first_name = payload.first_name.trim();
    }
    if (payload.last_name !== undefined) update.last_name = blankToNull(payload.last_name);
    if (payload.phone_direct !== undefined) update.phone_direct = payload.phone_direct.trim() ? formatPhoneNumber(payload.phone_direct) : null;
    if (payload.phone_2 !== undefined) update.phone_2 = payload.phone_2.trim() ? formatPhoneNumber(payload.phone_2) : null;
    if (payload.email_active !== undefined) update.email_active = blankToNull(payload.email_active);
    if (payload.email_2 !== undefined) update.email_2 = blankToNull(payload.email_2);
    if (!Object.keys(update).length) throw new Error('Nothing to change.');

    const { data, error } = await supabaseAdmin.from('contacts').update(update).eq('id', contactId).select('*').maybeSingle();
    if (error) throw error;
    if (!data) throw notFound('Contact');
    return data;
  }
}
