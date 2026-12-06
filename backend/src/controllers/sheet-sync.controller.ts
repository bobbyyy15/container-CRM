import { Request, Response } from 'express';
import { SheetSyncService } from '../services/sheet-sync.service';

const actorOf = (req: Request) => ({ userId: req.auth!.user.id, picId: req.auth!.profile.pic_id ?? null });

const fail = (res: Response, status: number, err: any) =>
  res.status(status).json({ success: false, error: { message: String(err?.message ?? err) } });

export class SheetSyncController {
  // GET /api/v1/sheet-sync
  static async status(req: Request, res: Response) {
    try {
      res.json({ success: true, data: await SheetSyncService.status(actorOf(req)) });
    } catch (err) {
      fail(res, 500, err);
    }
  }

  // POST /api/v1/sheet-sync/link
  static async link(req: Request, res: Response) {
    try {
      res.json({ success: true, data: await SheetSyncService.link(actorOf(req)) });
    } catch (err) {
      fail(res, 400, err);
    }
  }

  // POST /api/v1/sheet-sync/run
  static async sync(req: Request, res: Response) {
    try {
      res.json({ success: true, data: await SheetSyncService.sync(actorOf(req)) });
    } catch (err) {
      fail(res, 400, err);
    }
  }

  // DELETE /api/v1/sheet-sync/link
  static async unlink(req: Request, res: Response) {
    try {
      res.json({ success: true, data: await SheetSyncService.unlink(actorOf(req)) });
    } catch (err) {
      fail(res, 500, err);
    }
  }
}
