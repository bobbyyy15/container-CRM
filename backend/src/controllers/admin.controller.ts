import { Request, Response } from 'express';
import { supabaseAdmin } from '../config/supabase';
import { ZodError } from 'zod';
import { UpdateUserSchema, TransferPicSchema, PicGrantSchema } from '../schemas/admin.schema';
import { invalidateLeadIndexCache } from './lead.controller';

// Everything a PIC owns, as [table, owner column]. Must match what transfer_pic (migration 078) moves.
const PIC_OWNED: [string, string][] = [
  ['prospect_clients', 'pic_id'],
  ['warm_leads', 'pic_id'],
  ['inquiries', 'pic_id'],
  ['quotations', 'pic_id'],
  ['sales', 'pic_id'],
  ['customer_accounts', 'owner_pic_id'],
  ['companies', 'account_owner_pic_id'],
];

export class AdminController {
  static async listUsers(req: Request, res: Response) {
    try {
      const { data, error } = await supabaseAdmin
        .from('profiles')
        .select(`
          id, email, username, full_name, role, status, created_at,
          pics ( id, name, status )
        `)
        .order('created_at', { ascending: false });
      if (error) throw error;
      res.json({ success: true, data });
    } catch (error: any) {
      res.status(500).json({ success: false, error: { message: error.message } });
    }
  }

  static async updateUser(req: Request, res: Response) {
    try {
      const targetId = req.params.id as string;
      const payload = UpdateUserSchema.parse(req.body);

      // An admin locking themselves out (demoting their own role, or deactivating their own
      // account) is a real support headache with no self-service recovery -- require a
      // different admin to make that change instead.
      if (targetId === req.auth!.user.id) {
        throw new Error('Use a different admin account to change your own role or status.');
      }

      const { data, error } = await supabaseAdmin
        .from('profiles')
        .update(payload)
        .eq('id', targetId)
        .select('id, email, username, full_name, role, status, created_at')
        .maybeSingle();
      if (error) throw error;
      if (!data) return res.status(404).json({ success: false, error: { message: 'User not found.' } });

      res.json({ success: true, data });
    } catch (error: any) {
      res.status(400).json({ success: false, error: { message: error.message } });
    }
  }

  static async assignPic(req: Request, res: Response) {
    try {
      const targetId = req.params.id as string;
      const { name } = req.body; // if we pass a name, we create a new PIC. if we pass pic_id, we link? Let's just create a new PIC linked to them for simplicity, or find existing.
      if (!name) throw new Error("PIC Name is required");

      // Check if they already have a PIC
      const { data: existingPic } = await supabaseAdmin
        .from('pics')
        .select('id')
        .eq('profile_id', targetId)
        .eq('status', 'active')
        .limit(1)
        .maybeSingle();

      if (existingPic) {
        throw new Error("This user already has a linked PIC identity.");
      }

      // Create new PIC
      const { data, error } = await supabaseAdmin
        .from('pics')
        .insert({
          profile_id: targetId,
          name: name
        })
        .select()
        .single();
      
      if (error) throw error;
      res.json({ success: true, data });
    } catch (error: any) {
      res.status(400).json({ success: false, error: { message: error.message } });
    }
  }
  // Record counts per pipeline table for one PIC, shown before a transfer so the admin
  // knows how much moves.
  static async picSummary(req: Request, res: Response) {
    try {
      const picId = req.params.id as string;
      const { data: pic, error: picError } = await supabaseAdmin
        .from('pics')
        .select('id, name, status, profile_id')
        .eq('id', picId)
        .maybeSingle();
      if (picError) throw picError;
      if (!pic) return res.status(404).json({ success: false, error: { message: 'PIC not found.' } });

      const counts = await Promise.all(PIC_OWNED.map(async ([table, column]) => {
        const { count, error } = await supabaseAdmin
          .from(table)
          .select('id', { count: 'exact', head: true })
          .eq(column, picId);
        if (error) throw error;
        return [table, count ?? 0] as const;
      }));

      res.json({ success: true, data: { pic, counts: Object.fromEntries(counts) } });
    } catch (error: any) {
      res.status(500).json({ success: false, error: { message: error.message } });
    }
  }

  // How many of a PIC's active prospects / warm leads the target user already has (same
  // company and contact), so the merge dialog can ask whether to keep both.
  static async picDuplicates(req: Request, res: Response) {
    try {
      const target = String(req.query.target ?? '');
      if (!/^[0-9a-f-]{36}$/i.test(target)) {
        return res.status(400).json({ success: false, error: { message: 'Choose the user to transfer to.' } });
      }
      const { data, error } = await supabaseAdmin.rpc('pic_transfer_duplicates', {
        p_source_pic_id: req.params.id as string,
        p_target_profile_id: target,
      });
      if (error) throw error;
      res.json({ success: true, data });
    } catch (error: any) {
      res.status(500).json({ success: false, error: { message: error.message } });
    }
  }

  static async transferPic(req: Request, res: Response) {
    try {
      const sourcePicId = req.params.id as string;
      const { targetProfileId, mode, keepDuplicates } = TransferPicSchema.parse(req.body);

      const { data, error } = await supabaseAdmin.rpc('transfer_pic', {
        p_source_pic_id: sourcePicId,
        p_target_profile_id: targetProfileId,
        p_mode: mode,
        p_actor_id: req.auth!.user.id,
        p_keep_duplicates: keepDuplicates,
      });
      if (error) {
        const status = error.code === 'P0002' ? 404 : error.code === '42501' ? 403 : 400;
        return res.status(status).json({ success: false, error: { message: error.message } });
      }

      // Every PIC's lead list is cached for a minute; ownership just changed.
      invalidateLeadIndexCache();
      res.json({ success: true, data });
    } catch (error: any) {
      const message = error instanceof ZodError ? error.issues[0]?.message ?? 'Invalid request.' : error.message;
      res.status(400).json({ success: false, error: { message } });
    }
  }

  // ---- Access grants (migration 083) -------------------------------------------------

  static async listPicGrants(_req: Request, res: Response) {
    try {
      const { data, error } = await supabaseAdmin
        .from('pic_access_grants')
        .select('id, grantee_profile_id, pic_id, can_edit, expires_at, created_at, pics ( name, status )')
        .order('created_at', { ascending: true });
      if (error) throw error;
      res.json({ success: true, data });
    } catch (error: any) {
      res.status(500).json({ success: false, error: { message: error.message } });
    }
  }

  /** Create a grant, or change the level / end date of an existing one for the same pair. */
  static async savePicGrant(req: Request, res: Response) {
    try {
      const { granteeProfileId, picId, canEdit, expiresAt } = PicGrantSchema.parse(req.body);

      const [{ data: grantee, error: granteeError }, { data: pic, error: picError }] = await Promise.all([
        supabaseAdmin.from('profiles').select('id, role, status, pics ( id, status )').eq('id', granteeProfileId).maybeSingle(),
        supabaseAdmin.from('pics').select('id, name, status').eq('id', picId).maybeSingle(),
      ]);
      if (granteeError) throw granteeError;
      if (picError) throw picError;
      if (!grantee) return res.status(404).json({ success: false, error: { message: 'User not found.' } });
      if (!pic || pic.status !== 'active') {
        return res.status(404).json({ success: false, error: { message: 'That PIC is not active.' } });
      }
      // Admins already see everything; procurement and operations don't work these lists.
      if (grantee.role !== 'sales_manager') {
        throw new Error('Only sales managers can be given access to another PIC.');
      }
      const ownPics = ((grantee as any).pics ?? []) as { id: string; status: string }[];
      if (ownPics.some(p => p.id === picId && p.status === 'active')) {
        throw new Error(`${pic.name} is already this user's own PIC.`);
      }
      if (expiresAt && new Date(expiresAt).getTime() <= Date.now()) {
        throw new Error('The end date has already passed.');
      }

      const { data, error } = await supabaseAdmin
        .from('pic_access_grants')
        .upsert({
          grantee_profile_id: granteeProfileId,
          pic_id: picId,
          can_edit: canEdit,
          expires_at: expiresAt ?? null,
          granted_by: req.auth!.user.id,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'grantee_profile_id,pic_id' })
        .select('id, grantee_profile_id, pic_id, can_edit, expires_at, created_at, pics ( name, status )')
        .single();
      if (error) throw error;
      res.json({ success: true, data });
    } catch (error: any) {
      const message = error instanceof ZodError ? error.issues[0]?.message ?? 'Invalid request.' : error.message;
      res.status(400).json({ success: false, error: { message } });
    }
  }

  static async deletePicGrant(req: Request, res: Response) {
    try {
      const { data, error } = await supabaseAdmin
        .from('pic_access_grants')
        .delete()
        .eq('id', req.params.id as string)
        .select('id');
      if (error) throw error;
      if (!data?.length) return res.status(404).json({ success: false, error: { message: 'Access grant not found.' } });
      res.json({ success: true });
    } catch (error: any) {
      res.status(400).json({ success: false, error: { message: error.message } });
    }
  }
}
