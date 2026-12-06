import { Router } from 'express';
import { CompanyController } from '../controllers/company.controller';
import { DirectoryController } from '../controllers/directory.controller';
import { requireRoles } from '../middleware/auth.middleware';

const router = Router();

// The Companies screen. A company is shared between PICs, so DirectoryService scopes every
// read to the companies the caller's PIC works (admins: all) and lets only an admin or the
// account's owning PIC edit one. Creating a company directly stays admin-only: pipeline
// records create and match companies through their own guarded functions.
router.get('/', requireRoles('admin', 'sales_manager'), DirectoryController.listCompanies);
router.get('/:id', requireRoles('admin', 'sales_manager'), DirectoryController.getCompany);
router.put('/:id', requireRoles('admin', 'sales_manager'), DirectoryController.updateCompany);
router.post('/', requireRoles('admin'), CompanyController.createCompany);

export default router;
