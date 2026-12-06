import { Router } from 'express';
import { DeliverabilityController } from '../controllers/deliverability.controller';
import { requireRoles } from '../middleware/auth.middleware';

const router = Router();

// Deliverability processing belongs to the sales side, like the Removed Sheet.
router.use(requireRoles('admin', 'sales_manager'));
router.get('/outcomes', DeliverabilityController.outcomes);
router.post('/', DeliverabilityController.apply);

export default router;
