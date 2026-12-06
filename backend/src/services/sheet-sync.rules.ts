/**
 * Two-way sync between a user's Prospect list and a Google Sheet they linked.
 *
 * The sheet holds one row per prospect, keyed by a "CRM ID" column. A sync compares, cell
 * by cell, three values: the CRM's, the sheet's, and the snapshot both agreed on at the
 * end of the last sync. Whichever side moved away from the snapshot changed that cell:
 *
 *   sheet changed, CRM did not   -> the sheet's value is written to the CRM
 *   CRM changed, sheet did not   -> the CRM's value goes to the sheet
 *   both changed to different values -> conflict: the CRM value wins, and it is reported
 *
 * Rows without a CRM ID are new prospects and go through the normal import. A prospect
 * whose row was deleted from the sheet is not deleted from the CRM; it comes back on the
 * next write. Nothing in this module touches the database or Google.
 */
import { IMPORT_FIELD_COLUMNS, type ImportField } from './import-modes.rules';

export const ID_HEADER = 'CRM ID';

/** The sheet's columns after the CRM ID, in order, with the header each one carries. */
export const SHEET_FIELDS: { field: ImportField; header: string }[] = [
  { field: 'company', header: 'Company' },
  { field: 'contact', header: 'Contact' },
  { field: 'phone', header: 'Phone' },
  { field: 'phone2', header: 'Phone 2' },
  { field: 'emailAddr', header: 'Email' },
  { field: 'email2', header: 'Email 2' },
  { field: 'country', header: 'Country' },
  { field: 'state', header: 'State' },
  { field: 'city', header: 'City' },
  { field: 'address', header: 'Address' },
  { field: 'industry', header: 'Industry' },
  { field: 'territory', header: 'Service Locations' },
  { field: 'cat', header: 'Category' },
  { field: 'sms', header: 'SMS' },
  { field: 'email', header: 'Email Deliverability' },
];

export type FieldValues = Partial<Record<ImportField, string>>;
export type Snapshot = Record<string, FieldValues>;

export type SheetRow = { row: number; id: string | null; values: FieldValues };

const clean = (value: unknown) => String(value ?? '').trim();

/** The header row plus one row per prospect, ready to write to the sheet. */
export const toSheetValues = (prospects: { id: string; values: FieldValues }[]): string[][] => [
  [ID_HEADER, ...SHEET_FIELDS.map(f => f.header)],
  ...prospects.map(p => [p.id, ...SHEET_FIELDS.map(f => clean(p.values[f.field]))]),
];

/**
 * Reads the sheet back. Columns are found by header, so people may reorder them; a column
 * whose header is not recognized is ignored. Row numbers are the sheet's own (row 2 is the
 * first prospect). Blank rows are skipped.
 */
export const parseSheet = (values: unknown[][]): SheetRow[] => {
  const header = (values[0] ?? []).map(cell => clean(cell).toLowerCase());
  const idIndex = header.indexOf(ID_HEADER.toLowerCase());
  if (idIndex < 0) {
    throw new Error(`The linked sheet has no "${ID_HEADER}" column in its first row. Restore it, or unlink and link again to start a fresh sheet.`);
  }
  const fieldIndex = SHEET_FIELDS
    .map(f => ({ field: f.field, index: header.indexOf(f.header.toLowerCase()) }))
    .filter(f => f.index >= 0);

  const rows: SheetRow[] = [];
  values.slice(1).forEach((cells, i) => {
    const id = clean(cells[idIndex]) || null;
    const rowValues: FieldValues = {};
    for (const { field, index } of fieldIndex) rowValues[field] = clean(cells[index]);
    if (!id && Object.values(rowValues).every(v => !v)) return;
    rows.push({ row: i + 2, id, values: rowValues });
  });
  return rows;
};

export type Conflict = { row: number; id: string; field: ImportField; crm: string; sheet: string };

export type SyncPlan = {
  /** Sheet edits to write to the CRM, by prospect id. */
  updates: { id: string; row: number; fields: FieldValues }[];
  conflicts: Conflict[];
  /** Rows with no CRM ID: new prospects, to import. */
  newRows: SheetRow[];
  /** Rows whose CRM ID is not one of this user's active prospects. Dropped on the next write. */
  unknownRows: { row: number; id: string }[];
  /** Later rows that repeat an earlier row's CRM ID. Only the first is used. */
  duplicateRows: { row: number; id: string; firstRow: number }[];
  /** Prospects with no row in the sheet. They are written back, never deleted from the CRM. */
  missingFromSheet: number;
};

/** Compares the CRM, the sheet and the last snapshot, cell by cell. */
export const planSync = (
  crm: Map<string, FieldValues>,
  sheet: SheetRow[],
  snapshot: Snapshot,
): SyncPlan => {
  const plan: SyncPlan = { updates: [], conflicts: [], newRows: [], unknownRows: [], duplicateRows: [], missingFromSheet: 0 };
  const seen = new Map<string, number>();

  for (const row of sheet) {
    if (!row.id) {
      if (clean(row.values.company)) plan.newRows.push(row);
      continue;
    }
    if (seen.has(row.id)) {
      plan.duplicateRows.push({ row: row.row, id: row.id, firstRow: seen.get(row.id)! });
      continue;
    }
    seen.set(row.id, row.row);

    const current = crm.get(row.id);
    if (!current) {
      plan.unknownRows.push({ row: row.row, id: row.id });
      continue;
    }

    const base = snapshot[row.id];
    const fields: FieldValues = {};
    for (const { field } of SHEET_FIELDS) {
      if (!(field in row.values)) continue; // column removed from the sheet: no opinion
      const sheetValue = clean(row.values[field]);
      const crmValue = clean(current[field]);
      if (sheetValue === crmValue) continue;

      const baseValue = base ? clean(base[field]) : undefined;
      const sheetChanged = baseValue === undefined || sheetValue !== baseValue;
      const crmChanged = baseValue === undefined || crmValue !== baseValue;
      if (sheetChanged && !crmChanged) fields[field] = sheetValue;
      else if (sheetChanged && crmChanged) plan.conflicts.push({ row: row.row, id: row.id, field, crm: crmValue, sheet: sheetValue });
      // Only the CRM changed: the write at the end of the sync carries it to the sheet.
    }
    if (Object.keys(fields).length) plan.updates.push({ id: row.id, row: row.row, fields });
  }

  for (const id of crm.keys()) if (!seen.has(id)) plan.missingFromSheet += 1;
  return plan;
};

/** A sheet row in the import's column names, for a new prospect or for planRowChanges. */
export const toImportRow = (values: FieldValues): Record<string, string> => {
  const row: Record<string, string> = {};
  for (const [field, column] of Object.entries(IMPORT_FIELD_COLUMNS)) {
    const value = values[field as ImportField];
    if (value !== undefined) row[column] = value;
  }
  return row;
};
