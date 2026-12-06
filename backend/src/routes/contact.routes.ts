import { Router } from 'express';
import { ContactController } from '../controllers/contact.controller';
import { DirectoryController } from '../controllers/directory.controller';
import { requireRoles } from '../middleware/auth.middleware';

const router = Router();

// The Contacts screen. DirectoryService scopes the list to contacts the caller's PIC works
// (admins: all) and lets only an admin or the owner of one of the contact's company
// accounts edit one. Reading one contact by id and creating one stay admin-only.
router.get('/', requireRoles('admin', 'sales_manager'), DirectoryController.listContacts);
router.put('/:id', requireRoles('admin', 'sales_manager'), DirectoryController.updateContact);
router.get('/:id', requireRoles('admin'), ContactController.getContact);
router.post('/', requireRoles('admin'), ContactController.createContact);

export default router;
