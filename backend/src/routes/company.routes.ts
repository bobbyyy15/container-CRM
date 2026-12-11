import { Router } from 'express';
import { requireRoles } from '../middleware/auth.middleware';
import { CompanyController } from '../controllers/company.controller';

const router = Router();

// Raw, unscoped directory: nothing in the app uses it outside admin tools.
router.use(requireRoles('admin'));

router.get('/', CompanyController.getCompanies);
router.post('/', CompanyController.createCompany);
router.get('/:id', CompanyController.getCompany);
router.put('/:id', CompanyController.updateCompany);

export default router;
