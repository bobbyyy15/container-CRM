import { Request, Response } from 'express';
import { supabaseAdmin } from '../config/supabase';
import { UpdateUserSchema } from '../schemas/admin.schema';

export class AdminController {
  static async listUsers(req: Request, res: Response) {
    try {
      const { data, error } = await supabaseAdmin
        .from('profiles')
        .select(`
          id, email, username, full_name, role, status, created_at,
          pics ( id, name )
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
      // Creates a new PIC identity linked to this user. Linking an existing PIC
      // record is not offered: reassign records to the new PIC instead.
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      if (!name) throw new Error('PIC Name is required');
      if (name.length > 120) throw new Error('PIC Name must be 120 characters or fewer.');

      // Only an *active* PIC blocks a new one (unique index pics_one_active_per_profile,
      // migration 028). A user whose old PIC was deactivated may be given a new one;
      // filtering on status also keeps maybeSingle() from failing on two rows.
      const { data: existingPic, error: existingError } = await supabaseAdmin
        .from('pics')
        .select('id')
        .eq('profile_id', targetId)
        .eq('status', 'active')
        .maybeSingle();
      if (existingError) throw existingError;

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
}
