/**
 * Column definitions for the Prospect / Warm Lead spreadsheet.
 */

export type GridColumn = {
  key: string
  label: string
  field: string
  w: number
  badge?: boolean
  mono?: boolean
}

export const buildColumns = (mode: 'prospect' | 'warm'): GridColumn[] => [
  // Company and Contact lead every view and stay frozen while the grid scrolls sideways.
  { key: 'K', label: 'Company', field: 'company', w: 210 },
  { key: 'L', label: 'Contact', field: 'contact', w: 160 },
  { key: 'A', label: 'Date Added', field: 'added', w: 108 },
  { key: 'B', label: 'PIC', field: 'pic', w: 70 },
  ...(mode === 'warm' ? [{ key: 'B2', label: 'Entry Path', field: 'entryPath', w: 112 }] : []),
  { key: 'C', label: 'Category', field: 'cat', w: 90, badge: true },
  { key: 'D', label: 'SMS Deliv.', field: 'sms', w: 100, badge: true },
  { key: 'E', label: 'Email Deliv.', field: 'email', w: 148, badge: true },
  { key: 'F', label: 'Industry', field: 'industry', w: 110 },
  { key: 'G', label: 'Territory', field: 'territory', w: 110 },
  { key: 'H', label: 'Country', field: 'country', w: 120 },
  { key: 'I', label: 'State/Province', field: 'state', w: 120 },
  { key: 'J', label: 'City', field: 'city', w: 108 },
  { key: 'M', label: 'Direct Line', field: 'phone', w: 148, mono: true },
  { key: 'N', label: 'Phone 2', field: 'phone2', w: 140, mono: true },
  { key: 'O', label: 'Email — Active', field: 'emailAddr', w: 200, mono: true },
  { key: 'P', label: 'Email 2', field: 'email2', w: 180, mono: true },
  { key: 'Q', label: 'Address', field: 'address', w: 260 },
]

// Each tab is a real column subset of the columns rather than a decorative label --
// null means "show everything."
export const VIEW_FIELDS: Record<string, string[] | null> = {
  'Standard View':  null,
  'Address Prep':   ['company', 'contact', 'country', 'state', 'city', 'address', 'phone'],
  'Compact Outreach': ['company', 'contact', 'pic', 'cat', 'phone', 'emailAddr'],
}

/** Fields that are derived or system-set and can't be edited in a cell. */
export const READ_ONLY_FIELDS = ['added', 'entryPath']
export const isEditableField = (field: string) => !READ_ONLY_FIELDS.includes(field)
