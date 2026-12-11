import { Request, Response } from 'express';
import { supabaseAdmin } from '../config/supabase';
import { customerListPic } from '../utils/scopePic';

export class CustomerController {

  /**
   * The fast lookup for a repurchase: existing clients by phone, email, contact or company
   * name, or Customer ID. A sales manager finds only their own clients, as on Active Clients.
   */
  static async lookupAccounts(req: Request, res: Response) {
    try {
      const query = String(req.query.q ?? '').trim();
      if (query.length < 2) return res.json({ success: true, data: [] });

      const isSalesManager = req.auth?.profile.role === 'sales_manager';
      const picId = req.auth?.profile.pic_id;
      if (isSalesManager && !picId) return res.json({ success: true, data: [] });

      const { data, error } = await supabaseAdmin.rpc('lookup_customer_accounts', {
        p_query: query,
        p_pic_id: isSalesManager ? picId : null,
        p_limit: 8,
      });
      if (error) throw error;
      res.json({ success: true, data: data ?? [] });
    } catch (error: any) {
      res.status(500).json({ success: false, error: { message: error.message } });
    }
  }

  static async listCustomers(req: Request, res: Response) {
    try {
      const status = req.query.status as string; // 'Active' or 'Floating' or 'All'
      const search = req.query.search as string;
      // The dashboard only renders a handful; without this it pulled the whole table
      // over the network and discarded almost all of it.
      const requestedLimit = Number(req.query.limit);
      const limit = Number.isFinite(requestedLimit) && requestedLimit > 0
        ? Math.min(requestedLimit, 1000)
        : 1000;

      const actorRole = req.auth?.profile.role;
      const picId = req.auth?.profile.pic_id;
      const scope = req.query.scope as string; // 'personal' | 'master' | undefined
      const targetPicId = req.query.pic_id as string;
      const isSalesManager = actorRole === 'sales_manager';
      // Sales managers always see only their own PIC's customers (see customerListPic).
      const effectivePicId = customerListPic(actorRole, picId ?? null, targetPicId, scope);

      let dbQuery = supabaseAdmin
        .from('customer_accounts_view')
        .select('*');

      if (effectivePicId) {
        dbQuery = dbQuery.eq('pic_id', effectivePicId);
      } else if (isSalesManager && !picId) {
        return res.json({ success: true, data: [] });
      }

      // 2. STATUS FILTERING
      if (status && status !== 'All') {
        dbQuery = dbQuery.eq('status', status);
      }

      // 3. SEARCH -- by company, or by the account's Client ID, since one company can hold several.
      if (search) {
        const term = search.replace(/[,()]/g, ' ').trim();
        dbQuery = dbQuery.or(`company_name.ilike.%${term}%,client_code.ilike.%${term}%`);
      }

      const { data, error } = await dbQuery.order('total_revenue', { ascending: false }).limit(limit);

      if (error) throw error;
      res.json({ success: true, data });
    } catch (error: any) {
      res.status(500).json({ success: false, error: { message: error.message } });
    }
  }
}
