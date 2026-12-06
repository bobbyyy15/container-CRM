import { Router } from 'express';
import { CompanyController } from '../controllers/company.controller';
import { requireRoles } from '../middleware/auth.middleware';

const router = Router();

// The shared party master spans every PIC's records, and these handlers read and write
// it with the service role -- no PIC filter, no ownership check. No screen calls them;
// pipeline records create and match companies/contacts through their own guarded
// functions. Until there is a scoped design, only admins may use them directly.
router.use(requireRoles('admin'));

router.get('/', CompanyController.getCompanies);
router.post('/', CompanyController.createCompany);
router.get('/:id', CompanyController.getCompany);
router.put('/:id', CompanyController.updateCompany);

export default router;
