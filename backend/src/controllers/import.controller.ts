import { Request, Response } from 'express';
import { BulkImportPayloadSchema } from '../schemas/import.schema';
import { ImportService } from '../services/import.service';
import { ImportModesService } from '../services/import-modes.service';
import { supabaseAdmin } from '../config/supabase';
import { randomUUID } from 'node:crypto';

export class ImportController {
  static async processImport(req: Request, res: Response) {
    try {
      const payload = BulkImportPayloadSchema.parse(req.body);

      if (payload.mode !== 'append') {
        const data = await ImportModesService.applyToExisting(payload.rows, payload.mode, {
          userId: req.auth!.user.id,
          picId: req.auth?.profile.pic_id ?? null,
          isAdmin: req.auth?.profile.role === 'admin',
        }, payload.row_offset ?? 0, {
          // The browser sends one id for every chunk of a sheet, so history shows one entry per file.
          batchId: payload.batch_id ?? randomUUID(),
          filename: payload.filename,
        });
        res.json({ success: true, data });
        return;
      }

      const results = await ImportService.processBulkImport(
        payload.rows,
        req.auth!.user.id,
        payload.batch_id,
        payload.filename,
      );

      res.json({
        success: true,
        data: results
      });
    } catch (error: any) {
      res.status(400).json({
        success: false,
        error: { message: error.message }
      });
    }
  }

  static async getConflicts(req: Request, res: Response) {
    try {
      // Rows hold the raw spreadsheet data, so non-admins see only their own imports.
      const isAdmin = req.auth?.profile.role === 'admin';
      let query = supabaseAdmin
        .from('import_rows')
        .select(isAdmin ? '*' : '*, batch:import_batches!inner(created_by)')
        .in('status', ['conflict', 'error']);
      if (!isAdmin) query = query.eq('batch.created_by', req.auth!.user.id);

      const { data, error } = await query.order('created_at', { ascending: false });

      if (error) throw error;

      res.json({ success: true, data });
    } catch (error: any) {
      res.status(500).json({ success: false, error: { message: error.message } });
    }
  }
}
