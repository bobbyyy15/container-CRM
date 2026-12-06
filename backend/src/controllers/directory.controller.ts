import { Request, Response } from 'express';
import { z } from 'zod';
import { DirectoryService, type DirectoryActor } from '../services/directory.service';
import { statusFor } from '../services/ownership';
import { UpdateCompanySchema } from '../schemas/company.schema';
import { UpdateContactSchema } from '../schemas/contact.schema';

const ListQuerySchema = z.object({
  search: z.string().trim().max(200).optional().default(''),
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  offset: z.coerce.number().int().min(0).optional().default(0),
});

const actorOf = (req: Request): DirectoryActor => ({
  picId: req.auth!.profile.pic_id ?? null,
  isAdmin: req.auth!.profile.role === 'admin',
});

const fail = (res: Response, err: any, fallback = 400) =>
  res.status(statusFor(err, fallback)).json({ success: false, error: { message: String(err?.issues?.[0]?.message ?? err?.message ?? err) } });

/** The Companies and Contacts screens. Scoping and edit rights live in DirectoryService. */
export class DirectoryController {
  // GET /api/v1/companies?search=&limit=&offset=
  static async listCompanies(req: Request, res: Response) {
    try {
      const { search, limit, offset } = ListQuerySchema.parse(req.query);
      res.json({ success: true, data: await DirectoryService.listCompanies(actorOf(req), search, limit, offset) });
    } catch (err) {
      fail(res, err, 500);
    }
  }

  // GET /api/v1/companies/:id
  static async getCompany(req: Request, res: Response) {
    try {
      res.json({ success: true, data: await DirectoryService.getCompany(actorOf(req), String(req.params.id)) });
    } catch (err) {
      fail(res, err, 500);
    }
  }

  // PUT /api/v1/companies/:id
  static async updateCompany(req: Request, res: Response) {
    try {
      const payload = UpdateCompanySchema.parse(req.body);
      res.json({ success: true, data: await DirectoryService.updateCompany(actorOf(req), String(req.params.id), payload) });
    } catch (err) {
      fail(res, err);
    }
  }

  // GET /api/v1/contacts?search=&limit=&offset=
  static async listContacts(req: Request, res: Response) {
    try {
      const { search, limit, offset } = ListQuerySchema.parse(req.query);
      res.json({ success: true, data: await DirectoryService.listContacts(actorOf(req), search, limit, offset) });
    } catch (err) {
      fail(res, err, 500);
    }
  }

  // PUT /api/v1/contacts/:id
  static async updateContact(req: Request, res: Response) {
    try {
      const payload = UpdateContactSchema.parse(req.body);
      res.json({ success: true, data: await DirectoryService.updateContact(actorOf(req), String(req.params.id), payload) });
    } catch (err) {
      fail(res, err);
    }
  }
}
