import { z } from 'zod';

export const ConvertProspectSchema = z.object({
  prospectId: z.string().uuid(),
  reason: z.string().trim().max(500).optional(),
  channel: z.string().trim().max(100).optional(),
});

export const CreateInquirySchema = z.object({
  warmLeadId: z.string().uuid(),
  containerSizeId: z.string().uuid(),
  containerConditionId: z.string().uuid(),
  quantity: z.number().int().min(1).max(10_000, 'Must be at most 10,000'),
  neededByDate: z.string().date().optional(),
  requirements: z.string().trim().max(2000).optional(),
  askingPrice: z.number().min(0).optional(),
  specialRequirements: z.string().trim().max(2000).optional(),
  remarks: z.string().trim().max(2000).optional(),
  followUpDate: z.string().date().optional(),
  stateProvince: z.string().trim().max(100).optional(),
  // One country, or several spellings of it separated by '|' (US|USA|United States).
  country: z.string().trim().max(300).optional(),
  city: z.string().trim().max(100).optional(),
  /** The customer account this inquiry was raised for, when known. */
  customerAccountId: z.string().uuid().optional(),
});

export const CreateManualWarmLeadSchema = z.object({
  // The user chose "Save as a new contact" although the phone/email is already on file.
  newContact: z.boolean().optional(),
  companyName: z.string().trim().min(1, 'Company is required'),
  contactPerson: z.string().trim().max(200).optional(),
  phone: z.string().trim().max(50).optional(),
  email: z.string().trim().max(200).refine(val => !val || val.includes('@'), { message: 'Email must contain an "@"' }).optional(),
  stateProvince: z.string().trim().max(100).optional(),
  // One country, or several spellings of it separated by '|' (US|USA|United States).
  country: z.string().trim().max(300).optional(),
  picId: z.string().uuid().optional(),
  notes: z.string().trim().max(2000).optional(),
  previousInquiryIndicator: z.boolean().optional(),
  source: z.string().trim().max(100).optional(),
  followUpDate: z.string().date().optional(),
  followUpNotes: z.string().trim().max(2000).optional(),
}).refine(
  data => Boolean(data.contactPerson) || Boolean(data.phone) || Boolean(data.email),
  { message: 'A contact person, phone, or email is required', path: ['contactPerson'] },
);

export const CreateManualInquirySchema = z.object({
  // The user chose "Save as a new contact" although the phone/email is already on file.
  newContact: z.boolean().optional(),
  // Either link to an existing Warm Lead, or (when omitted) create/match the company and
  // contact directly -- an existing customer can get a fresh inquiry without one.
  warmLeadId: z.string().uuid().optional(),
  companyName: z.string().trim().min(1).optional(),
  contactPerson: z.string().trim().max(200).optional(),
  phone: z.string().trim().max(50).optional(),
  email: z.string().trim().max(200).refine(val => !val || val.includes('@'), { message: 'Email must contain an "@"' }).optional(),
  stateProvince: z.string().trim().max(100).optional(),
  // One country, or several spellings of it separated by '|' (US|USA|United States).
  country: z.string().trim().max(300).optional(),
  city: z.string().trim().max(100).optional(),
  picId: z.string().uuid().optional(),
  containerSizeId: z.string().uuid(),
  containerConditionId: z.string().uuid(),
  quantity: z.number().int().min(1).max(10_000, 'Must be at most 10,000'),
  neededByDate: z.string().date().optional(),
  askingPrice: z.number().min(0).optional(),
  requirements: z.string().trim().max(2000).optional(),
  specialRequirements: z.string().trim().max(2000).optional(),
  remarks: z.string().trim().max(2000).optional(),
  followUpDate: z.string().date().optional(),
  /** The customer account this inquiry was raised for, e.g. from an Active Client. */
  customerAccountId: z.string().uuid().optional(),
}).refine(
  data => Boolean(data.warmLeadId) || Boolean(data.companyName),
  { message: 'Either warmLeadId or companyName is required', path: ['companyName'] },
);

export const CreateManualProspectSchema = z.object({
  // The user chose "Save as a new contact" although the phone/email is already on file.
  newContact: z.boolean().optional(),
  companyName: z.string().trim().min(1, 'Company is required'),
  contactPerson: z.string().trim().max(200).optional(),
  phone: z.string().trim().max(50).optional(),
  email: z.string().trim().max(200).refine(val => !val || val.includes('@'), { message: 'Email must contain an "@"' }).optional(),
  picId: z.string().uuid().optional(),
  category: z.enum(['Proceed', 'Removed']).default('Proceed'),
  smsDeliverability: z.enum(['Call/Text', 'Calls Only', 'Text Only']).optional(),
  // Frontend offers a fixed list plus "Others" with a free-text specify field; either way
  // this arrives as plain text and is not required.
  industry: z.string().trim().max(100).optional(),
  serviceLocation: z.string().trim().max(200).optional(),
  // One country, or several spellings of it separated by '|' (US|USA|United States).
  country: z.string().trim().max(300).optional(),
  stateProvince: z.string().trim().max(100).optional(),
  city: z.string().trim().max(100).optional(),
  dateAdded: z.string().date().optional(),
});

export const LeadListQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  // One country, or several spellings of it separated by '|' (US|USA|United States).
  country: z.string().trim().max(300).optional(),
  state: z.string().trim().max(100).optional(),
  city: z.string().trim().max(100).optional(),
  industry: z.string().trim().max(100).optional(),
  status: z.enum(['active', 'converted', 'removed', 'all']).default('active'),
  // Admin-only: 'all' for every PIC, or one PIC's id. Ignored for other roles,
  // who always see their own PIC's records.
  pic_id: z.union([z.literal('all'), z.string().uuid()]).optional(),
  // Lists only: grid filters applied on the server so they cover every record.
  category: z.string().trim().max(50).optional(),
  missing_contact: z.enum(['true', 'false']).optional().transform(v => v === 'true'),
  // Rebuild the list instead of reusing the minute-old index (first load, refresh).
  fresh: z.enum(['1', '0']).optional().transform(v => v === '1'),
  limit: z.coerce.number().int().min(1).max(500).default(100),
  offset: z.coerce.number().int().min(0).default(0),
});

export const RemovePipelineEntrySchema = z.object({
  stage: z.enum(['prospect', 'warm_lead', 'inquiry', 'quotation']),
  entityId: z.string().uuid(),
  reason: z.string().trim().min(3).max(500),
  blockCompany: z.boolean().optional().default(false),
});

export const AssignPicToEntrySchema = z.object({
  stage: z.enum(['prospect', 'warm_lead']),
  entityId: z.string().uuid(),
  picId: z.string().uuid(),
});

// Closing an open inquiry as Lost. The reason feeds the loss-reason reports.
export const MarkInquiryLostSchema = z.object({
  inquiryId: z.string().uuid(),
  reason: z.string().trim().min(3).max(500),
});

export const AddInquiryToWarmLeadsSchema = z.object({
  inquiryId: z.string().uuid(),
});

export const BulkRemovedEntriesSchema = z.object({
  text: z.string().trim().min(1).max(50000),
  reason: z.string().trim().max(500).optional(),
  blockCompany: z.boolean().optional().default(false),
});

export const ValidateInquiryTicketSchema = z.object({
  approved: z.boolean(),
  rejectionReason: z.string().trim().min(3).max(1000).optional(),
  altContainerSizeId: z.string().uuid().optional(),
  altContainerConditionId: z.string().uuid().optional(),
  altQuantity: z.coerce.number().int().min(1).optional(),
  altAskingPrice: z.coerce.number().min(0).optional(),
  altNotes: z.string().trim().max(1000).optional(),
}).refine(data => data.approved || !!data.rejectionReason, {
  message: 'A reason is required to reject an inquiry ticket',
  path: ['rejectionReason'],
});

export const UpdateLeadCellSchema = z.object({
  stage: z.enum(['prospect', 'warm_lead']),
  entityId: z.string().uuid(),
  field: z.enum([
    'company',
    'contact',
    'phone',
    'phone2',
    'emailAddr',
    'email2',
    'country',
    'state',
    'city',
    'address',
    'industry',
    'territory',
    'cat',
    'sms',
    'email',
    'pic',
    'notes',
  ]),
  value: z.string().nullable().optional(),
  // For a contact or company that other records also use: 'everywhere' edits the shared
  // record, 'this' (contacts only) gives this row its own copy. Left out, the server
  // refuses with SHARED_RECORD so the sheet can ask.
  scope: z.enum(['everywhere', 'this']).optional(),
}).superRefine((data, context) => {
  if (data.stage === 'warm_lead' && ['cat', 'sms', 'email', 'territory'].includes(data.field)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['field'],
      message: `${data.field} is not editable for Warm Leads`,
    });
  }
  if (['emailAddr', 'email2'].includes(data.field) && data.value && data.value.trim()) {
    if (!data.value.includes('@')) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['value'],
        message: 'Email must contain an "@"',
      });
    }
  }
});

export type CreateInquiryPayload = z.infer<typeof CreateInquirySchema>;
export type CreateManualWarmLeadPayload = z.infer<typeof CreateManualWarmLeadSchema>;
export type CreateManualInquiryPayload = z.infer<typeof CreateManualInquirySchema>;
export type CreateManualProspectPayload = z.infer<typeof CreateManualProspectSchema>;
export type AssignPicToEntryPayload = z.infer<typeof AssignPicToEntrySchema>;
export type BulkRemovedEntriesPayload = z.infer<typeof BulkRemovedEntriesSchema>;
export type ValidateInquiryTicketPayload = z.infer<typeof ValidateInquiryTicketSchema>;
export type UpdateLeadCellPayload = z.infer<typeof UpdateLeadCellSchema>;
