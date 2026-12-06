import { Router } from 'express';
import { SheetSyncController } from '../controllers/sheet-sync.controller';
import { requireRoles } from '../middleware/auth.middleware';

const router = Router();

// The same roles that work the Prospect sheet and may import into it. Each user syncs only
// their own PIC's prospects with a sheet in their own Drive.
router.use(requireRoles('admin', 'sales_manager'));

router.get('/', SheetSyncController.status);
router.post('/link', SheetSyncController.link);
router.post('/run', SheetSyncController.sync);
router.delete('/link', SheetSyncController.unlink);

export default router;
