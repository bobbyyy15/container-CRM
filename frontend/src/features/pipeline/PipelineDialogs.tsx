/**
 * The pipeline dialogs, one file each. This module re-exports them so screens can
 * keep importing from '../pipeline/PipelineDialogs'.
 */
export { usePics } from './shared'
export type { PicOption, WarmLeadOption, InquiryOption, QuotationOption } from './shared'
export { NewInquiryDialog } from './NewInquiryDialog'
export { NewWarmLeadDialog } from './NewWarmLeadDialog'
export { NewProspectDialog } from './NewProspectDialog'
export { NewManualSaleDialog } from './NewManualSaleDialog'
export { QuotationDialog, SaleDialog, NewContractDialog } from './DealDialogs'
