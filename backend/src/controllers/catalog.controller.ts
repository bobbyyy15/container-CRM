import { Request, Response } from 'express';
import { supabaseAdmin, supabaseDynamic } from '../config/supabase';
import { CATALOG, isCatalogKind, cleanCatalogName, describeUsage } from '../services/catalog.rules';

export class CatalogController {
  static async getSizes(req: Request, res: Response) {
    try {
      const { data, error } = await supabaseAdmin.from('container_sizes').select('*').order('name');
      if (error) throw error;
      res.json({ success: true, data });
    } catch (error: any) {
      res.status(500).json({ success: false, error: { message: error.message } });
    }
  }

  static async getConditions(req: Request, res: Response) {
    try {
      const { data, error } = await supabaseAdmin.from('container_conditions').select('*').order('name');
      if (error) throw error;
      res.json({ success: true, data });
    } catch (error: any) {
      res.status(500).json({ success: false, error: { message: error.message } });
    }
  }

  static async getCategories(req: Request, res: Response) {
    try {
      const { data, error } = await supabaseAdmin.from('container_categories').select('*').order('name');
      if (error) throw error;
      res.json({ success: true, data });
    } catch (error: any) {
      res.status(500).json({ success: false, error: { message: error.message } });
    }
  }
}

/**
 * Admin-only catalog maintenance: add an entry, or delete one nothing uses. See
 * catalog.rules for why renaming is deliberately absent.
 */
export class CatalogAdminController {
  static async create(req: Request, res: Response) {
    const kind = String(req.params.kind);
    if (!isCatalogKind(kind)) return res.status(404).json({ success: false, error: { message: 'Unknown catalog list.' } });
    const config = CATALOG[kind];
    const name = cleanCatalogName(req.body?.name);
    if (!name) return res.status(400).json({ success: false, error: { message: `A ${config.label} name of 1-60 characters is required.` } });

    const row: { name: string; code?: string } = { name };
    if (kind === 'categories') {
      const code = String(req.body?.code ?? '').trim().toUpperCase();
      if (code) row.code = code.slice(0, 10);
    }

    try {
      // Names are unique case-sensitively in the database; refuse a case-only duplicate too,
      // since "40ft hc" next to "40ft HC" is the same thing to everyone reading the list.
      const { data: existing, error: lookupError } = await supabaseAdmin
        .from(config.table).select('id, name').ilike('name', name.replace(/[%_\\]/g, '\\$&'));
      if (lookupError) throw lookupError;
      if ((existing ?? []).length > 0) {
        return res.status(409).json({ success: false, error: { message: `"${existing![0].name}" is already in the catalog.` } });
      }
      const { data, error } = await supabaseAdmin.from(config.table).insert(row as any).select('*').single();
      if (error) throw error;
      res.status(201).json({ success: true, data });
    } catch (error: any) {
      res.status(400).json({ success: false, error: { message: error.message } });
    }
  }

  static async remove(req: Request, res: Response) {
    const kind = String(req.params.kind);
    if (!isCatalogKind(kind)) return res.status(404).json({ success: false, error: { message: 'Unknown catalog list.' } });
    const config = CATALOG[kind];
    const id = String(req.params.id);

    try {
      const { data: entry, error: entryError } = await supabaseAdmin
        .from(config.table).select('id, name').eq('id', id).maybeSingle();
      if (entryError) throw entryError;
      if (!entry) return res.status(404).json({ success: false, error: { message: `That ${config.label} no longer exists.` } });

      const counts = await Promise.all(config.references.map(async ref => {
        const { count, error } = await supabaseDynamic
          .from(ref.table)
          .select('id', { count: 'exact', head: true })
          .eq(ref.column, ref.kind === 'id' ? entry.id : entry.name);
        if (error) throw error;
        return { label: ref.label, count: count ?? 0 };
      }));
      const usage = describeUsage(counts);
      if (usage) {
        return res.status(409).json({ success: false, error: { message: `"${entry.name}" cannot be deleted. ${usage}` } });
      }

      const { error } = await supabaseAdmin.from(config.table).delete().eq('id', entry.id);
      if (error) throw error;
      res.json({ success: true, message: `"${entry.name}" deleted.` });
    } catch (error: any) {
      res.status(400).json({ success: false, error: { message: error.message } });
    }
  }
}
