import { Router } from 'express';
import { NotificationController } from '../controllers/notification.controller';

const router = Router();

router.get('/', NotificationController.list);
router.post('/password-suggestion', NotificationController.suggestPassword);
router.post('/account-setup', NotificationController.suggestAccountSetup);
router.post('/account-setup/seen', NotificationController.accountSettingsSeen);
router.patch('/read-all', NotificationController.markAllRead);
router.patch('/:id/read', NotificationController.markRead);

export default router;
