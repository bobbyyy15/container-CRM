import { Router } from 'express';
import { requireRoles } from '../middleware/auth.middleware';
import { ContactController } from '../controllers/contact.controller';

const router = Router();

// Raw, unscoped directory: nothing in the app uses it outside admin tools.
router.use(requireRoles('admin'));

router.get('/', ContactController.getContacts);
router.post('/', ContactController.createContact);
router.get('/:id', ContactController.getContact);
router.put('/:id', ContactController.updateContact);

export default router;
