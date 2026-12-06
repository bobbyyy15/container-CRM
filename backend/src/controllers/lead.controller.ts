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
import { assertOwnsRecord, statusFor, STAGE_TABLES, STAGE_LABELS } from '../services/ownership';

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

let cachedRemoved: {
  companies: Set<string>;
  contacts: Set<string>;
  emails: Set<string>;
  phones: Set<string>;
  timestamp: number;
} | null = null;

export const invalidateRemovedCache = () => {
  cachedRemoved = null;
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

/**
 * What this PIC already has further down the pipeline, cached briefly per PIC.
 *
 * These three queries answer the same question for every page of a list, and a large
 * pipeline is read a thousand rows at a time -- eighteen pages meant fifty-four identical
 * lookups. The window is short enough that a conversion still disappears from Prospects
 * within moments of being made.
 */
const cachedDownstream = new Map<string, { rows: any[][]; timestamp: number }>();

// A null scope is an admin looking across every PIC.
const getCachedDownstream = async (scopePic: string | null) => {
  const key = scopePic ?? 'all';
  const now = Date.now();
  const hit = cachedDownstream.get(key);
  if (hit && now - hit.timestamp < 15_000) return hit.rows;

  const scoped = (q: any): any => (scopePic ? q.eq('pic_id', scopePic) : q);
  const results = await Promise.all([
    scoped(supabaseAdmin.from('warm_leads').select('company_id, contact_id, companies(name), contacts(email_active, email_2, phone_direct, phone_2)').eq('status', 'active')),
    scoped(supabaseAdmin.from('inquiries').select('company_id, contact_id, companies(name), contacts(email_active, email_2, phone_direct, phone_2)').not('status', 'in', '(Removed,Lost)')),
    scoped(supabaseAdmin.from('sales').select('company_id, companies(name)').eq('status', 'Won')),
  ]);
  const rows = results.map((result: any) => result.data ?? []);
  cachedDownstream.set(key, { rows, timestamp: now });
  return rows;
};

const listActiveLeads = async (
  table: 'prospect_clients' | 'warm_leads' | 'inquiries',
  req: Request,
) => {
  const query = LeadListQuerySchema.parse(req.query);
  const isAdmin = req.auth?.profile.role === 'admin';
  // Admins can ask for every PIC ('all') or a specific one; everyone else -- and an
  // admin who asks for nothing -- gets their own PIC's records, as before. Other
  // screens (outreach, quotations) rely on that default, so it must not change.
  const scopePic: string | null = isAdmin && query.pic_id
    ? (query.pic_id === 'all' ? null : query.pic_id)
    : (req.auth?.profile.pic_id ?? null);
  if (!scopePic && !(isAdmin && query.pic_id === 'all')) {
    return { data: [], meta: { total: 0, limit: query.limit, offset: query.offset, scope_total: 0, truncated: false } };
  }
  const scoped = (q: any): any => (scopePic ? q.eq('pic_id', scopePic) : q);

  // Two FKs to container_sizes/container_conditions (the ticket's own spec, and the
  // Procurement-suggested alternative) means PostgREST needs the !column disambiguation
  // hint -- an unqualified container_sizes(...) errors with "more than one relationship".
  const select = table === 'inquiries'
    ? '*, companies(*), contacts(*), pics(name), '
      + 'container_sizes!container_size_id(id, name), container_conditions!container_condition_id(id, name), '
      + 'alt_size:container_sizes!alt_container_size_id(id, name), alt_condition:container_conditions!alt_container_condition_id(id, name), '
      + 'backfilled_warm_leads:warm_leads!source_inquiry_id(id)'
    // The row's own columns, but only the joined fields the lists actually read: pulling
    // every column of companies and contacts (normalised copies of each identity included)
    // roughly doubled a page's payload, which is what loading a large pipeline spends its
    // time on. Kept as '*' for the lead row itself, whose columns differ per stage.
    : '*, companies(id, name, industry, address_street, address_city, address_state, address_country), '
      + 'contacts(id, first_name, last_name, email_active, email_2, phone_direct, phone_2), '
      + 'pics(name)';

  // Page in the database, by range, so an offset past the first page reaches rows the
  // earlier approach could never see: it fetched a fixed first slab and then sliced it,
  // which meant everything beyond about a thousand records was unreachable no matter what
  // offset was asked for.
  let dbQuery = scoped(supabaseAdmin
    .from(table)
    .select(select)
    .order('created_at', { ascending: false })
    .range(query.offset, query.offset + query.limit - 1));

  if (table === 'prospect_clients' && query.status !== 'all') dbQuery = dbQuery.eq('lifecycle_status', query.status);
  if (table === 'warm_leads' && query.status !== 'all') dbQuery = dbQuery.eq('status', 'active');
  if (table === 'inquiries' && query.status !== 'all') dbQuery = dbQuery.not('status', 'in', '(Removed,Lost,Quotation Created,Converted to Sale)');

  const needsDownstreamFilter = table === 'prospect_clients' && query.status === 'active';
  const applySuppressionFilter = table !== 'prospect_clients' || query.status === 'active';

  const [{ data, error }, removedSet, downstream] = await Promise.all([
    dbQuery,
    applySuppressionFilter ? getCachedRemovedEntries() : Promise.resolve(null),
    needsDownstreamFilter ? getCachedDownstream(scopePic) : Promise.resolve(null),
  ]);
  if (error) throw error;

  const downstreamCompanyIds = new Set<string>();
  const downstreamContactIds = new Set<string>();
  const downstreamCompanyNames = new Set<string>();
  const downstreamEmails = new Set<string>();
  const downstreamPhones = new Set<string>();

  if (downstream) {
    for (const rows of downstream) {
      for (const row of rows as any[]) {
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

  const eligible = (data ?? []).filter((row: any) => {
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

    const haystack = [company.name, contact.first_name, contact.last_name, contact.email_active, contact.email_2, contact.phone_direct, contact.phone_2]
      .map(text).join(' ');
    if (query.search && !haystack.includes(text(query.search))) return false;
    if (query.country && text(company.address_country) !== text(query.country)) return false;
    if (query.state && text(company.address_state) !== text(query.state)) return false;
    if (query.city && text(company.address_city) !== text(query.city)) return false;
    if (query.industry && text(company.industry) !== text(query.industry)) return false;
    return true;
  });

  // `fetched` is the count before the suppression and downstream filters ran. The client
  // pages on that, not on the filtered length, which is smaller and would stop it early.
  return {
    data: eligible,
    meta: { total: eligible.length, fetched: (data ?? []).length, limit: query.limit, offset: query.offset },
  };
};

export class LeadController {
  static async getProspects(req: Request, res: Response) {
    try {
      const result = await listActiveLeads('prospect_clients', req);
      res.json({ success: true, ...result });
    } catch (error: any) {
      res.status(500).json({ success: false, error: { message: error.message } });
    }
  }

  static async getWarmLeads(req: Request, res: Response) {
    try {
      const result = await listActiveLeads('warm_leads', req);
      res.json({ success: true, ...result });
    } catch (error: any) {
      res.status(500).json({ success: false, error: { message: error.message } });
    }
  }

  static async getInquiries(req: Request, res: Response) {
    try {
      const result = await listActiveLeads('inquiries', req);
      res.json({ success: true, ...result });
    } catch (error: any) {
      res.status(500).json({ success: false, error: { message: error.message } });
    }
  }

  static async convertProspect(req: Request, res: Response) {
    try {
      const prospectId = req.params.prospectId as string;
      const payload = ConvertProspectSchema.parse({ ...req.body, prospectId });

      const actorId = req.auth!.user.id;
      await assertOwnsRecord('prospect_clients', prospectId, { role: req.auth?.profile.role, picId: req.auth?.profile.pic_id }, 'Prospect');

      const warmLead = await LeadService.convertProspectToWarmLead(prospectId, actorId, payload.reason, payload.channel);

      res.json({
        success: true,
        data: warmLead,
        meta: {}
      });
    } catch (error: any) {
      res.status(statusFor(error)).json({
        success: false,
        error: { message: error.message }
      });
    }
  }

  static async createManualProspect(req: Request, res: Response) {
    try {
      const payload = CreateManualProspectSchema.parse(req.body);
      const actorId = req.auth!.user.id;

      // DATA SILOS ENFORCEMENT
      const picId = requirePicId(req, res);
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

      // DATA SILOS ENFORCEMENT
      const picId = requirePicId(req, res);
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

      // DATA SILOS ENFORCEMENT
      const picId = requirePicId(req, res);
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

      const actorId = req.auth!.user.id;
      await assertOwnsRecord('warm_leads', warmLeadId, { role: req.auth?.profile.role, picId: req.auth?.profile.pic_id }, 'Warm Lead');

      const inquiry = await LeadService.createInquiry(payload, actorId);

      res.json({
        success: true,
        data: inquiry,
        message: 'Inquiry created successfully'
      });
    } catch (error: any) {
      res.status(statusFor(error)).json({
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
      await assertOwnsRecord('inquiries', parsed.data.inquiryId, { role: req.auth?.profile.role, picId: req.auth?.profile.pic_id }, 'Inquiry');
      const inquiry = await LeadService.markInquiryLost(parsed.data.inquiryId, req.auth!.user.id, parsed.data.reason);
      res.json({ success: true, data: inquiry, message: 'Inquiry marked lost' });
    } catch (error: any) {
      res.status(statusFor(error)).json({ success: false, error: { message: error.message } });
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
      await assertOwnsRecord(STAGE_TABLES[payload.stage], payload.entityId, { role: req.auth?.profile.role, picId: req.auth?.profile.pic_id }, STAGE_LABELS[payload.stage]);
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
      res.status(statusFor(error)).json({ success: false, error: { message: error.message } });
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
      });

      const isAdmin = req.auth?.profile.role === 'admin';
      const picId = isAdmin ? req.auth?.profile.pic_id : requirePicId(req, res);
      if (!isAdmin && !picId) return;

      const result = await LeadService.updateLeadCell(
        payload.stage,
        payload.entityId,
        payload.field,
        payload.value,
        req.auth!.user.id,
        picId,
        isAdmin,
      );

      res.json({ success: true, data: result });
    } catch (error: any) {
      const message = String(error?.message ?? 'Failed to update the record.');
      const status = /not found or unauthorized/i.test(message) ? 403 : 400;
      res.status(status).json({ success: false, error: { message } });
    }
  }
}
