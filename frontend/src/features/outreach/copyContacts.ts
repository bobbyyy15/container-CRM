/**
 * What the Contact Outreach copy buttons put on the clipboard, and what they leave out.
 *
 * The sheet prepares lists for RingCentral, SMS tools and mail clients, each of which wants
 * a different shape -- one number per line, a comma-separated list, a tab-separated block
 * to paste into a spreadsheet. Whatever the shape, a contact who must not be reached on
 * that channel never makes it into the text, and the caller is told why each one was left
 * out rather than just how many.
 */

export type CopyKind = 'phones' | 'emails' | 'name_phone' | 'name_email' | 'full'
export type CopySeparator = 'newline' | 'comma' | 'semicolon' | 'tab'

export const COPY_SEPARATORS: { key: CopySeparator; label: string }[] = [
  { key: 'newline', label: 'One per line' },
  { key: 'comma', label: 'Comma-separated' },
  { key: 'semicolon', label: 'Semicolon-separated' },
  { key: 'tab', label: 'Tab-separated' },
]

/** The fields of a Contact Outreach row the copy reads. */
export type CopyRow = {
  company?: string | null
  contact?: string | null
  phone?: string | null
  emailAddr?: string | null
  city?: string | null
  state?: string | null
  pic?: string | null
  cat?: string | null
  sms?: string | null
}

export type ExclusionCounts = {
  /** Category Removed: on the suppression list. */
  removed: number
  /** Not Proceed, or the SMS deliverability rules out calls and texts. */
  restricted: number
  /** No phone / no email to copy. */
  incomplete: number
  /** A phone or email that cannot be dialled or delivered as written. */
  invalid: number
}

export type CopyResult = { text: string; copied: number; excluded: ExclusionCounts }

const RECORD_SEPARATOR: Record<CopySeparator, string> = {
  newline: '\n',
  comma: ', ',
  semicolon: '; ',
  tab: '\t',
}

const FIELD_DELIMITER: Record<CopySeparator, string> = {
  newline: '\t',
  comma: ',',
  semicolon: ';',
  tab: '\t',
}

/** A US/Canada number: ten digits, or eleven with the leading country code 1. */
export const isDiallable = (phone: string | null | undefined): boolean => {
  const digits = String(phone ?? '').replace(/\D/g, '')
  return digits.length === 10 || (digits.length === 11 && digits.startsWith('1'))
}

/** Deliberately loose: one @, something on each side, a dot in the domain, no spaces. */
export const isDeliverableEmail = (email: string | null | undefined): boolean =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email ?? '').trim())

const phoneChannelOpen = (row: CopyRow) =>
  row.cat === 'Proceed' && ['Call/Text', 'Calls Only', 'Text Only'].includes(String(row.sms ?? ''))

const nameOf = (row: CopyRow) => (row.contact || row.company || '').trim()

/** Quotes a field that would otherwise split on the delimiter or a line break. */
const quoteField = (value: string, delimiter: string) =>
  value.includes(delimiter) || /["\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value

const FULL_ROW_HEADERS = ['Company', 'Contact', 'Phone', 'Email', 'City', 'State', 'PIC']

/**
 * Builds the clipboard text for `kind`, joined with `separator`.
 *
 * Single values (phones, emails) are joined by the separator. A name with its number or
 * email is one record: one per line its two fields are tab-separated, so it pastes into
 * two spreadsheet columns; in a list it reads "Name <value>". Full rows are always one per
 * line, with a header, and the separator chooses the field delimiter (one-per-line means
 * tab-separated).
 */
export const buildCopy = (rows: CopyRow[], kind: CopyKind, separator: CopySeparator): CopyResult => {
  const excluded: ExclusionCounts = { removed: 0, restricted: 0, incomplete: 0, invalid: 0 }
  const usesPhone = kind === 'phones' || kind === 'name_phone'
  const usesEmail = kind === 'emails' || kind === 'name_email'

  const kept = rows.filter(row => {
    if (row.cat === 'Removed') { excluded.removed++; return false }
    if (usesPhone) {
      if (!phoneChannelOpen(row)) { excluded.restricted++; return false }
      if (!row.phone) { excluded.incomplete++; return false }
      if (!isDiallable(row.phone)) { excluded.invalid++; return false }
    }
    if (usesEmail) {
      if (row.cat !== 'Proceed') { excluded.restricted++; return false }
      if (!row.emailAddr) { excluded.incomplete++; return false }
      if (!isDeliverableEmail(row.emailAddr)) { excluded.invalid++; return false }
    }
    return true
  })

  if (kind === 'full') {
    const delimiter = FIELD_DELIMITER[separator]
    const lines = kept.map(row =>
      [row.company, row.contact, row.phone, row.emailAddr, row.city, row.state, row.pic]
        .map(value => quoteField(String(value ?? ''), delimiter))
        .join(delimiter))
    const text = kept.length > 0 ? [FULL_ROW_HEADERS.join(delimiter), ...lines].join('\n') : ''
    return { text, copied: kept.length, excluded }
  }

  const value = (row: CopyRow) => String((usesPhone ? row.phone : row.emailAddr) ?? '').trim()
  const records = kept.map(row => {
    if (kind === 'phones' || kind === 'emails') return value(row)
    const name = nameOf(row)
    if (!name) return value(row)
    return separator === 'newline' ? `${name}\t${value(row)}` : `${name} <${value(row)}>`
  })
  return { text: records.join(RECORD_SEPARATOR[separator]), copied: records.length, excluded }
}

/** "3 removed, 2 restricted, 1 invalid" -- only the reasons that occurred. */
export const describeExclusions = (excluded: ExclusionCounts): string => {
  const parts = ([
    ['removed', excluded.removed],
    ['channel-restricted', excluded.restricted],
    ['missing contact details', excluded.incomplete],
    ['invalid', excluded.invalid],
  ] as const).filter(([, n]) => n > 0).map(([label, n]) => `${n} ${label}`)
  return parts.length > 0 ? parts.join(', ') : 'none'
}
