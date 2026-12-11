/**
 * The short deal-stage dialogs: create a quotation, record a sale from one,
 * and create a contract from a sale.
 */
import { useEffect, useState, type FormEvent } from 'react'
import { api } from '../../lib/api'
import { type InquiryOption, type QuotationOption, Modal, ErrorMessage, apiError, FieldLabel } from './shared'
import { useAppSettings } from '../../hooks/useAppSettings'
import { MoneyHint, UsdAmount } from '../../components/ui/Money'
import { formatUsd } from '../../lib/money'

/** Today plus `days`, as YYYY-MM-DD in local time (for a date input). */
const inDays = (days: number) => {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export const QuotationDialog = ({ inquiries, initialId, onClose, onSaved }: {
  inquiries: InquiryOption[]
  initialId?: string
  onClose: () => void
  onSaved: () => void
}) => {
  const [inquiryId, setInquiryId] = useState(initialId ?? inquiries[0]?.id ?? '')
  const [description, setDescription] = useState('Shipping container')
  const [quantity, setQuantity] = useState(1)
  const [unitPrice, setUnitPrice] = useState(0)
  const [validUntil, setValidUntil] = useState('')
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')

  // Pre-fill "valid until" from System settings (the user can still change or clear it).
  const validityDays = useAppSettings()?.documents.quote_validity_days ?? null
  const [validityApplied, setValidityApplied] = useState(false)
  useEffect(() => {
    if (validityApplied || !validityDays) return
    setValidityApplied(true)
    setValidUntil(current => current || inDays(validityDays))
  }, [validityDays, validityApplied])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!inquiryId) return
    setWorking(true)
    setError('')
    try {
      await api.post('/deals/quotations', {
        inquiry_id: inquiryId,
        valid_until: validUntil || undefined,
        items: [{ description: description.trim(), quantity, unit_price: unitPrice }],
      })
      onSaved()
      onClose()
    } catch (caught) {
      setError(apiError(caught))
    } finally {
      setWorking(false)
    }
  }

  return (
    <Modal title="Create quotation" description="The company and contact are taken from the selected inquiry." onClose={onClose}>
      <form onSubmit={submit}>
        <div className="modal-body" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          {inquiries.length ? <>
            <div style={{ gridColumn: '1 / -1' }}>
              <FieldLabel label="Inquiry" required />
              <select className="inp" value={inquiryId} onChange={event => setInquiryId(event.target.value)} required>
                {inquiries.map(inquiry => <option key={inquiry.id} value={inquiry.id}>{inquiry.ref} — {inquiry.company} — {inquiry.contact}</option>)}
              </select>
            </div>
            <div style={{ gridColumn: '1 / -1' }}>
              <FieldLabel label="Item description" required />
              <input className="inp" value={description} onChange={event => setDescription(event.target.value)} placeholder="e.g. 40ft High Cube CW" required />
            </div>
            <div>
              <FieldLabel label="Quantity" required />
              <input className="inp" type="number" min="1" value={quantity} onChange={event => setQuantity(Number(event.target.value))} required />
            </div>
            <div>
              <FieldLabel label="Unit price (USD)" required />
              <input className="inp" type="number" min="0" step="0.01" value={unitPrice || ''} onChange={event => setUnitPrice(event.target.value === '' ? 0 : Number(event.target.value))} placeholder="0" required />
              <MoneyHint value={unitPrice} />
            </div>
            <div style={{ gridColumn: '1 / -1' }}>
              <FieldLabel label="Valid until" optional />
              <input className="inp" type="date" value={validUntil} onChange={event => setValidUntil(event.target.value)} />
            </div>
            <div style={{ gridColumn: '1 / -1', padding: 10, borderRadius: 8, background: 'var(--s2)', fontWeight: 700 }}>Quotation total: <UsdAmount value={quantity * unitPrice} /></div>
          </> : <div className="notice" style={{ gridColumn: '1 / -1', margin: 0 }}>There are no active inquiries available for quotation.</div>}
          <div style={{ gridColumn: '1 / -1' }}><ErrorMessage message={error} /></div>
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={working || !inquiryId || !description.trim()}>{working ? 'Creating…' : 'Create quotation'}</button>
        </div>
      </form>
    </Modal>
  )
}

export const SaleDialog = ({ quotations, initialId, onClose, onSaved }: {
  quotations: QuotationOption[]
  initialId?: string
  onClose: () => void
  onSaved: () => void
}) => {
  const accepted = quotations.filter(quote => quote.status === 'Accepted')
  const initial = accepted.find(quote => quote.id === initialId) ?? accepted[0]
  const [quotationId, setQuotationId] = useState(initial?.id ?? '')
  const [units, setUnits] = useState(initial?.qty || 1)
  const [buyingCost, setBuyingCost] = useState(0)
  const [revenue, setRevenue] = useState(initial?.sellTotal || 0)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')

  const selectQuote = (id: string) => {
    setQuotationId(id)
    const quote = accepted.find(item => item.id === id)
    if (quote) {
      setUnits(quote.qty || 1)
      setRevenue(quote.sellTotal)
    }
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!quotationId) return
    setWorking(true)
    setError('')
    try {
      await api.post(`/deals/quotations/${quotationId}/convert-to-sale`, {
        total_units: units,
        buying_cost: buyingCost,
        revenue,
      })
      onSaved()
      onClose()
    } catch (caught) {
      setError(apiError(caught))
    } finally {
      setWorking(false)
    }
  }

  return (
    <Modal title="Record sale" description="Only accepted quotations can become sales." onClose={onClose}>
      <form onSubmit={submit}>
        <div className="modal-body" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          {accepted.length ? <>
            <div style={{ gridColumn: '1 / -1' }}>
              <FieldLabel label="Accepted quotation" required />
              <select className="inp" value={quotationId} onChange={event => selectQuote(event.target.value)} required>
                {accepted.map(quote => <option key={quote.id} value={quote.id}>{quote.ref} — {quote.co}</option>)}
              </select>
            </div>
            <div>
              <FieldLabel label="Units" required />
              <input className="inp" type="number" min="1" value={units} onChange={event => setUnits(Number(event.target.value))} required />
            </div>
            <div>
              <FieldLabel label="Buying cost total (USD)" required />
              <input className="inp" type="number" min="0" step="1" value={buyingCost || ''} onChange={event => setBuyingCost(event.target.value === '' ? 0 : Number(event.target.value))} placeholder="0" required />
              <MoneyHint value={buyingCost} />
            </div>
            <div style={{ gridColumn: '1 / -1' }}>
              <FieldLabel label="Revenue total (USD)" required />
              <input className="inp" type="number" min="0" step="1" value={revenue || ''} onChange={event => setRevenue(event.target.value === '' ? 0 : Number(event.target.value))} placeholder="0" required />
              <MoneyHint value={revenue} />
            </div>
            <div className="summary-box" style={{ gridColumn: '1 / -1', gridTemplateColumns: '1fr' }}><div><div className="stat-label">Gross profit</div><div className="summary-num" style={{ color: revenue - buyingCost < 0 ? 'var(--red-text)' : undefined }}><UsdAmount value={revenue - buyingCost} /></div></div></div>
          </> : <div className="notice" style={{ gridColumn: '1 / -1', margin: 0 }}>No accepted quotations are available. Open Quotations and accept one first.</div>}
          <div style={{ gridColumn: '1 / -1' }}><ErrorMessage message={error} /></div>
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={working || !quotationId}>{working ? 'Recording…' : 'Record sale'}</button>
        </div>
      </form>
    </Modal>
  )
}

export const NewContractDialog = ({ sales, onClose, onSaved }: {
  sales: any[];
  onClose: () => void;
  onSaved: () => void;
}) => {
  const [saleId, setSaleId] = useState('');
  const [pickupDate, setPickupDate] = useState('');
  const [inventory, setInventory] = useState<any[]>([]);
  const [inventoryId, setInventoryId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.get('/inventory', { params: { limit: 1000 } }).then(res => {
      setInventory((res.data.data || []).filter((row: any) => Number(row.quantity_available) - Number(row.quantity_reserved) > 0));
    }).catch(() => setError('Inventory could not be loaded.'));
  }, []);

  useEffect(() => {
    const sale = sales.find(s => s.id === saleId);
    if (sale) setQuantity(Math.max(1, Number(sale.qty || sale.totalUnits || 1)));
  }, [saleId, sales]);

  const selectedSale = sales.find(s => s.id === saleId);
  const selectedInventory = inventory.find(row => row.id === inventoryId);
  const saleUnits = Math.max(1, Number(selectedSale?.qty || selectedSale?.totalUnits || 1));
  const stockUnits = selectedInventory
    ? Number(selectedInventory.quantity_available) - Number(selectedInventory.quantity_reserved)
    : saleUnits;
  const maximumQuantity = Math.max(1, Math.min(saleUnits, stockUnits));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!saleId || !inventoryId) return setError('Please select a source sale and inventory batch');
    setSubmitting(true);
    setError(null);
    try {
      const res = await api.post('/contracts', { 
        sale_id: saleId, 
        inventory_id: inventoryId,
        allocation_quantity: quantity,
        pickup_date: pickupDate ? new Date(pickupDate).toISOString() : undefined 
      });
      if (res.data.success) {
        onSaved();
      } else {
        setError(res.data.error?.message || 'Failed to create contract');
      }
    } catch (err: any) {
      setError(err.response?.data?.error?.message || err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal title="Generate contract" description="Create a contract from a won sale." onClose={onClose}>
      <form onSubmit={handleSubmit}>
        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <ErrorMessage message={error ?? ''} />

          <div>
            <FieldLabel label="Source sale" required />
            <select className="inp" value={saleId} onChange={e => setSaleId(e.target.value)} disabled={submitting}>
              <option value="">-- Select a sale --</option>
              {sales.map(s => (
                <option key={s.id} value={s.id}>
                  {s.company || 'Unknown Company'} (Total: {formatUsd(s.totalSell || 0)})
                </option>
              ))}
            </select>
          </div>

          <div>
            <FieldLabel label="Inventory to reserve" required />
            <select className="inp" value={inventoryId} onChange={e => { setInventoryId(e.target.value); const row = inventory.find(item => item.id === e.target.value); if (row) setQuantity(value => Math.min(value, Number(row.quantity_available) - Number(row.quantity_reserved))); }} disabled={submitting}>
              <option value="">-- Select available stock --</option>
              {inventory.map(row => {
                const available = Number(row.quantity_available) - Number(row.quantity_reserved);
                return <option key={row.id} value={row.id}>{row.container_size} · {row.container_condition} · {row.depot_name} ({available} available)</option>;
              })}
            </select>
          </div>

          <div>
            <FieldLabel label="Units to reserve" required />
            <input type="number" min={1} max={maximumQuantity} className="inp" value={quantity} onChange={e => setQuantity(Number(e.target.value))} disabled={submitting} />
            <div style={{ marginTop: 5, fontSize: 11, color: 'var(--t4)' }}>Maximum for this sale and batch: {maximumQuantity}</div>
          </div>

          <div>
            <FieldLabel label="Target pickup date" optional />
            <input
              type="date"
              className="inp"
              value={pickupDate}
              onChange={e => setPickupDate(e.target.value)}
              disabled={submitting}
            />
          </div>
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={submitting}>Cancel</button>
          <button className="btn btn-primary" disabled={submitting || !saleId || !inventoryId || quantity < 1}>
            {submitting ? 'Generating…' : 'Generate contract'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
