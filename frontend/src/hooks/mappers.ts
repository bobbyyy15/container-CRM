import { formatPhoneNumber } from '../lib/formatters'
import { formatCountryAbbr, formatStateAbbr } from '../lib/places'

// Row shapes for the list views. These were split out of the hooks so a cached
// payload can be re-mapped without refetching -- the hook reads raw rows from
// the cache on first paint, then maps them through here.

export const mapInquiryRow = (row: any) => {
  const created = new Date(row.created_at)
  return {
    id: row.id,
    companyId: row.company_id,
    contactId: row.contact_id,
    customerAccountId: row.customer_account_id || null,
    ref: `INQ-${row.id.slice(0, 8).toUpperCase()}`,
    date: created.toLocaleDateString(),
    time: created.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    channel: row.requirements?.match(/email/i) ? 'Email' : 'Direct',
    company: row.companies?.name || '',
    contact: row.contacts ? `${row.contacts.first_name || ''} ${row.contacts.last_name || ''}`.trim() : '',
    phone: formatPhoneNumber(row.contacts?.phone_direct || row.contacts?.phone_2),
    email: row.contacts?.email_active || row.contacts?.email_2 || '',
    category: row.requirements || 'To be qualified',
    city: row.companies?.address_city || '',
    state: row.companies?.address_state || '',
    country: row.companies?.address_country || '',
    createdAt: row.created_at,
    size: row.container_sizes?.name || '—',
    condition: row.container_conditions?.name || '—',
    qty: row.quantity ?? '—',
    neededBy: row.needed_by_date ? new Date(row.needed_by_date).toLocaleDateString() : '—',
    status: row.status || 'Under Review',
    pic: row.pics?.name || 'Unassigned',
    sourceWarmLeadId: row.source_warm_lead_id || null,
    backfilledWarmLeadId: Array.isArray(row.backfilled_warm_leads)
      ? row.backfilled_warm_leads[0]?.id || null
      : row.backfilled_warm_leads?.id || null,
    entryOrigin: row.entry_origin || (row.source_warm_lead_id ? 'warm_lead_conversion' : 'direct'),
    rejectionReason: row.rejection_reason || '',
    specialRequirements: (row.special_requirements || '').trim(),
    altSize: row.alt_size?.name || '',
    altCondition: row.alt_condition?.name || '',
    altQuantity: row.alt_quantity ?? null,
    altAskingPrice: row.alt_asking_price != null ? Number(row.alt_asking_price) : null,
    altNotes: row.alt_notes || '',
    hasAlternative: !!(row.alt_size || row.alt_condition || row.alt_quantity != null || row.alt_asking_price != null),
  }
}

export const mapQuotationRow = (row: any) => {
  const items = row.quotation_items || []
  const quantity = items.reduce((sum: number, item: any) => sum + Number(item.quantity || 0), 0)
  const total = Number(row.total_amount || 0)
  return {
    id: row.id,
    inquiryId: row.inquiry_id,
    companyId: row.company_id,
    contactId: row.contact_id,
    ref: `QUO-${row.id.slice(0, 8).toUpperCase()}`,
    date: new Date(row.created_at).toLocaleDateString(),
    co: row.companies?.name || '',
    contact: row.contacts ? `${row.contacts.first_name || ''} ${row.contacts.last_name || ''}`.trim() : '',
    category: items[0]?.description || 'Container',
    size: row.inquiries?.container_sizes?.name || '—',
    condition: row.inquiries?.container_conditions?.name || '—',
    // Whether the customer has actually seen it. A quotation sits in Draft until it goes
    // out; every later status means it was sent.
    sent: row.status !== 'Draft',
    createdAt: row.created_at,
    qty: quantity,
    sellTotal: total,
    profit: 0,
    margin: 0,
    status: row.status,
    source: row.inquiry_id ? `INQ-${row.inquiry_id.slice(0, 8).toUpperCase()}` : 'Direct',
    pic: row.pics?.name || 'Unassigned',
    // When the inquiry is tied to a customer account, the sale it becomes belongs there.
    inquiryAccountId: row.inquiries?.customer_account_id || null,
    inquiryClientCode: row.inquiries?.customer_accounts?.client_code || '',
  }
}

/** Masterpay rows arrive shaped by the server; only the dates are formatted here. */
export const mapMasterpayRow = (row: any) => ({
  ...row,
  id: row.saleId,
  datePurchaseLabel: formatDateOnly(row.datePurchase),
  paymentDateLabel: formatDateOnly(row.paymentDate),
  releaseDateLabel: formatDateOnly(row.releaseDate),
})

/** A date-only value ("2026-09-15") shown in local time, so it never slips back a day. */
export const formatDateOnly = (value?: string | null) =>
  value ? new Date(`${String(value).slice(0, 10)}T00:00:00`).toLocaleDateString() : ''

export const mapSaleRow = (row: any) => {
  const units = Number(row.total_units || 0)
  const buyingCost = Number(row.buying_cost || 0)
  const revenue = Number(row.revenue || 0)
  const profit = Number(row.gross_profit || 0)
  const quote = row.quotations || {}
  const item = quote.quotation_items?.[0]
  const fullName = (c: any) => c ? `${c.first_name || ''} ${c.last_name || ''}`.trim() : ''
  const companyLinks = row.companies?.company_contacts ?? []
  const companyContact = (companyLinks.find((l: any) => l.is_primary) ?? companyLinks[0])?.contacts
  return {
    id: row.id,
    // Invoice Number is the primary reference. The Release Number is the WAVE number the
    // CRM used to call the sale number -- the column is still sale_number.
    ref: row.invoice_number || row.sale_number || `SAL-${row.id.slice(0, 8).toUpperCase()}`,
    invoiceNumber: row.invoice_number || '',
    releaseNumber: row.sale_number || '',
    // The customer account the sale belongs to; one company can hold several.
    customerAccountId: row.customer_account_id || row.customer_accounts?.id || '',
    clientCode: row.customer_accounts?.client_code || '',
    firstTransactionDate: row.customer_accounts?.first_transaction_date || null,
    // Read through from Masterpay, which is the only place a payment date is kept.
    paymentStatus: row.payment_status || 'Unpaid',
    paymentDate: row.payment_date || null,
    paymentDateLabel: formatDateOnly(row.payment_date),
    type: row.container_categories?.code || row.container_categories?.name || '—',
    containerCategoryId: row.container_category_id || '',
    containerSizeId: row.container_size_id || '',
    containerConditionId: row.container_condition_id || '',
    saleDate: row.sale_date || null,
    picId: row.pic_id || '',
    // sale_date is the day the sale happened; created_at is when the row was typed in.
    // A bare YYYY-MM-DD parses as UTC midnight, so add a local time to keep the day.
    date: (row.sale_date ? new Date(`${row.sale_date}T00:00:00`) : new Date(row.created_at)).toLocaleDateString(),
    createdAt: row.sale_date ?? row.created_at,
    company: row.companies?.name || '',
    contact: fullName(quote.contacts) || fullName(companyContact),
    category: item?.description || 'Container',
    // The sale's own values when it was recorded by hand, otherwise the inquiry that the
    // quotation came from. Sales Tracker used to print an em dash for every row.
    size: row.container_sizes?.name || quote.inquiries?.container_sizes?.name || '—',
    condition: row.container_conditions?.name || quote.inquiries?.container_conditions?.name || '—',
    qty: units,
    buyPU: units ? buyingCost / units : 0,
    sellPU: units ? revenue / units : 0,
    totalBuy: buyingCost,
    totalSell: revenue,
    profit,
    // Profit / Total Sell; a sale with no revenue has no margin rather than a division error.
    margin: revenue > 0 ? (profit / revenue) * 100 : 0,
    pic: row.pics?.name || 'Unassigned',
    status: row.status,
  }
}

export const mapCustomerRow = (c: any) => ({
  // The customer account, not the company: the same company can hold several accounts, and
  // each is its own Active Client row.
  id: c.customer_account_id ?? c.company_id,
  companyId: c.company_id,
  clientCode: c.client_code || '',
  firstTransactionDate: c.first_transaction_date || null,
  firstTransaction: formatDateOnly(c.first_transaction_date) || '-',
  co: c.company_name,
  contact: c.primary_contact ? c.primary_contact.first_name + ' ' + (c.primary_contact.last_name || '') : '-',
  phone: formatPhoneNumber(c.primary_contact ? (c.primary_contact.phone_1 || c.primary_contact.phone_2) : '-'),
  email: c.primary_contact ? (c.primary_contact.email || '-') : '-',
  state: formatStateAbbr(c.state) || '-',
  country: formatCountryAbbr(c.country) || '-',
  sales: c.sales_count,
  units: c.total_units,
  revenue: Number(c.total_revenue),
  profit: Number(c.total_gross_profit),
  last: new Date(c.last_purchase_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
  pic: c.pic_name || '-',
  status: c.status
})

// `enabled` exists because ProspectSheet renders both the Prospect and Warm Lead
// views from one component -- without it, opening either page fetched both lists.

export const mapContractRow = (c: any) => ({
  id: c.id,
  ref: c.contract_number,
  co: c.company_name,
  contact: c.primary_contact ? c.primary_contact.first_name + ' ' + (c.primary_contact.last_name || '') : '-',
  category: c.items && c.items.length > 0 ? c.items[0].description.split(' ')[0] : '-',
  size: c.items && c.items.length > 0 ? c.items[0].description : '-',
  qty: c.allocated_quantity ?? c.total_units,
  value: Number(c.revenue),
  pickup: c.pickup_date ? new Date(c.pickup_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'Unscheduled',
  pickupDateRaw: c.pickup_date ? String(c.pickup_date).slice(0, 10) : '',
  pickStatus: c.pickup_status,
  storedPickStatus: c.stored_pickup_status || c.pickup_status,
  status: c.contract_status,
  pic: c.pic_name || '-',
  sale: c.sale_number,
  inventory: c.inventory_label || 'Legacy contract — no stock allocation',
})
