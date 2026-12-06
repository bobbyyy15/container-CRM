import { Router } from 'express';
import { ContactController } from '../controllers/contact.controller';
import { requireRoles } from '../middleware/auth.middleware';

const router = Router();

// The shared party master spans every PIC's records, and these handlers read and write
// it with the service role -- no PIC filter, no ownership check. No screen calls them;
// pipeline records create and match companies/contacts through their own guarded
// functions. Until there is a scoped design, only admins may use them directly.
router.use(requireRoles('admin'));

router.get('/', ContactController.getContacts);
router.post('/', ContactController.createContact);
router.get('/:id', ContactController.getContact);
router.put('/:id', ContactController.updateContact);

export default router;
