import { Request, Response } from 'express';
import { LeadService } from '../services/lead.service';
import {
  ConvertProspectSchema,
  CreateInquirySchema,
  CreateManualWarmLeadSchema,
  CreateManualInquirySchema,
  CreateManualProspectSchema,
  LeadListQuerySchema,
  RemovePipelineEntrySchema,
  AssignPicToEntrySchema,
  BulkRemovedEntriesSchema,
  ValidateInquiryTicketSchema,
  AddInquiryToWarmLeadsSchema,
  MarkInquiryLostSchema,
  UpdateLeadCellSchema,
} from '../schemas/lead.schema';
import { supabaseAdmin } from '../config/supabase';
import { NotifyService } from '../services/notify.service';
import { statusFor } from '../services/ownership';
import { resolveCreatePic } from '../utils/createPic';
import { AccessError, assertCanEditRecord, canEditPic, canViewPic, loadPicGrants } from '../utils/picAccess';

// Access errors carry their own status (403 view-only, 404 not yours); ownership errors
// from the services do too; anything else gets the fallback.
const statusOf = (error: unknown, fallback: number) => (error instanceof AccessError ? error.status : statusFor(error, fallback));

const text = (value: unknown) => String(value ?? '').trim().toLowerCase();
const digits = (value: unknown) => String(value ?? '').replace(/\D/g, '');

// A record created with no PIC stamped on it is invisible under the pic_id-based data
// silos (NULL never equals NULL for row-ownership checks), so it becomes unreachable the
// moment it's created. Refuse to create it instead of losing it silently.
const requirePicId = (req: Request, res: Response): string | null => {
  const picId = req.auth?.profile.pic_id;
  if (!picId) {
    res.status(400).json({
      success: false,
      error: { message: 'You must be assigned a PIC identity by an admin before creating pipeline records.' },
    });
    return null;
  }
  return picId;
};

// Eligible lead-list index per table/scope/status (see listActiveLeads). The first
// page of a list (and any refresh) rebuilds it; "load more" pages and filter changes
// reuse it for a minute. Removals clear it.
const indexCache = new Map<string, { rows: any[]; timestamp: number }>();
// Builds in progress, so overlapping requests (Refresh, realtime, other tabs) share
// one read of the list instead of each starting its own and timing out together.
// `generation` goes up on every invalidation; a build started before an edit is
// not reused by a request that needs to see that edit.
const indexBuilds = new Map<string, { promise: Promise<any[]>; generation: number }>();
let indexGeneration = 0;

let cachedRemoved: {
  companies: Set<string>;
  contacts: Set<string>;
  emails: Set<string>;
  phones: Set<string>;
  timestamp: number;
} | null = null;

// Ownership changes (e.g. an admin PIC transfer) change which rows each PIC's list shows.
export const invalidateLeadIndexCache = () => {
  indexCache.clear();
  indexGeneration++;
};

export const invalidateRemovedCache = () => {
  cachedRemoved = null;
  // Removals change which rows a list may show.
  indexCache.clear();
  indexGeneration++;
};

const getCachedRemovedEntries = async () => {
  const now = Date.now();
  if (cachedRemoved && now - cachedRemoved.timestamp < 30_000) {
    return cachedRemoved;
  }
  const { data: removed, error: removedError } = await supabaseAdmin
    .from('removed_entries')
    .select('company_id, contact_id, identity_type, normalized_value');
  if (removedError) throw removedError;

  cachedRemoved = {
    companies: new Set((removed ?? []).filter(row => row.identity_type === 'company' && !row.contact_id).map(row => row.company_id).filter((v): v is string => Boolean(v))),
    contacts: new Set((removed ?? []).map(row => row.contact_id).filter((v): v is string => Boolean(v))),
    emails: new Set((removed ?? []).filter(row => row.identity_type === 'email').map(row => row.normalized_value).filter((v): v is string => Boolean(v))),
    phones: new Set((removed ?? []).filter(row => row.identity_type === 'phone').map(row => row.normalized_value).filter((v): v is string => Boolean(v))),
    timestamp: now,
  };
  return cachedRemoved;
};

// ─── Lead lists ──────────────────────────────────────────────────────────────
// A list covers every record at its scope (17k+ prospects), not just the newest
// few hundred. The eligibility rules below (already downstream, suppressed) and the
// search match across several joined tables, so they run here rather than in SQL:
// a slim "index" of every row is read in 1,000-row pages, filtered, counted, and
// only the page being shown is then read in full.

type ListTable = 'prospect_clients' | 'warm_leads' | 'inquiries';

const INDEX_JOINS = 'companies(name, address_country, address_state, address_city, industry), '
  + 'contacts(first_name, last_name, email_active, email_2, phone_direct, phone_2)';
// Prospects are the big table, so only the columns the filters and counts use are
// read (source_data is reduced to the one key that matters). The small tables read all.
const indexSelect = (table: ListTable) => table === 'prospect_clients'
  ? `id, created_at, company_id, contact_id, category, source_data:source_data->sms_deliverability, ${INDEX_JOINS}`
  : `*, ${INDEX_JOINS}`;
const PAGE = 1000;
const INDEX_TTL_MS = 60_000;
const CONCURRENCY = 20;


// Same derivations as the client's mapPipelineRow, so server filters and counts
// agree with what the grid shows.
const categoryOf = (row: any) => row.category || (row.status === 'active' ? 'Proceed' : row.status) || 'Proceed';
// The prospect index holds just source_data->sms_deliverability (a string), the others the whole object.
const smsOf = (row: any) => (typeof row.source_data === 'string' ? row.source_data : row.source_data?.sms_deliverability) || 'Call/Text';

const readAll = async (build: () => any, count: number) => {
  const pages = Math.max(1, Math.ceil(count / PAGE));
  const out: any[] = [];
  // A few pages at a time keeps the database and the function's memory comfortable.
  for (let start = 0; start < pages; start += CONCURRENCY) {
    const batch = await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, pages - start) }, (_, i) => {
        const from = (start + i) * PAGE;
        return build().range(from, from + PAGE - 1);
      }),
    );
    for (const { data, error } of batch as any[]) {
      if (error) throw error;
      out.push(...(data ?? []));
    }
  }
  // Pages are read in parallel; de-duplicate in case a row moved between pages.
  const seen = new Set<string>();
  return out.filter(row => (seen.has(row.id) ? false : (seen.add(row.id), true)));
};

const buildEligibleIndex = async (table: ListTable, scopePic: string | null, status: string) => {
  const scoped = (q: any): any => (scopePic ? q.eq('pic_id', scopePic) : q);
  const withStatus = (q: any): any => {
    if (table === 'prospect_clients' && status !== 'all') return q.eq('lifecycle_status', status);
    if (table === 'warm_leads' && status !== 'all') return q.eq('status', 'active');
    if (table === 'inquiries' && status !== 'all') return q.not('status', 'in', '(Removed,Lost,Quotation Created,Converted to Sale)');
    return q;
  };

  const { count, error: countError } = await withStatus(scoped(supabaseAdmin.from(table).select('id', { count: 'exact', head: true })));
  if (countError) throw countError;

  const needsDownstreamFilter = table === 'prospect_clients' && status === 'active';
  const applySuppressionFilter = table !== 'prospect_clients' || status === 'active';

  const [data, removedSet, downstream] = await Promise.all([
    readAll(
      () => withStatus(scoped(supabaseAdmin.from(table).select(indexSelect(table))))
        .order('created_at', { ascending: false })
        .order('id', { ascending: false }),
      count ?? 0,
    ),
    applySuppressionFilter ? getCachedRemovedEntries() : Promise.resolve(null),
    needsDownstreamFilter
      ? Promise.all([
          scoped(supabaseAdmin.from('warm_leads').select('company_id, contact_id, companies(name), contacts(email_active, email_2, phone_direct, phone_2)').eq('status', 'active')),
          scoped(supabaseAdmin.from('inquiries').select('company_id, contact_id, companies(name), contacts(email_active, email_2, phone_direct, phone_2)').not('status', 'in', '(Removed,Lost)')),
          scoped(supabaseAdmin.from('sales').select('company_id, companies(name)').eq('status', 'Won')),
        ])
      : Promise.resolve(null),
  ]);

  const downstreamCompanyIds = new Set<string>();
  const downstreamContactIds = new Set<string>();
  const downstreamCompanyNames = new Set<string>();
  const downstreamEmails = new Set<string>();
  const downstreamPhones = new Set<string>();

  if (downstream) {
    for (const res of downstream) {
      if (res.error) throw res.error;
      for (const row of (res.data ?? []) as any[]) {
        if (row.company_id) downstreamCompanyIds.add(row.company_id);
        if (row.contact_id) downstreamContactIds.add(row.contact_id);
        if (row.companies?.name) downstreamCompanyNames.add(text(row.companies.name));
        const c = row.contacts;
        if (c) {
          if (c.email_active) downstreamEmails.add(text(c.email_active));
          if (c.email_2) downstreamEmails.add(text(c.email_2));
          if (c.phone_direct) downstreamPhones.add(digits(c.phone_direct));
          if (c.phone_2) downstreamPhones.add(digits(c.phone_2));
        }
      }
    }
  }

  return data.filter((row: any) => {
    const company = row.companies ?? {};
    const contact = row.contacts ?? {};

    // Already a warm lead / inquiry / active client / customer -- it belongs to that stage now.
    if (needsDownstreamFilter) {
      if (row.company_id && downstreamCompanyIds.has(row.company_id)) return false;
      if (row.contact_id && downstreamContactIds.has(row.contact_id)) return false;
      if (company.name && downstreamCompanyNames.has(text(company.name))) return false;
      const emails = [contact.email_active, contact.email_2].map(text).filter(Boolean);
      const phones = [contact.phone_direct, contact.phone_2].map(digits).filter(Boolean);
      if (emails.some((e: string) => downstreamEmails.has(e))) return false;
      if (phones.some((p: string) => downstreamPhones.has(p))) return false;
    }

    if (applySuppressionFilter && removedSet) {
      if (removedSet.companies.has(row.company_id) || removedSet.contacts.has(row.contact_id)) return false;
      if ([contact.email_active, contact.email_2].some(value => removedSet.emails.has(text(value)))) return false;
      if ([contact.phone_direct, contact.phone_2].some(value => removedSet.phones.has(digits(value)))) return false;
    }
    return true;
  });
};

const listActiveLeads = async (table: ListTable, req: Request) => {
  const query = LeadListQuerySchema.parse(req.query);
  const isAdmin = req.auth?.profile.role === 'admin';
  const ownPic = req.auth?.profile.pic_id ?? null;
  // Admins can ask for every PIC ('all') or a specific one. A sales manager can ask for
  // a PIC an admin granted them access to (Prospects and Warm leads only). Everyone
  // else -- and anyone who asks for nothing -- gets their own PIC's records, as before.
  // Other screens (outreach, quotations) rely on that default, so it must not change.
  let scopePic: string | null;
  let access: 'all' | 'own' | 'edit' | 'view' = isAdmin ? 'all' : 'own';
  if (isAdmin && query.pic_id) {
    scopePic = query.pic_id === 'all' ? null : query.pic_id;
  } else if (!isAdmin && query.pic_id && query.pic_id !== 'all' && query.pic_id !== ownPic && table !== 'inquiries') {
    if (!(await canViewPic(req, query.pic_id))) {
      throw new AccessError("You don't have access to that PIC's records.", 403);
    }
    scopePic = query.pic_id;
    access = (await canEditPic(req, query.pic_id)) ? 'edit' : 'view';
  } else {
    scopePic = ownPic;
  }
  if (!scopePic && !(isAdmin && query.pic_id === 'all')) {
    return { data: [], meta: { total: 0, limit: query.limit, offset: query.offset, scope_total: 0, truncated: false } };
  }

  const cacheKey = `${table}|${scopePic ?? 'all'}|${query.status}`;
  const cached = indexCache.get(cacheKey);
  let eligible: any[];
  if (cached && !query.fresh && Date.now() - cached.timestamp < INDEX_TTL_MS) {
    eligible = cached.rows;
  } else {
    const started = Date.now();
    let build = indexBuilds.get(cacheKey);
    if (!build || build.generation !== indexGeneration) {
      const generation = indexGeneration;
      const promise = buildEligibleIndex(table, scopePic, query.status)
        .then(rows => {
          if (generation === indexGeneration) indexCache.set(cacheKey, { rows, timestamp: Date.now() });
          return rows;
        })
        .finally(() => {
          if (indexBuilds.get(cacheKey)?.promise === promise) indexBuilds.delete(cacheKey);
        });
      build = { promise, generation };
      indexBuilds.set(cacheKey, build);
    }
    eligible = await build.promise;
    // How long reading a whole list takes in production (Vercel logs: search for
    // lead_list_index_built). Over a few seconds is the cue to move this into SQL.
    console.log(JSON.stringify({
      level: 'info',
      event: 'lead_list_index_built',
      requestId: req.requestId,
      table,
      scope: scopePic ? 'pic' : 'all',
      status: query.status,
      rows: eligible.length,
      ms: Date.now() - started,
      reason: query.fresh ? 'fresh' : cached ? 'expired' : 'cold',
    }));
  }

  // The user's search and filters.
  const term = text(query.search);
  const termDigits = digits(query.search);
  const countries = query.country ? query.country.split('|').map(text).filter(Boolean) : [];
  const matches = eligible.filter((row: any) => {
    const company = row.companies ?? {};
    const contact = row.contacts ?? {};
    if (term) {
      const haystack = [company.name, company.address_city, contact.first_name, contact.last_name,
        `${contact.first_name ?? ''} ${contact.last_name ?? ''}`, contact.email_active, contact.email_2,
        contact.phone_direct, contact.phone_2].map(text).join(' ');
      // Phone numbers are stored in several formats, so digit-only searches match digits.
      const phoneHit = termDigits.length >= 3 && termDigits.length === term.replace(/[\s()+.-]/g, '').length
        && [contact.phone_direct, contact.phone_2].some(value => digits(value).includes(termDigits));
      if (!haystack.includes(term) && !phoneHit) return false;
    }
    if (countries.length && !countries.includes(text(company.address_country))) return false;
    if (query.state && text(company.address_state) !== text(query.state)) return false;
    if (query.city && text(company.address_city) !== text(query.city)) return false;
    if (query.industry && text(company.industry) !== text(query.industry)) return false;
    if (query.category && categoryOf(row) !== query.category) return false;
    if (query.missing_contact && row.contact_id) return false;
    return true;
  });

  // Counts for the stat cards, over everything that matches (not just this page).
  const stats = { proceed: 0, call: 0, text: 0, email: 0, missing_contact: 0 };
  for (const row of matches) {
    if (categoryOf(row) !== 'Proceed') continue;
    stats.proceed++;
    const sms = smsOf(row);
    if (sms === 'Call/Text' || sms === 'Calls Only') stats.call++;
    if (sms === 'Call/Text' || sms === 'Text Only') stats.text++;
    if (row.contacts?.email_active) stats.email++;
  }
  // The "missing a contact" chip counts the whole list, whatever else is filtered.
  for (const row of eligible) if (!row.contact_id) stats.missing_contact++;

  // Filter dropdown options come from the whole list too.
  const facetCountries = [...new Set(eligible.map((r: any) => r.companies?.address_country).filter(Boolean))].sort();
  const facetIndustries = [...new Set(eligible.map((r: any) => r.companies?.industry).filter(Boolean))].sort();

  // Read the page being shown in full (joins the slim index leaves out).
  const pageIds = matches.slice(query.offset, query.offset + query.limit).map((r: any) => r.id);
  let page: any[] = [];
  if (pageIds.length) {
    const select = table === 'inquiries'
      ? '*, companies(*), contacts(*), pics(name), '
        + 'container_sizes!container_size_id(id, name), container_conditions!container_condition_id(id, name), '
        + 'alt_size:container_sizes!alt_container_size_id(id, name), alt_condition:container_conditions!alt_container_condition_id(id, name), '
        + 'backfilled_warm_leads:warm_leads!source_inquiry_id(id)'
      : '*, companies(*), contacts(*), pics(name)';
    const rows: any[] = [];
    // Kept well under URL length limits (a UUID is 36 characters).
    for (let i = 0; i < pageIds.length; i += 150) {
      const { data, error } = await supabaseAdmin.from(table).select(select).in('id', pageIds.slice(i, i + 150));
      if (error) throw error;
      rows.push(...(data ?? []));
    }
    const byId = new Map(rows.map(r => [r.id, r]));
    page = pageIds.map(id => byId.get(id)).filter(Boolean);
  }

  return {
    data: page,
    meta: {
      total: matches.length,
      limit: query.limit,
      offset: query.offset,
      scope_total: eligible.length,
      truncated: false,
      stats,
      facets: { countries: facetCountries, industries: facetIndustries },
      // What the caller may do with these rows: 'view' hides editing in the grid.
      access,
    },
  };
};

export class LeadController {
  /** The PICs whose Prospects and Warm leads the caller may open: their own plus grants. */
  static async getPicAccess(req: Request, res: Response) {
    try {
      const ownId = req.auth?.profile.pic_id ?? null;
      let own: { id: string; name: string } | null = null;
      if (ownId) {
        const { data, error } = await supabaseAdmin.from('pics').select('id, name').eq('id', ownId).maybeSingle();
        if (error) throw error;
        own = data;
      }
      const grants = (await loadPicGrants(req)).filter(g => g.pic_id !== ownId);
      res.json({ success: true, data: { own, grants } });
    } catch (error: any) {
      res.status(500).json({ success: false, error: { message: error.message } });
    }
  }

  static async getProspects(req: Request, res: Response) {
    try {
      const result = await listActiveLeads('prospect_clients', req);
      res.json({ success: true, ...result });
    } catch (error: any) {
      console.error(JSON.stringify({ level: 'error', event: 'lead_list_failed', requestId: req.requestId, table: 'prospect_clients', message: error?.message ?? String(error) }));
      res.status(statusOf(error, 500)).json({ success: false, error: { message: error.message } });
    }
  }

  static async getWarmLeads(req: Request, res: Response) {
    try {
      const result = await listActiveLeads('warm_leads', req);
      res.json({ success: true, ...result });
    } catch (error: any) {
      console.error(JSON.stringify({ level: 'error', event: 'lead_list_failed', requestId: req.requestId, table: 'warm_leads', message: error?.message ?? String(error) }));
      res.status(statusOf(error, 500)).json({ success: false, error: { message: error.message } });
    }
  }

  static async getInquiries(req: Request, res: Response) {
    try {
      const result = await listActiveLeads('inquiries', req);
      res.json({ success: true, ...result });
    } catch (error: any) {
      console.error(JSON.stringify({ level: 'error', event: 'lead_list_failed', requestId: req.requestId, table: 'inquiries', message: error?.message ?? String(error) }));
      res.status(500).json({ success: false, error: { message: error.message } });
    }
  }

  static async convertProspect(req: Request, res: Response) {
    try {
      const prospectId = req.params.prospectId as string;
      const payload = ConvertProspectSchema.parse({ ...req.body, prospectId });
      await assertCanEditRecord(req, 'prospect', prospectId);

      const actorId = req.auth!.user.id;

      const warmLead = await LeadService.convertProspectToWarmLead(prospectId, actorId, payload.reason, payload.channel);

      res.json({
        success: true,
        data: warmLead,
        meta: {}
      });
    } catch (error: any) {
      res.status(statusOf(error, 400)).json({
        success: false,
        error: { message: error.message }
      });
    }
  }

  static async findContactMatch(req: Request, res: Response) {
    try {
      const phone = typeof req.query.phone === 'string' ? req.query.phone.slice(0, 50) : null;
      const email = typeof req.query.email === 'string' ? req.query.email.slice(0, 254) : null;
      const match = await LeadService.findContactByIdentity(phone, email);
      res.json({ success: true, data: match });
    } catch (error: any) {
      res.status(500).json({ success: false, error: { message: error.message } });
    }
  }

  static async createManualProspect(req: Request, res: Response) {
    try {
      const payload = CreateManualProspectSchema.parse(req.body);
      const actorId = req.auth!.user.id;

      // Admins may pick the PIC; otherwise (or when left unassigned) the creator owns it.
      const picId = await resolveCreatePic(req, res, payload.picId);
      if (!picId) return;
      payload.picId = picId;

      const prospect = await LeadService.createManualProspect(payload, actorId);
      res.json({ success: true, data: prospect, message: 'Prospect created successfully' });
    } catch (error: any) {
      res.status(400).json({ success: false, error: { message: error.message } });
    }
  }

  static async createManualWarmLead(req: Request, res: Response) {
    try {
      const payload = CreateManualWarmLeadSchema.parse(req.body);
      const actorId = req.auth!.user.id;

      // Admins may pick the PIC; otherwise (or when left unassigned) the creator owns it.
      const picId = await resolveCreatePic(req, res, payload.picId);
      if (!picId) return;
      payload.picId = picId;

      const warmLead = await LeadService.createManualWarmLead(payload, actorId);
      res.json({ success: true, data: warmLead, message: 'Warm Lead created successfully' });
    } catch (error: any) {
      res.status(400).json({ success: false, error: { message: error.message } });
    }
  }

  static async createManualInquiry(req: Request, res: Response) {
    try {
      const payload = CreateManualInquirySchema.parse(req.body);
      const actorId = req.auth!.user.id;

      // Admins may pick the PIC; otherwise (or when left unassigned) the creator owns it.
      const picId = await resolveCreatePic(req, res, payload.picId);
      if (!picId) return;
      payload.picId = picId;

      const inquiry = await LeadService.createManualInquiry(payload, actorId);
      res.status(201).json({ success: true, data: inquiry });
    } catch (error: any) {
      res.status(400).json({ success: false, error: { message: error.message } });
    }
  }

  static async createInquiry(req: Request, res: Response) {
    try {
      const warmLeadId = req.params.warmLeadId as string;
      const payload = CreateInquirySchema.parse({ ...req.body, warmLeadId });
      await assertCanEditRecord(req, 'warm_lead', warmLeadId);

      const actorId = req.auth!.user.id;

      const inquiry = await LeadService.createInquiry(payload, actorId);

      res.json({
        success: true,
        data: inquiry,
        message: 'Inquiry created successfully'
      });
    } catch (error: any) {
      res.status(statusOf(error, 400)).json({
        success: false,
        error: { message: error.message }
      });
    }
  }

  static async markInquiryLost(req: Request, res: Response) {
    try {
      const parsed = MarkInquiryLostSchema.safeParse({ inquiryId: req.params.entityId, reason: req.body?.reason });
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: { message: 'A reason of at least 3 characters is required to mark an inquiry lost.' },
        });
      }
      await assertCanEditRecord(req, 'inquiry', parsed.data.inquiryId);
      const inquiry = await LeadService.markInquiryLost(parsed.data.inquiryId, req.auth!.user.id, parsed.data.reason);
      res.json({ success: true, data: inquiry, message: 'Inquiry marked lost' });
    } catch (error: any) {
      res.status(statusOf(error, 400)).json({ success: false, error: { message: error.message } });
    }
  }

  static async addInquiryToWarmLeads(req: Request, res: Response) {
    try {
      // .parse() would surface the raw ZodError JSON to the caller; every other
      // endpoint returns a single readable message.
      const parsed = AddInquiryToWarmLeadsSchema.safeParse({ inquiryId: req.params.entityId });
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: { message: 'A valid inquiry id is required.' },
        });
      }

      const picId = requirePicId(req, res);
      if (!picId) return;

      const warmLead = await LeadService.addInquiryToWarmLeads(
        parsed.data.inquiryId,
        req.auth!.user.id,
        picId,
      );
      res.status(201).json({
        success: true,
        data: warmLead,
        message: 'Inquiry added to Warm Leads',
      });
    } catch (error: any) {
      // Failing to own the inquiry is an authorization error, not a malformed request:
      // returning 400 made it indistinguishable from a bad payload, and inconsistent
      // with the 403 requireRoles already returns for procurement/operations. Message
      // matching follows the same pattern as inventory.controller.
      const message = String(error?.message ?? 'Failed to add the inquiry to Warm Leads.');
      const status = /not found/i.test(message) ? 404
        : /owned by your own PIC|active Admin or Sales Manager/i.test(message) ? 403
        : 400;
      res.status(status).json({ success: false, error: { message } });
    }
  }

  static async getRemoved(req: Request, res: Response) {
    try {
      const { data, error } = await supabaseAdmin
        .from('removed_entries')
        .select('*, companies(name), contacts(first_name, last_name, phone_direct, phone_2, email_active, email_2), profiles(full_name, email)')
        .order('created_at', { ascending: false })
        .limit(1000);
      if (error) throw error;

      // Deduplicate so each contact or company block appears exactly once
      const companiesWithContacts = new Set<string>();
      for (const row of (data ?? [])) {
        if (row.contact_id && row.company_id) {
          companiesWithContacts.add(row.company_id);
        }
      }

      const seenContacts = new Set<string>();
      const seenCompanies = new Set<string>();
      const seenIdentities = new Set<string>();
      const deduped: any[] = [];

      for (const row of (data ?? [])) {
        if (row.contact_id) {
          if (seenContacts.has(row.contact_id)) continue;
          seenContacts.add(row.contact_id);
          deduped.push(row);
        } else if (row.identity_type === 'company' && row.company_id) {
          if (companiesWithContacts.has(row.company_id)) continue;
          if (seenCompanies.has(row.company_id)) continue;
          seenCompanies.add(row.company_id);
          deduped.push(row);
        } else {
          const idKey = `${row.identity_type}:${row.normalized_value}`;
          if (seenIdentities.has(idKey)) continue;
          seenIdentities.add(idKey);
          deduped.push(row);
        }
      }

      res.json({ success: true, data: deduped, meta: { total: deduped.length } });
    } catch (error: any) {
      res.status(500).json({ success: false, error: { message: error.message } });
    }
  }

  static async bulkRemove(req: Request, res: Response) {
    try {
      const payload = BulkRemovedEntriesSchema.parse(req.body);
      const results = await LeadService.bulkAddRemovedEntries(payload.text, payload.reason, req.auth!.user.id, payload.blockCompany);
      invalidateRemovedCache();
      res.json({ success: true, data: results });
    } catch (error: any) {
      res.status(400).json({ success: false, error: { message: error.message } });
    }
  }

  /**
   * Erases a Removed Sheet entry. Restoring puts the record back in its pipeline
   * stage; this only drops the suppression row, which is what clearing the sheet
   * means -- the identity stops being blocked but nothing re-enters the pipeline.
   */
  static async deleteRemoved(req: Request, res: Response) {
    try {
      const removedId = String(req.params.removedId ?? '').trim();
      if (!removedId) {
        return res.status(400).json({ success: false, error: { message: 'A removed entry ID is required.' } });
      }
      await LeadService.deleteRemovedEntry(removedId);
      invalidateRemovedCache();
      res.json({ success: true, message: 'Removed entry deleted.' });
    } catch (error: any) {
      res.status(error.status ?? 400).json({ success: false, error: { message: error.message } });
    }
  }

  static async restoreRemoved(req: Request, res: Response) {
    try {
      const removedId = String(req.params.removedId ?? '').trim();
      if (!removedId) {
        return res.status(400).json({ success: false, error: { message: 'A removed entry ID is required.' } });
      }
      const result = await LeadService.restoreRemovedEntry(removedId, req.auth!.user.id);
      invalidateRemovedCache();
      res.json({ success: true, data: result, message: 'Record restored successfully' });
    } catch (error: any) {
      res.status(400).json({ success: false, error: { message: error.message } });
    }
  }

  // GET /leads/client-lookup?identity=<email or phone>
  // Resolves an existing client from a single identity so an inquiry only needs the
  // email or phone plus the order details -- everything else is already on record.
  static async lookupClient(req: Request, res: Response) {
    try {
      const identity = String(req.query.identity ?? '').trim();
      if (!identity) {
        return res.status(400).json({ success: false, error: { message: 'An email or phone number is required.' } });
      }

      const { data, error } = await supabaseAdmin.rpc('lookup_client_by_identity', { p_identity: identity });
      if (error) throw error;

      const match = Array.isArray(data) ? data[0] : data;
      if (match) {
        const caller = req.auth?.profile;
        const isPrivileged = caller?.role === 'admin' || caller?.role === 'procurement';
        const callerPicId = caller?.pic_id;
        // If caller is a sales manager and doesn't own this record, and did not search with an exact email/phone
        if (!isPrivileged && match.pic_id && match.pic_id !== callerPicId) {
          const isEmailOrPhone = identity.includes('@') || digits(identity).length >= 7;
          if (!isEmailOrPhone) {
            match.email = match.email ? match.email.replace(/(?<=.).(?=.*@)/g, '*') : '';
            match.phone = match.phone ? match.phone.replace(/\d(?=\d{3})/g, '*') : '';
          }
        }
      }
      res.json({ success: true, data: match ?? null });
    } catch (error: any) {
      res.status(500).json({ success: false, error: { message: error.message } });
    }
  }

  static async removeEntry(req: Request, res: Response) {
    try {
      const payload = RemovePipelineEntrySchema.parse({
        stage: req.params.stage,
        entityId: req.params.entityId,
        reason: req.body.reason,
        blockCompany: req.body.blockCompany ?? false,
      });
      await assertCanEditRecord(req, payload.stage, payload.entityId);
      const removed = await LeadService.removePipelineEntry(
        payload.stage,
        payload.entityId,
        req.auth!.user.id,
        payload.reason,
        payload.blockCompany,
      );
      invalidateRemovedCache();
      res.json({ success: true, data: removed });
    } catch (error: any) {
      res.status(statusOf(error, 400)).json({ success: false, error: { message: error.message } });
    }
  }

  static async assignPic(req: Request, res: Response) {
    try {
      const payload = AssignPicToEntrySchema.parse({
        stage: req.params.stage,
        entityId: req.params.entityId,
        picId: req.body.picId,
      });
      const actorPicId = requirePicId(req, res);
      if (!actorPicId) return;
      const updated = await LeadService.assignPic(payload.stage, payload.entityId, payload.picId, actorPicId);
      res.json({ success: true, data: updated });
    } catch (error: any) {
      res.status(400).json({ success: false, error: { message: error.message } });
    }
  }

  // Procurement's ticket queue is intentionally NOT silo-filtered by pic_id -- validating
  // every Sales Manager's inquiry tickets is the whole point of the role, and this exposes
  // only the inquiry spec (size/condition/quantity/price/location), not revenue or other
  // Sales Manager-private data.
  static async getPendingValidationTickets(req: Request, res: Response) {
    try {
      const data = await LeadService.getPendingValidationTickets();
      res.json({ success: true, data });
    } catch (error: any) {
      res.status(500).json({ success: false, error: { message: error.message } });
    }
  }

  static async getInquiryBoard(req: Request, res: Response) {
    try {
      const data = await LeadService.getInquiryBoard();
      res.json({ success: true, data });
    } catch (error: any) {
      res.status(500).json({ success: false, error: { message: error.message } });
    }
  }

  static async validateTicket(req: Request, res: Response) {
    try {
      const payload = ValidateInquiryTicketSchema.parse(req.body);
      const updated = await LeadService.validateInquiryTicket(
        req.params.entityId as string,
        req.auth!.user.id,
        payload.approved,
        payload.rejectionReason,
        {
          containerSizeId: payload.altContainerSizeId,
          containerConditionId: payload.altContainerConditionId,
          quantity: payload.altQuantity,
          askingPrice: payload.altAskingPrice,
          notes: payload.altNotes,
        },
      );
      res.json({ success: true, data: updated });
    } catch (error: any) {
      res.status(400).json({ success: false, error: { message: error.message } });
    }
  }

  static async applyAlternative(req: Request, res: Response) {
    try {
      const actorPicId = requirePicId(req, res);
      if (!actorPicId) return;
      const updated = await LeadService.applyInquiryAlternative(req.params.entityId as string, req.auth!.user.id, actorPicId);
      // Procurement suggested the alternative; tell whoever validated it that it was taken.
      const inquiry = updated as any;
      if (inquiry?.validated_by) {
        await NotifyService.profile(inquiry.validated_by, req.auth!.profile.id, {
          type: 'alternative_accepted',
          title: 'Alternative offer accepted',
          message: `INQ-${String(inquiry.id).slice(0, 8).toUpperCase()} now uses the alternative you suggested and is back in review.`,
          entityType: 'inquiry',
          entityId: inquiry.id,
        });
      }
      res.json({ success: true, data: updated });
    } catch (error: any) {
      res.status(400).json({ success: false, error: { message: error.message } });
    }
  }

  static async updateLeadCell(req: Request, res: Response) {
    try {
      const payload = UpdateLeadCellSchema.parse({
        stage: req.params.stage,
        entityId: req.params.entityId,
        field: req.body.field,
        value: req.body.value,
        scope: req.body.scope,
      });

      const isAdmin = req.auth?.profile.role === 'admin';
      // Changing who owns a row is an admin action. A sales manager editing the PIC
      // cell would hand the row to someone else, or clear it and orphan it.
      if (payload.field === 'pic' && !isAdmin) {
        return res.status(403).json({
          success: false,
          error: { message: 'Only an admin can change the PIC on a record.' },
        });
      }
      let editablePicIds: string[] | null = null;
      if (!isAdmin) {
        const picId = requirePicId(req, res);
        if (!picId) return;
        // Their own PIC, plus any PIC an admin gave them edit access to.
        await assertCanEditRecord(req, payload.stage, payload.entityId);
        const grants = await loadPicGrants(req);
        editablePicIds = [picId, ...grants.filter(g => g.can_edit).map(g => g.pic_id)];
      }

      const result = await LeadService.updateLeadCell(
        payload.stage,
        payload.entityId,
        payload.field,
        payload.value,
        req.auth!.user.id,
        editablePicIds,
        payload.scope,
      );
      // The edit may change what a filtered or PIC-scoped list matches.
      invalidateLeadIndexCache();

      res.json({ success: true, data: result });
    } catch (error: any) {
      if (error?.code === 'SHARED_RECORD') {
        return res.status(409).json({
          success: false,
          error: { code: 'SHARED_RECORD', message: error.message, kind: error.kind, name: error.recordName, others: error.others },
        });
      }
      const message = String(error?.message ?? 'Failed to update the record.');
      const status = error instanceof AccessError ? error.status
        : /not found or unauthorized/i.test(message) ? 403 : 400;
      res.status(status).json({ success: false, error: { message } });
    }
  }
}
