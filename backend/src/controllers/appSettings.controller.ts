import { Request, Response } from 'express';
import { supabaseAdmin } from '../config/supabase';
import {
  APP_SETTING_KEYS,
  APP_SETTING_SCHEMAS,
  ADMIN_ONLY_SETTINGS,
  DEFAULT_APP_SETTINGS,
  isAppSettingKey,
  type AppSettings,
} from '../schemas/appSettings.schema';
import { logAdminAction } from '../utils/audit';
import { getExchangeRate } from '../services/exchangeRate.service';

const SECTION_LABEL: Record<keyof AppSettings, string> = {
  documents: 'Quotes and documents',
  reasons: 'Reason lists',
  outreach: 'Outreach email',
  notifications: 'Notifications',
};

/**
 * Every section with its defaults filled in. A stored value that no longer passes
 * its schema (an older shape) falls back to the default rather than breaking pages.
 */
export const readAppSettings = async (): Promise<AppSettings> => {
  const { data, error } = await supabaseAdmin.from('app_settings').select('key, value');
  if (error) throw error;
  const settings: Record<string, unknown> = { ...DEFAULT_APP_SETTINGS };
  for (const row of data ?? []) {
    if (!isAppSettingKey(row.key)) continue;
    const parsed = APP_SETTING_SCHEMAS[row.key].safeParse(row.value);
    if (parsed.success) settings[row.key] = parsed.data;
  }
  return settings as AppSettings;
};

export class AppSettingsController {
  // GET /api/v1/settings/app -- everyone; admin-only sections are left out for others.
  // Also carries the USD to PHP rate (server-managed, read-only, null if never fetched).
  static async get(req: Request, res: Response) {
    try {
      const [settings, exchangeRate] = await Promise.all([readAppSettings(), getExchangeRate()]);
      const isAdmin = req.auth?.profile.role === 'admin';
      const visible = Object.fromEntries(
        APP_SETTING_KEYS.filter(key => isAdmin || !ADMIN_ONLY_SETTINGS.includes(key)).map(key => [key, settings[key]]),
      );
      res.json({ success: true, data: { ...visible, exchange_rate: exchangeRate } });
    } catch (error: any) {
      res.status(500).json({ success: false, error: { message: error.message } });
    }
  }

  // PUT /api/v1/settings/app/:key -- admins only.
  static async update(req: Request, res: Response) {
    try {
      const key = String(req.params.key);
      if (!isAppSettingKey(key)) {
        return res.status(404).json({ success: false, error: { message: `Unknown settings section "${key}".` } });
      }
      const parsed = APP_SETTING_SCHEMAS[key].safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: { message: parsed.error.issues[0]?.message ?? 'Invalid settings.' } });
      }

      const { error } = await supabaseAdmin.from('app_settings').upsert({
        key,
        value: parsed.data,
        updated_by: req.auth!.user.id,
        updated_at: new Date().toISOString(),
      });
      if (error) throw error;

      await logAdminAction(req, {
        action: 'settings.update',
        targetType: 'settings',
        targetId: key,
        summary: `Changed ${SECTION_LABEL[key]} settings`,
        details: parsed.data,
      });
      res.json({ success: true, data: parsed.data });
    } catch (error: any) {
      res.status(500).json({ success: false, error: { message: error.message } });
    }
  }

  // GET /api/v1/admin/audit-log -- the latest admin actions, newest first.
  static async auditLog(req: Request, res: Response) {
    try {
      const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
      const { data, error } = await supabaseAdmin
        .from('admin_audit_log')
        .select('id, action, target_type, target_id, summary, created_at, actor:profiles!actor_id ( full_name, username, email )')
        .order('created_at', { ascending: false })
        .limit(limit);
      if (error) throw error;
      res.json({ success: true, data });
    } catch (error: any) {
      res.status(500).json({ success: false, error: { message: error.message } });
    }
  }
}
