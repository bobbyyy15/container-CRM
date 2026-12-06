import { Request, Response } from 'express';
import { DELIVERABILITY_OUTCOMES } from '../services/deliverability.rules';
import { DeliverabilityService, DeliverabilityError } from '../services/deliverability.service';
import { invalidateRemovedCache } from './lead.controller';

export class DeliverabilityController {
  static outcomes(_req: Request, res: Response) {
    res.json({ success: true, data: DELIVERABILITY_OUTCOMES });
  }

  static async apply(req: Request, res: Response) {
    try {
      const outcome = String(req.body?.outcome ?? '');
      const text = String(req.body?.text ?? '');
      if (text.length > 50_000) {
        return res.status(400).json({ success: false, error: { message: 'Paste at most 1,000 lines at a time.' } });
      }
      const rows = await DeliverabilityService.apply(outcome, text, {
        userId: req.auth!.user.id,
        role: req.auth?.profile.role,
        picId: req.auth?.profile.pic_id,
      });
      // Removal outcomes add suppression entries; the pipeline lists cache that set.
      invalidateRemovedCache();
      res.json({ success: true, data: rows });
    } catch (error: any) {
      res.status(error instanceof DeliverabilityError ? 400 : 500).json({ success: false, error: { message: error.message } });
    }
  }
}
