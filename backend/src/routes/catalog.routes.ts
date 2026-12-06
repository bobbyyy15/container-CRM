import { Router } from 'express';
import { CatalogController, CatalogAdminController } from '../controllers/catalog.controller';
import { requireRoles } from '../middleware/auth.middleware';

const router = Router();

router.get('/sizes', CatalogController.getSizes);
router.get('/conditions', CatalogController.getConditions);
router.get('/categories', CatalogController.getCategories);

// Every role reads the catalog; only admins change it.
router.post('/:kind', requireRoles('admin'), CatalogAdminController.create);
router.delete('/:kind/:id', requireRoles('admin'), CatalogAdminController.remove);

export default router;
