/**
 * How an import changes prospects that already exist, for the modes other than Append.
 *
 * A sheet row is matched to an existing prospect by email or phone (either column, either
 * slot on the contact), normalized the same way the database does it. What happens to a
 * matched prospect depends on the mode:
 * - update_matching:  every column the sheet fills in overwrites the record; blank cells
 *                     leave the record alone.
 * - replace_existing: the record takes the sheet's values exactly; a blank cell empties
 *                     the field, where the field may be blank.
 * - fill_empty:       only fields that are empty on the record are filled in.
 * Rows that match no prospect are left out: these modes change records, they never add
 * them. Append adds new rows.
 */

export const IMPORT_MODES = ['append', 'update_matching', 'replace_existing', 'fill_empty'] as const
export type ImportMode = typeof IMPORT_MODES[number]
export type UpdateMode = Exclude<ImportMode, 'append'>

/** The sheet's column for each field the import may change. PIC and Date Added are not changed. */
export const IMPORT_FIELD_COLUMNS = {
  company: 'company_name',
  contact: 'contact_person',
  phone: 'contact_number_direct',
  phone2: 'contact_number_2',
  emailAddr: 'email_active',
  email2: 'email_2',
  country: 'country',
  state: 'state_province',
  city: 'city',
  address: 'address',
  industry: 'industry',
  territory: 'service_locations',
  cat: 'category',
  sms: 'sms_deliverability',
  email: 'email_deliverability',
} as const

export type ImportField = keyof typeof IMPORT_FIELD_COLUMNS

/** Fields a prospect can never have empty; replace_existing leaves them as they are when the sheet is blank. */
const REQUIRED_FIELDS = new Set<ImportField>(['company', 'cat'])

export const normalizeEmail = (value: unknown) => {
  const text = String(value ?? '').trim().toLowerCase()
  return text || null
}

export const normalizePhone = (value: unknown) => {
  const digits = String(value ?? '').replace(/[^0-9]+/g, '')
  return digits || null
}

/** The identities a sheet row can be matched on, as "e:<email>" and "p:<digits>". */
export const rowMatchKeys = (row: Record<string, unknown>) => {
  const keys = new Set<string>()
  for (const column of ['email_active', 'email_2']) {
    const email = normalizeEmail(row[column])
    if (email) keys.add(`e:${email}`)
  }
  for (const column of ['contact_number_direct', 'contact_number_2']) {
    const phone = normalizePhone(row[column])
    if (phone) keys.add(`p:${phone}`)
  }
  return keys
}

/** The same keys for an existing contact. */
export const contactMatchKeys = (contact: Record<string, unknown> | null | undefined) => {
  const keys = new Set<string>()
  if (!contact) return keys
  for (const email of [contact.email_active, contact.email_2]) {
    const normalized = normalizeEmail(email)
    if (normalized) keys.add(`e:${normalized}`)
  }
  for (const phone of [contact.phone_direct, contact.phone_2]) {
    const normalized = normalizePhone(phone)
    if (normalized) keys.add(`p:${normalized}`)
  }
  return keys
}

/** Canonical spelling for the fixed-list columns, or null when the value is not one of them. */
const FIXED_VALUES: Partial<Record<ImportField, string[]>> = {
  cat: ['Proceed', 'Removed'],
  sms: ['Call/Text', 'Calls Only', 'Text Only'],
  email: ['Available', 'Unavailable', 'Warning', 'Mail Delivery Report', 'Bounced', 'Hard Bounce', 'Soft Bounce', 'Unsubscribed', 'Spam Complaint'],
}

const canonical = (field: ImportField, value: string) => {
  const options = FIXED_VALUES[field]
  if (!options) return value
  return options.find(option => option.toLowerCase() === value.toLowerCase()) ?? null
}

const sameValue = (field: ImportField, a: string, b: string) => {
  if (field === 'phone' || field === 'phone2') return normalizePhone(a) === normalizePhone(b)
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}

export type PlannedChange = { field: ImportField; value: string | null; previous: string }
export type PlanResult = { changes: PlannedChange[]; ignored: { field: ImportField; value: string; reason: string }[] }

/**
 * The field changes `mode` makes to a prospect whose current values are `current`
 * (keyed by field, '' when empty). Nothing is returned for a field whose value would not
 * change. A value a fixed-list column cannot take is ignored and reported.
 */
export const planRowChanges = (
  sheetRow: Record<string, unknown>,
  current: Partial<Record<ImportField, string>>,
  mode: UpdateMode,
): PlanResult => {
  const changes: PlannedChange[] = []
  const ignored: PlanResult['ignored'] = []

  for (const [field, column] of Object.entries(IMPORT_FIELD_COLUMNS) as [ImportField, string][]) {
    const raw = String(sheetRow[column] ?? '').trim()
    const previous = String(current[field] ?? '').trim()

    if (!raw) {
      if (mode !== 'replace_existing' || !previous || REQUIRED_FIELDS.has(field)) continue
      changes.push({ field, value: null, previous })
      continue
    }

    const value = canonical(field, raw)
    if (value === null) {
      ignored.push({ field, value: raw, reason: `not one of ${FIXED_VALUES[field]!.join(', ')}` })
      continue
    }
    if ((field === 'emailAddr' || field === 'email2') && !value.includes('@')) {
      ignored.push({ field, value: raw, reason: 'not an email address' })
      continue
    }
    if (mode === 'fill_empty' && previous) continue
    if (previous && sameValue(field, previous, value)) continue
    changes.push({ field, value, previous })
  }

  return { changes, ignored }
}

export type UpdateOutcome = 'updated' | 'unchanged' | 'unmatched' | 'conflict' | 'skipped' | 'error'

export type HistoryRow = {
  row_number: number
  status: Exclude<UpdateOutcome, 'unchanged'>
  reason: string | null
  prospect_id: string | null
  raw_data: Record<string, unknown>
}

export type HistoryCounts = Record<'total' | UpdateOutcome, number>

/**
 * What an update-mode chunk writes to import history (record_prospect_update_batch,
 * migration 075). Every row is counted; unchanged rows are not stored, because they are
 * the bulk of a re-import and leave nothing to review.
 */
export const historyEntries = (
  results: { row: number; outcome: UpdateOutcome; detail: string; prospectId?: string | null }[],
  rows: Record<string, unknown>[],
): { rows: HistoryRow[]; counts: HistoryCounts } => {
  const counts: HistoryCounts = { total: results.length, updated: 0, unchanged: 0, unmatched: 0, conflict: 0, skipped: 0, error: 0 }
  const stored: HistoryRow[] = []
  results.forEach((result, i) => {
    counts[result.outcome] += 1
    if (result.outcome === 'unchanged') return
    stored.push({
      row_number: result.row,
      status: result.outcome,
      reason: result.detail || null,
      prospect_id: result.prospectId ?? null,
      raw_data: rows[i] ?? {},
    })
  })
  return { rows: stored, counts }
}
