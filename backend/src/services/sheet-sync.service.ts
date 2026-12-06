import { supabaseAdmin, supabaseDynamic } from '../config/supabase';
import type { ImportRow } from '../schemas/import.schema';
import { googleSheetsError, sheetsClientFor } from './google-sheets-client';
import { ImportService } from './import.service';
import { planRowChanges } from './import-modes.rules';
import { applyChanges, currentValues, FIELD_LABELS, PROSPECT_SELECT } from './import-modes.service';
import {
  parseSheet,
  planSync,
  toImportRow,
  toSheetValues,
  type FieldValues,
  type Snapshot,
} from './sheet-sync.rules';

/**
 * Two-way sync between a user's own active prospects and a Google Sheet in their Drive.
 * The decisions are in sheet-sync.rules.ts; this file reads and writes both sides.
 *
 * google_sheet_links (migration 076) is reached through supabaseDynamic until that
 * migration is applied and the database types are regenerated.
 */

const TAB = 'Prospects';
const PAGE = 1000;
const CONCURRENCY = 6;
const MAX_NEW_ROWS = 5000;

type Actor = { userId: string; picId: string | null };

type LinkRow = {
  profile_id: string;
  pic_id: string;
  spreadsheet_id: string;
  spreadsheet_url: string;
  snapshot: Snapshot;
  last_synced_at: string | null;
};

const requirePic = (actor: Actor) => {
  if (!actor.picId) {
    throw new Error('Your account is not linked to an active PIC, so you have no prospects to sync. Ask an admin to link your profile to a PIC first.');
  }
  return actor.picId;
};

/** Every active prospect of one PIC, with the values the sheet shows for it, by company name. */
const loadProspects = async (picId: string) => {
  const prospects = new Map<string, { prospect: any; values: FieldValues }>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabaseAdmin
      .from('prospect_clients')
      .select(PROSPECT_SELECT)
      .eq('pic_id', picId)
      .eq('lifecycle_status', 'active')
      .order('id')
      .range(from, from + PAGE - 1);
    if (error) throw error;
    for (const p of data ?? []) prospects.set(p.id, { prospect: p, values: currentValues(p) });
    if (!data || data.length < PAGE) break;
  }
  return prospects;
};

const sortedForSheet = (prospects: Map<string, { values: FieldValues }>) =>
  [...prospects.entries()]
    .map(([id, { values }]) => ({ id, values }))
    .sort((a, b) => (a.values.company ?? '').localeCompare(b.values.company ?? '') || a.id.localeCompare(b.id));

const snapshotOf = (prospects: Map<string, { values: FieldValues }>): Snapshot =>
  Object.fromEntries([...prospects.entries()].map(([id, { values }]) => [id, values]));

const getLink = async (userId: string): Promise<LinkRow | null> => {
  const { data, error } = await supabaseDynamic
    .from('google_sheet_links')
    .select('profile_id, pic_id, spreadsheet_id, spreadsheet_url, snapshot, last_synced_at')
    .eq('profile_id', userId)
    .maybeSingle();
  if (error) throw error;
  return (data as LinkRow | null) ?? null;
};

/** Replaces the tab's contents with the CRM's prospects. */
const writeSheet = async (sheets: Awaited<ReturnType<typeof sheetsClientFor>>, spreadsheetId: string, values: string[][]) => {
  await sheets.spreadsheets.values.clear({ spreadsheetId, range: TAB });
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `${TAB}!A1`,
    // RAW: a cell beginning with "=" is stored as text, never run as a formula.
    valueInputOption: 'RAW',
    requestBody: { values },
  });
};

export class SheetSyncService {
  static async status(actor: Actor) {
    const link = await getLink(actor.userId);
    if (!link) return { linked: false as const };
    return { linked: true as const, url: link.spreadsheet_url, lastSyncedAt: link.last_synced_at };
  }

  /** Creates the spreadsheet in the user's Drive and fills it. A second call returns the existing link. */
  static async link(actor: Actor) {
    const picId = requirePic(actor);
    const existing = await getLink(actor.userId);
    if (existing) return { linked: true as const, url: existing.spreadsheet_url, lastSyncedAt: existing.last_synced_at, created: false };

    const prospects = await loadProspects(picId);
    const sheets = await sheetsClientFor(actor.userId);
    let spreadsheetId: string;
    let url: string;
    try {
      const created = await sheets.spreadsheets.create({
        requestBody: {
          properties: { title: 'Container CRM - My prospects' },
          sheets: [{ properties: { title: TAB, gridProperties: { frozenRowCount: 1, frozenColumnCount: 2 } } }],
        },
      });
      spreadsheetId = created.data.spreadsheetId!;
      url = created.data.spreadsheetUrl ?? `https://docs.google.com/spreadsheets/d/${spreadsheetId}`;
      const sheetId = created.data.sheets?.[0]?.properties?.sheetId ?? 0;

      await writeSheet(sheets, spreadsheetId, toSheetValues(sortedForSheet(prospects)));
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: {
          requests: [
            {
              repeatCell: {
                range: { sheetId, startRowIndex: 0, endRowIndex: 1 },
                cell: { userEnteredFormat: { textFormat: { bold: true } } },
                fields: 'userEnteredFormat.textFormat.bold',
              },
            },
            // The CRM ID ties each row to its prospect. A warning (not a hard lock) asks
            // people not to edit it, so a pasted-over ID is a deliberate act.
            {
              addProtectedRange: {
                protectedRange: {
                  range: { sheetId, startColumnIndex: 0, endColumnIndex: 1 },
                  description: 'CRM ID: links each row to its prospect. Leave it blank on a new row.',
                  warningOnly: true,
                },
              },
            },
          ],
        },
      });
    } catch (err) {
      throw googleSheetsError(err, 'Creating the Google Sheet');
    }

    const now = new Date().toISOString();
    const { error } = await supabaseDynamic.from('google_sheet_links').insert({
      profile_id: actor.userId,
      pic_id: picId,
      spreadsheet_id: spreadsheetId,
      spreadsheet_url: url,
      snapshot: snapshotOf(prospects),
      last_synced_at: now,
    });
    if (error) throw new Error(`The sheet was created but could not be linked: ${error.message}`);
    return { linked: true as const, url, lastSyncedAt: now, created: true, rowCount: prospects.size };
  }

  /** Forgets the link. The spreadsheet stays in the user's Drive. */
  static async unlink(actor: Actor) {
    const { error } = await supabaseDynamic.from('google_sheet_links').delete().eq('profile_id', actor.userId);
    if (error) throw error;
    return { linked: false as const };
  }

  /**
   * Reads the sheet, writes the sheet's edits to the CRM (the CRM wins a conflict),
   * imports new rows, then rewrites the sheet from the CRM and stores the new snapshot.
   */
  static async sync(actor: Actor) {
    const picId = requirePic(actor);
    const link = await getLink(actor.userId);
    if (!link) throw new Error('Link a Google Sheet first.');
    if (link.pic_id !== picId) {
      throw new Error('Your PIC has changed since this sheet was linked. Unlink it and link again.');
    }

    const sheets = await sheetsClientFor(actor.userId);
    let sheetValues: unknown[][];
    try {
      const response = await sheets.spreadsheets.values.get({
        spreadsheetId: link.spreadsheet_id,
        range: TAB,
        valueRenderOption: 'FORMATTED_VALUE',
      });
      sheetValues = (response.data.values ?? []) as unknown[][];
    } catch (err: any) {
      if (err?.code === 400) {
        throw new Error(`The linked sheet has no tab named "${TAB}". Rename the tab back, or unlink and link again.`);
      }
      throw googleSheetsError(err, 'Reading the Google Sheet');
    }

    const before = await loadProspects(picId);
    const plan = planSync(
      new Map([...before.entries()].map(([id, entry]) => [id, entry.values])),
      parseSheet(sheetValues),
      link.snapshot ?? {},
    );
    if (plan.newRows.length > MAX_NEW_ROWS) {
      throw new Error(`The sheet has ${plan.newRows.length} new rows; a sync adds at most ${MAX_NEW_ROWS}. Use Import for a list that size.`);
    }

    // 1. Sheet edits into the CRM, through the same rules an import uses: fixed lists are
    //    matched, a bad email is refused, and Company and Category are never emptied.
    const companyOf = (id: string) => before.get(id)?.values.company ?? '';
    const notApplied: { row: number; company: string; field: string; value: string; reason: string }[] = [];
    const failed: { row: number; company: string; message: string }[] = [];
    let prospectsUpdated = 0;
    for (let start = 0; start < plan.updates.length; start += CONCURRENCY) {
      await Promise.all(plan.updates.slice(start, start + CONCURRENCY).map(async update => {
        const entry = before.get(update.id)!;
        const sheetRow = toImportRow({ ...entry.values, ...update.fields });
        const { changes, ignored } = planRowChanges(sheetRow, entry.values, 'replace_existing');
        // Only the fields the sheet changed: an odd value already in the CRM is not news.
        for (const item of ignored.filter(i => i.field in update.fields)) {
          notApplied.push({ row: update.row, company: companyOf(update.id), field: FIELD_LABELS[item.field], value: item.value, reason: item.reason });
        }
        for (const field of Object.keys(update.fields)) {
          // replace_existing leaves Company and Category alone when the sheet blanks them.
          if ((field === 'company' || field === 'cat') && !update.fields[field as 'company' | 'cat']) {
            notApplied.push({ row: update.row, company: companyOf(update.id), field: FIELD_LABELS[field as 'company'], value: '', reason: 'it cannot be empty' });
          }
        }
        if (!changes.length) return;
        try {
          await applyChanges(entry.prospect, changes, actor.userId, 'prospect_sheet_synced');
          prospectsUpdated += 1;
        } catch (err: any) {
          failed.push({ row: update.row, company: companyOf(update.id), message: String(err?.message ?? 'Could not save this row') });
        }
      }));
    }

    // 2. New rows through the normal import, with its duplicate and suppression checks.
    let imported: Record<string, unknown> | null = null;
    if (plan.newRows.length) {
      imported = await ImportService.processBulkImport(
        plan.newRows.map(row => toImportRow(row.values) as ImportRow),
        actor.userId,
        undefined,
        'Google Sheet sync',
      ) as Record<string, unknown>;
    }

    // 3. The sheet becomes the CRM again, and that is the new agreed snapshot.
    const after = await loadProspects(picId);
    try {
      await writeSheet(sheets, link.spreadsheet_id, toSheetValues(sortedForSheet(after)));
    } catch (err) {
      throw googleSheetsError(err, 'Writing the Google Sheet (the CRM changes above were saved)');
    }
    const now = new Date().toISOString();
    const { error } = await supabaseDynamic
      .from('google_sheet_links')
      .update({ snapshot: snapshotOf(after), last_synced_at: now })
      .eq('profile_id', actor.userId);
    if (error) throw new Error(`The sync finished but its record could not be saved: ${error.message}`);

    return {
      url: link.spreadsheet_url,
      lastSyncedAt: now,
      rowCount: after.size,
      prospectsUpdated,
      conflicts: plan.conflicts.map(c => ({
        row: c.row, company: companyOf(c.id), field: FIELD_LABELS[c.field], crm: c.crm, sheet: c.sheet,
      })),
      notApplied,
      failed,
      imported,
      unknownRows: plan.unknownRows.length,
      duplicateRows: plan.duplicateRows.map(d => ({ row: d.row, firstRow: d.firstRow })),
      restoredRows: plan.missingFromSheet,
    };
  }
}
