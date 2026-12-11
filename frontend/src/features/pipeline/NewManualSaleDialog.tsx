/**
 * Record a sale by hand (no quotation), also used by "New customer".
 */
import { useState, type FormEvent } from 'react'
import { api } from '../../lib/api'
import { formatPhoneNumber, formatPhoneAsYouType, hasAtSymbol } from '../../lib/formatters'
import SuggestInput from '../../components/ui/SuggestInput'
import {
  formatCountryAbbr,
  formatStateAbbr,
  getCountryForState,
  getCountrySuggestOptions,
  getStateSuggestOptions,
} from '../../lib/places'
import { usePics, Modal, ErrorMessage, apiError, FieldLabel } from './shared'
import { MoneyHint, UsdAmount } from '../../components/ui/Money'

export const NewManualSaleDialog = ({ isAdmin = false, initialData, onClose, onSaved }: {
  /** Only admins choose the PIC; everyone else owns what they record. */
  isAdmin?: boolean
  initialData?: {
    companyName?: string
    contactPerson?: string
    phone?: string
    email?: string
    stateProvince?: string
    country?: string
    picId?: string
  }
  onClose: () => void
  onSaved: () => void
}) => {
  const pics = usePics()
  const [companyName, setCompanyName] = useState(initialData?.companyName ?? '')
  const [contactPerson, setContactPerson] = useState(initialData?.contactPerson ?? '')
  const [phone, setPhone] = useState(initialData?.phone ?? '')
  const [email, setEmail] = useState(initialData?.email ?? '')
  const [picId, setPicId] = useState(initialData?.picId ?? '')
  const [totalUnits, setTotalUnits] = useState(1)
  // Entered per unit; the totals below are derived, never typed. Revenue is what the
  // sale generates in full, profit is the per-unit margin across those units.
  const [buyPerUnit, setBuyPerUnit] = useState(0)
  const [sellPerUnit, setSellPerUnit] = useState(0)
  const [stateProvince, setStateProvince] = useState(initialData?.stateProvince ?? '')
  const [country, setCountry] = useState(initialData?.country ?? '')
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')

  const units = Number(totalUnits) || 0
  const buyingCost = (Number(buyPerUnit) || 0) * units
  const revenue = (Number(sellPerUnit) || 0) * units
  const grossProfit = revenue - buyingCost

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!companyName.trim()) return
    if (email.trim() && !hasAtSymbol(email)) {
      setError('Email must contain an "@"')
      return
    }
    setWorking(true)
    setError('')
    try {
      await api.post('/deals/sales', {
        companyName: companyName.trim(),
        contactPerson: contactPerson.trim() || undefined,
        phone: formatPhoneNumber(phone).trim() || undefined,
        email: email.trim() || undefined,
        picId: picId || undefined,
        totalUnits,
        buyingCost,
        revenue,
        stateProvince: formatStateAbbr(stateProvince.trim()) || undefined,
        country: formatCountryAbbr(country.trim()) || undefined,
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
    <Modal title="Record sale manually" description="For a sale that didn't start from a quotation." onClose={onClose}>
      <form onSubmit={submit}>
        <div className="modal-body" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div style={{ gridColumn: '1 / -1' }}>
            <FieldLabel label="Company" required />
            <input className="inp" value={companyName} onChange={event => setCompanyName(event.target.value)} placeholder="Company name" required />
          </div>
          <div>
            <FieldLabel label="Contact person" optional />
            <input className="inp" value={contactPerson} onChange={event => setContactPerson(event.target.value)} placeholder="Full name" />
          </div>
          {isAdmin && (
            <div>
              <FieldLabel label="PIC" optional />
              <select className="inp" value={picId} onChange={event => setPicId(event.target.value)}>
                <option value="">Unassigned (assign to me)</option>
                {pics.map(pic => <option key={pic.id} value={pic.id}>{pic.name}</option>)}
              </select>
            </div>
          )}
          <div>
            <FieldLabel label="Phone" optional />
            <input
              className="inp"
              value={phone}
              onChange={event => setPhone(formatPhoneAsYouType(event.target.value))}
              onBlur={() => setPhone(formatPhoneNumber(phone))}
              placeholder="(555) 000-0000"
            />
          </div>
          <div>
            <FieldLabel label="Email" optional />
            <input className="inp" type="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="name@company.com" />
          </div>
          <div>
            <FieldLabel label="Country" optional />
            <SuggestInput
              value={country}
              onChange={val => {
                setCountry(val)
                const norm = formatCountryAbbr(val)
                if (stateProvince && norm) {
                  const stateCountry = getCountryForState(stateProvince)
                  if (stateCountry && stateCountry !== norm) setStateProvince('')
                }
              }}
              onBlur={() => setCountry(formatCountryAbbr(country))}
              options={getCountrySuggestOptions()}
              placeholder="e.g. US, CA"
            />
          </div>
          <div>
            <FieldLabel label="State / Province" optional />
            <SuggestInput
              value={stateProvince}
              onChange={val => {
                setStateProvince(val)
                const inferred = getCountryForState(val)
                if (inferred && !country) setCountry(inferred)
              }}
              onBlur={() => {
                const formatted = formatStateAbbr(stateProvince)
                setStateProvince(formatted)
                const inferred = getCountryForState(formatted)
                if (inferred && (!country || country !== inferred)) setCountry(inferred)
              }}
              options={getStateSuggestOptions(country)}
              placeholder="e.g. TX, CA, ON"
            />
          </div>
          <div>
            <FieldLabel label="Units" required />
            <input className="inp" type="number" min="1" value={totalUnits} onChange={event => setTotalUnits(Number(event.target.value))} required />
          </div>
          <div>
            <FieldLabel label="Tracking buy per unit (USD)" required />
            <input className="inp" type="number" min="0" step="1" value={buyPerUnit || ''} onChange={event => setBuyPerUnit(event.target.value === '' ? 0 : Number(event.target.value))} placeholder="0" required />
            <MoneyHint value={buyPerUnit} />
          </div>
          <div>
            <FieldLabel label="Tracking sell per unit (USD)" required />
            <input className="inp" type="number" min="0" step="1" value={sellPerUnit || ''} onChange={event => setSellPerUnit(event.target.value === '' ? 0 : Number(event.target.value))} placeholder="0" required />
            <MoneyHint value={sellPerUnit} />
          </div>
          <div className="summary-box" style={{ gridColumn: '1 / -1' }}>
            <div>
              <div className="stat-label">Total buying cost</div>
              <div className="summary-num"><UsdAmount value={buyingCost} /></div>
            </div>
            <div>
              <div className="stat-label">Revenue</div>
              <div className="summary-num"><UsdAmount value={revenue} /></div>
            </div>
            <div>
              <div className="stat-label">Gross profit</div>
              <div className="summary-num" style={{ color: grossProfit < 0 ? 'var(--red-text)' : undefined }}><UsdAmount value={grossProfit} /></div>
            </div>
          </div>
          <div style={{ gridColumn: '1 / -1' }}><ErrorMessage message={error} /></div>
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={working || !companyName.trim()}>{working ? 'Recording…' : 'Record sale'}</button>
        </div>
      </form>
    </Modal>
  )
}
