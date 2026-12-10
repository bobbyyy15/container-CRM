import { Router } from 'express';
import { LeadController } from '../controllers/lead.controller';
import { DeleteController } from '../controllers/delete.controller';
import { requireRoles } from '../middleware/auth.middleware';

const router = Router();

// GET queries
router.get('/prospects', LeadController.getProspects);
router.get('/warm-leads', LeadController.getWarmLeads);
router.get('/client-lookup', LeadController.lookupClient);
router.get('/inquiries', LeadController.getInquiries);
router.get('/inquiries/pending-validation', requireRoles('admin', 'procurement'), LeadController.getPendingValidationTickets);
router.get('/inquiries/board', requireRoles('admin', 'procurement'), LeadController.getInquiryBoard);
// The suppression list is shared across PICs by design, but it is a sales tool: the
// Removed Sheet is hidden from Procurement and Operations, so the API is too.
router.get('/removed', requireRoles('admin', 'sales_manager'), LeadController.getRemoved);
router.post('/removed/bulk', requireRoles('admin', 'sales_manager'), LeadController.bulkRemove);
router.post('/removed/:removedId/restore', requireRoles('admin', 'sales_manager'), LeadController.restoreRemoved);
// Delete, not restore: it drops the suppression record without putting anything
// back in the pipeline. This route used to point at restoreRemoved by mistake, so a
// DELETE silently restored the record instead.
router.delete('/removed/:removedId', requireRoles('admin', 'sales_manager'), LeadController.deleteRemoved);

// Inquiry ticket validation (Procurement approves/rejects before it's quotable)
router.post('/inquiries/:entityId/validate', requireRoles('admin', 'procurement'), LeadController.validateTicket);
router.post('/inquiries/:entityId/apply-alternative', requireRoles('admin', 'sales_manager'), LeadController.applyAlternative);
router.post('/inquiries/:entityId/mark-lost', requireRoles('admin', 'sales_manager'), LeadController.markInquiryLost);
router.post('/inquiries/:entityId/add-to-warm-leads', requireRoles('admin', 'sales_manager'), LeadController.addInquiryToWarmLeads);

// Prospect -> Warm Lead
router.post('/prospects/:prospectId/convert-to-warm-lead', requireRoles('admin', 'sales_manager'), LeadController.convertProspect);

// Warm Lead -> Inquiry
router.post('/warm-leads/:warmLeadId/create-inquiry', requireRoles('admin', 'sales_manager'), LeadController.createInquiry);

// Manual entry -- no source Prospect/Warm Lead required
router.get('/pic-access', requireRoles('admin', 'sales_manager'), LeadController.getPicAccess);
router.get('/contact-match', requireRoles('admin', 'sales_manager'), LeadController.findContactMatch);
router.post('/prospects', requireRoles('admin', 'sales_manager'), LeadController.createManualProspect);
router.post('/warm-leads', requireRoles('admin', 'sales_manager'), LeadController.createManualWarmLead);
router.post('/inquiries', requireRoles('admin', 'sales_manager'), LeadController.createManualInquiry);

router.post('/:stage/:entityId/remove', requireRoles('admin', 'sales_manager'), LeadController.removeEntry);
// Hard delete, as opposed to /remove above, which files the record on the Removed
// Sheet and is reversible. Declared after '/removed/:removedId' so that route,
// which has the same shape, keeps matching first.
// Batch delete. Declared before the per-record route so "bulk-delete" is not read as an
// entity id, and POST because a DELETE carrying a body is not reliably forwarded.
router.post('/:stage/bulk-delete', requireRoles('admin', 'sales_manager'), DeleteController.deletePipelineEntries);
router.delete('/:stage/:entityId', requireRoles('admin', 'sales_manager'), DeleteController.deletePipelineEntry);
router.patch('/:stage/:entityId/pic', requireRoles('admin', 'sales_manager'), LeadController.assignPic);
router.patch('/:stage/:entityId/cell', requireRoles('admin', 'sales_manager'), LeadController.updateLeadCell);

export default router;
