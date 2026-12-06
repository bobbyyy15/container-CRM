import { Request, Response } from 'express';
import { supabaseAdmin } from '../config/supabase';
import { CreateContactSchema } from '../schemas/contact.schema';
import { formatPhoneNumber } from '../utils/formatters';

export class ContactController {
  static async getContact(req: Request, res: Response) {
    try {
      const id = req.params.id as string;
      const { data, error } = await supabaseAdmin
        .from('contacts')
        .select('*, companies(*)')
        .eq('id', id)
        .single();

      if (error) throw error;
      if (!data) return res.status(404).json({ success: false, error: { message: 'Contact not found' } });

      res.json({ success: true, data });
    } catch (error: any) {
      res.status(500).json({ success: false, error: { message: error.message } });
    }
  }

  static async createContact(req: Request, res: Response) {
    try {
      const validatedData = CreateContactSchema.parse(req.body);

      if (validatedData.phone_direct) validatedData.phone_direct = formatPhoneNumber(validatedData.phone_direct);
      if (validatedData.phone_2) validatedData.phone_2 = formatPhoneNumber(validatedData.phone_2);
      
      const { data, error } = await supabaseAdmin
        .from('contacts')
        .insert(validatedData)
        .select()
        .single();

      if (error) throw error;

      res.status(201).json({ success: true, data });
    } catch (error: any) {
      res.status(400).json({ success: false, error: { message: error.message } });
    }
  }
}
