import type { Request } from 'express';
import { supabaseAdmin } from '../config/supabase';

/**
 * Which PICs' records the caller may open, beyond their own.
 *
 * Admins see every PIC. A sales manager sees their own PIC, plus any PIC an admin
 * granted them on the Users page (migration 083). Grants cover Prospects and Warm
 * leads only; every other screen stays on the caller's own PIC.
 */

export type PicGrant = {
  pic_id: string;
  pic_name: string;
  can_edit: boolean;
  expires_at: string | null;
};

/** Thrown when the caller can't open or change a record. Carries its HTTP status. */
export class AccessError extends Error {
  constructor(message: string, public status: 403 | 404) {
    super(message);
  }
}

const grantsByRequest = new WeakMap<Request, Promise<PicGrant[]>>();

const fetchGrants = async (profileId: string): Promise<PicGrant[]> => {
  const { data, error } = await supabaseAdmin
    .from('pic_access_grants')
    .select('pic_id, can_edit, expires_at, pics!inner ( name, status )')
    .eq('grantee_profile_id', profileId)
    .eq('pics.status', 'active')
    .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`);
  if (error) {
    // Fail closed: without the grants table the caller just sees their own PIC.
    console.error('pic_access_grants lookup failed', error.message);
    return [];
  }
  return (data ?? []).map((g: any) => ({
    pic_id: g.pic_id,
    pic_name: g.pics?.name ?? 'Unknown PIC',
    can_edit: Boolean(g.can_edit),
    expires_at: g.expires_at ?? null,
  }));
};

/** The caller's active grants, looked up once per request. Only sales managers have any. */
export const loadPicGrants = (req: Request): Promise<PicGrant[]> => {
  const auth = req.auth;
  if (!auth || auth.profile.role !== 'sales_manager') return Promise.resolve([]);
  let pending = grantsByRequest.get(req);
  if (!pending) {
    pending = fetchGrants(auth.profile.id);
    grantsByRequest.set(req, pending);
  }
  return pending;
};

const isAdmin = (req: Request) => req.auth?.profile.role === 'admin';
const ownPic = (req: Request) => req.auth?.profile.pic_id ?? null;

/** May the caller open this PIC's Prospects and Warm leads? */
export const canViewPic = async (req: Request, picId: string | null | undefined): Promise<boolean> => {
  if (isAdmin(req)) return true;
  if (!picId) return false;
  if (picId === ownPic(req)) return true;
  return (await loadPicGrants(req)).some(g => g.pic_id === picId);
};

/** May the caller work (edit, move, remove) this PIC's Prospects and Warm leads? */
export const canEditPic = async (req: Request, picId: string | null | undefined): Promise<boolean> => {
  if (isAdmin(req)) return true;
  if (!picId) return false;
  if (picId === ownPic(req)) return true;
  return (await loadPicGrants(req)).some(g => g.pic_id === picId && g.can_edit);
};

const STAGE_TABLE = {
  prospect: { table: 'prospect_clients', label: 'Prospect', grantsApply: true },
  warm_lead: { table: 'warm_leads', label: 'Warm lead', grantsApply: true },
  inquiry: { table: 'inquiries', label: 'Inquiry', grantsApply: false },
  quotation: { table: 'quotations', label: 'Quotation', grantsApply: false },
} as const;

export type AccessStage = keyof typeof STAGE_TABLE;

/**
 * Refuse unless the caller may change this record: an admin, its owner, or (for
 * Prospects and Warm leads) someone with an edit grant on its PIC. Someone who
 * can't even view the record gets the same "not found" as a missing one.
 */
export const assertCanEditRecord = async (req: Request, stage: AccessStage, id: string): Promise<void> => {
  const { table, label, grantsApply } = STAGE_TABLE[stage];
  if (isAdmin(req)) return;

  const { data, error } = await supabaseAdmin.from(table).select('pic_id').eq('id', id).maybeSingle();
  if (error) throw error;
  const picId: string | null = (data as { pic_id: string | null } | null)?.pic_id ?? null;
  const own = ownPic(req);

  if (data && picId && picId === own) return;
  if (data && grantsApply) {
    if (await canEditPic(req, picId)) return;
    if (await canViewPic(req, picId)) {
      throw new AccessError(`You have view-only access to this ${label.toLowerCase()}.`, 403);
    }
  }
  throw new AccessError(`${label} not found.`, 404);
};
