import type { Request } from 'express';
import { supabaseAdmin } from '../config/supabase';
import type { Json } from '../types/database.types';

/**
 * Record an admin action in admin_audit_log (migration 084), shown on System settings.
 * Logging never blocks or fails the action itself.
 */
export const logAdminAction = async (
  req: Request,
  entry: { action: string; summary: string; targetType?: string; targetId?: string | null; details?: unknown },
) => {
  try {
    const { error } = await supabaseAdmin.from('admin_audit_log').insert({
      actor_id: req.auth?.user.id ?? null,
      action: entry.action,
      target_type: entry.targetType ?? null,
      target_id: entry.targetId ?? null,
      summary: entry.summary,
      details: (entry.details ?? null) as Json,
    });
    if (error) throw error;
  } catch (error: any) {
    console.error(JSON.stringify({ level: 'error', event: 'audit_log_failed', requestId: req.requestId, action: entry.action, message: error?.message }));
  }
};
