import { Request, Response } from 'express';
import { supabaseAdmin } from '../config/supabase';
import type { TablesInsert } from '../types/database.types';
import { CreateCompanySchema } from '../schemas/company.schema';

export class CompanyController {
  static async createCompany(req: Request, res: Response) {
    try {
      const validatedData = CreateCompanySchema.parse(req.body);

      const { data, error } = await supabaseAdmin
        .from('companies')
        // name_normalized is filled in by a trigger (migration 009), so it is not sent.
        .insert(validatedData as TablesInsert<'companies'>)
        .select()
        .single();

      if (error) throw error;

      res.status(201).json({ success: true, data });
    } catch (error: any) {
      res.status(400).json({ success: false, error: { message: error.message } });
    }
  }
}
