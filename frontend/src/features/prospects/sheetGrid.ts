/**
 * Spreadsheet behaviour for the Prospect / Warm Lead sheet that does not need React:
 * reading a pasted block, deciding which cells it lands in, which values a column accepts,
 * and ordering rows. Kept apart from the screen so the rules are easy to read and check.
 */

export type Bounds = { r1: number; r2: number; c1: number; c2: number }
export type CellWrite = { r: number; c: number; value: string }

/** Columns that are never written from the grid: derived, or not stored on the row. */
export const READ_ONLY_FIELDS = new Set(['added', 'entryPath'])

/** Columns a Warm Lead does not carry, so they cannot be edited there. */
export const PROSPECT_ONLY_FIELDS = new Set(['cat', 'sms', 'email', 'territory'])

/** Columns that may be emptied with Delete. The rest always need a value. */
export const CLEARABLE_FIELDS = new Set([
  'industry', 'territory', 'country', 'state', 'city', 'contact',
  'phone', 'phone2', 'emailAddr', 'email2', 'address', 'notes',
])

/** Columns limited to a fixed list; anything else pasted into them is refused. */
export const ENUM_FIELDS: Record<string, string[]> = {
  cat: ['Proceed', 'Removed'],
  sms: ['Call/Text', 'Calls Only', 'Text Only'],
  email: ['Available', 'Unavailable', 'Warning', 'Mail Delivery Report', 'Bounced', 'Hard Bounce', 'Soft Bounce', 'Unsubscribed', 'Spam Complaint'],
}

export const isEditableField = (field: string, mode: 'prospect' | 'warm') =>
  !READ_ONLY_FIELDS.has(field) && !(mode === 'warm' && PROSPECT_ONLY_FIELDS.has(field))

/** Fields edited through a dropdown rather than by typing. */
export const isPickerField = (field: string) => field in ENUM_FIELDS || field === 'pic'

/**
 * The value a column will store for `raw`, or null when the column cannot take it.
 * Fixed-list columns accept their options case-insensitively and return the canonical
 * spelling.
 */
export const acceptValue = (field: string, raw: string): string | null => {
  const value = raw.trim()
  const options = ENUM_FIELDS[field]
  if (options) return options.find(o => o.toLowerCase() === value.toLowerCase()) ?? null
  if ((field === 'emailAddr' || field === 'email2') && value && !value.includes('@')) return null
  if (!value && !CLEARABLE_FIELDS.has(field)) return null
  return value
}

/** A clipboard block as rows of cells. Spreadsheets end a copy with a newline; drop it. */
export const parseClipboardGrid = (text: string): string[][] => {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop()
  return lines.map(line => line.split('\t'))
}

/**
 * Where a pasted block goes, as a spreadsheet would put it:
 * - one value fills the whole selection;
 * - one row pasted over a taller selection repeats down it (fill-down);
 * - one column pasted over a wider selection repeats across it;
 * - anything else lands with its top-left at the selection's top-left, clipped to the grid.
 */
export const planPaste = (matrix: string[][], bounds: Bounds, rowCount: number, colCount: number): CellWrite[] => {
  const writes: CellWrite[] = []
  const height = matrix.length
  const width = Math.max(...matrix.map(row => row.length))
  const selHeight = bounds.r2 - bounds.r1 + 1
  const selWidth = bounds.c2 - bounds.c1 + 1

  const fillRows = height === 1 && selHeight > 1 ? selHeight : height
  const fillCols = width === 1 && selWidth > 1 ? selWidth : width

  for (let dr = 0; dr < fillRows; dr++) {
    for (let dc = 0; dc < fillCols; dc++) {
      const r = bounds.r1 + dr
      const c = bounds.c1 + dc
      if (r >= rowCount || c >= colCount) continue
      const source = matrix[height === 1 ? 0 : dr]
      const value = source?.[width === 1 ? 0 : dc]
      if (value === undefined) continue
      writes.push({ r, c, value })
    }
  }
  return writes
}

/** Compares two cell values: numbers and dates by value, text naturally ("Unit 2" < "Unit 10"). Blanks sort last. */
export const compareCells = (a: string, b: string): number => {
  const blankA = !a.trim()
  const blankB = !b.trim()
  if (blankA || blankB) return blankA === blankB ? 0 : blankA ? 1 : -1
  const dateA = Date.parse(a)
  const dateB = Date.parse(b)
  if (!Number.isNaN(dateA) && !Number.isNaN(dateB) && /\d{4}/.test(a) && /\d{4}/.test(b)) return dateA - dateB
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
}

/** Case-insensitive "contains" across a list of filters, one per column. */
export const matchesColumnFilters = (filters: Record<string, string>, valueOf: (field: string) => string) =>
  Object.entries(filters).every(([field, term]) => !term || valueOf(field).toLowerCase().includes(term.toLowerCase()))
