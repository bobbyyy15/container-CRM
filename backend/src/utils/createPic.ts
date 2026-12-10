import type { Request, Response } from 'express';
import { supabaseAdmin } from '../config/supabase';

const NO_PIC = 'You must be assigned a PIC identity by an admin before creating pipeline records.';

/**
 * Who owns a record created by hand (prospect, warm lead, inquiry, sale). Admins may
 * assign any active PIC from the form; everyone else -- and an admin who leaves it
 * unassigned -- owns it themselves. Sends a 400 and returns null when there is no usable PIC.
 */
export const resolveCreatePic = async (req: Request, res: Response, requested?: string | null): Promise<string | null> => {
  const isAdmin = req.auth?.profile.role === 'admin';
  if (isAdmin && requested) {
    const { data, error } = await supabaseAdmin.from('pics').select('id').eq('id', requested).eq('status', 'active').maybeSingle();
    if (error) throw error;
    if (!data) {
      res.status(400).json({ success: false, error: { message: 'That PIC is inactive or no longer exists. Choose another.' } });
      return null;
    }
    return data.id;
  }
  const own = req.auth?.profile.pic_id;
  if (!own) {
    res.status(400).json({
      success: false,
      error: { message: isAdmin ? "You don't have a PIC of your own, so choose who this belongs to." : NO_PIC },
    });
    return null;
  }
  return own;
};
