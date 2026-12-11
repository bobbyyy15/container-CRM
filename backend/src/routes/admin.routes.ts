import { Router } from 'express';
import { AdminController } from '../controllers/admin.controller';
import { AppSettingsController } from '../controllers/appSettings.controller';
import { InviteController } from '../controllers/invite.controller';
import { requireRoles } from '../middleware/auth.middleware';

const router = Router();

// Every route here is admin-only -- this is account/role management, the most sensitive
// surface in the app.
router.use(requireRoles('admin'));

router.get('/users', AdminController.listUsers);
router.patch('/users/:id', AdminController.updateUser);
router.put('/users/:id/username', AdminController.setUsername);
router.post('/invites', InviteController.invite);
router.post('/invites/:id/resend', InviteController.resend);
router.post('/invites/:id/link', InviteController.link);
router.delete('/invites/:id', InviteController.cancel);
router.post('/users/:id/pic', AdminController.assignPic);
router.get('/pics/:id/summary', AdminController.picSummary);
router.get('/pics/:id/duplicates', AdminController.picDuplicates);
router.post('/pics/:id/transfer', AdminController.transferPic);
router.get('/pic-grants', AdminController.listPicGrants);
router.post('/pic-grants', AdminController.savePicGrant);
router.delete('/pic-grants/:id', AdminController.deletePicGrant);
router.get('/audit-log', AppSettingsController.auditLog);

export default router;
