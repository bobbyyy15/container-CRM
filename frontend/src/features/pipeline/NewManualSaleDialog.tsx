/**
 * Record a sale by hand (no quotation), also used by "New customer".
 */
import { useState, type FormEvent } from 'react'
import { api } from '../../lib/api'
import { TerritoryWarning } from '../../lib/territories'
import AccountChoice, { accountChoiceError, type AccountChoiceValue } from '../sales/AccountChoice'
import { formatPhoneNumber, formatPhoneAsYouType, hasAtSymbol } from '../../lib/formatters'
import SuggestInput from '../../components/ui/SuggestInput'
import {
  formatCountryAbbr,
  formatStateAbbr,
  getCountryForState,
  getCountrySuggestOptions,
  getStateSuggestOptions,
  formatCityTitleCase,
  isKnownCountry,
} from '../../lib/places'
import { useCatalog, usePics, Modal, ErrorMessage, apiError, FieldLabel } from './shared'
import { MoneyHint, UsdAmount } from '../../components/ui/Money'

export const NewManualSaleDialog = ({ isAdmin = false, initialData, onClose, onSaved }: {
  /** Only admins choose the PIC; everyone else owns what they record. */
  isAdmin?: boolean
  initialData?: {
    /** Opened for an existing customer account: the sale is a repeat on that account. */
    customerAccountId?: string
    clientCode?: string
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
  const [city, setCity] = useState('')
  // What was sold, and when. A sale recorded after the fact is dated by the person
  // entering it; today is only the starting value.
  const [saleDate, setSaleDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [containerSizeId, setContainerSizeId] = useState('')
  const [containerConditionId, setContainerConditionId] = useState('')
  // Their own reference. Left blank, the database allocates the next WAVE number, so the
  // field is optional but always editable.
  const [releaseNumber, setReleaseNumber] = useState('')
  const [invoiceNumber, setInvoiceNumber] = useState('')
  const [containerCategoryId, setContainerCategoryId] = useState('')
  const sizes = useCatalog('/catalog/sizes')
  const conditions = useCatalog('/catalog/conditions')
  const types = useCatalog('/catalog/categories')
  // Required: whether this sale opens a new customer account or adds to an existing one.
  // Opened from an Active Client, the account is already known.
  const [account, setAccount] = useState<AccountChoiceValue>(() => (initialData?.customerAccountId
    ? {
        firstTransaction: false,
        customerAccountId: initialData.customerAccountId,
        accountLabel: [initialData.companyName, initialData.contactPerson].filter(Boolean).join(' · '),
      }
    : { firstTransaction: null }))
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')

  const units = Number(totalUnits) || 0
  const buyingCost = (Number(buyPerUnit) || 0) * units
  const revenue = (Number(sellPerUnit) || 0) * units
  const grossProfit = revenue - buyingCost
  const firstTransaction = account.firstTransaction === true

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const accountError = accountChoiceError(account)
    if (accountError) {
      setError(accountError)
      return
    }
    if (firstTransaction && !companyName.trim()) return
    // A new client is recorded with both ways to reach them, so a repurchase can find them.
    if (firstTransaction && (!phone.trim() || !email.trim())) {
      setError("A first transaction needs the customer's phone and email.")
      return
    }
    if (email.trim() && !hasAtSymbol(email)) {
      setError('Email must contain an "@"')
      return
    }
    setWorking(true)
    setError('')
    try {
      await api.post('/deals/sales', {
        firstTransaction: account.firstTransaction,
        customerAccountId: account.firstTransaction === false ? account.customerAccountId : undefined,
        // An existing account already knows its company and contact.
        ...(firstTransaction ? {
          companyName: companyName.trim(),
          contactPerson: contactPerson.trim() || undefined,
          phone: formatPhoneNumber(phone).trim() || undefined,
          email: email.trim() || undefined,
          picId: picId || undefined,
          stateProvince: formatStateAbbr(stateProvince.trim()) || undefined,
          country: formatCountryAbbr(country.trim()) || undefined,
          city: formatCityTitleCase(city.trim()) || undefined,
        } : {}),
        totalUnits,
        // Rates only; the server derives Total Buy, Total Sell and Profit.
        buyingRate: Number(buyPerUnit) || 0,
        sellingPrice: Number(sellPerUnit) || 0,
        containerSizeId: containerSizeId || undefined,
        containerConditionId: containerConditionId || undefined,
        containerCategoryId: containerCategoryId || undefined,
        invoiceNumber: invoiceNumber.trim() || undefined,
        releaseNumber: releaseNumber.trim().toUpperCase() || undefined,
        saleDate: saleDate || undefined,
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
          <AccountChoice value={account} onChange={setAccount} />
          {firstTransaction && (<>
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
            <FieldLabel label="Phone" required />
            <input
              className="inp"
              value={phone}
              onChange={event => setPhone(formatPhoneAsYouType(event.target.value))}
              onBlur={() => setPhone(formatPhoneNumber(phone))}
              placeholder="(555) 000-0000"
            />
          </div>
          <div>
            <FieldLabel label="Email" required />
            <input className="inp" type="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="name@company.com" />
          </div>
          <div>
            <FieldLabel label="Country" optional />
            <SuggestInput
              value={country}
              onChange={val => {
                setCountry(val)
                const norm = formatCountryAbbr(val)
                if (stateProvince && isKnownCountry(norm)) {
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
            <FieldLabel label="City" optional />
            <input className="inp" value={city} onChange={event => setCity(event.target.value)} onBlur={() => setCity(formatCityTitleCase(city))} placeholder="e.g. Pueblo" />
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
                if (inferred && !country) setCountry(inferred)
              }}
              options={getStateSuggestOptions(country)}
              placeholder="e.g. TX, CA, ON"
            />
            <TerritoryWarning state={stateProvince} />
          </div>
          </>)}
          <div>
            <FieldLabel label="Invoice number" optional />
            <input className="inp" value={invoiceNumber} onChange={event => setInvoiceNumber(event.target.value)} placeholder="From the invoice" />
          </div>
          <div>
            <FieldLabel label="Release number" optional />
            <input className="inp" value={releaseNumber} onChange={event => setReleaseNumber(event.target.value)} placeholder="WAVE-10317 (blank allocates the next)" />
          </div>
          <div>
            <FieldLabel label="Type" optional />
            <select className="inp" value={containerCategoryId} onChange={event => setContainerCategoryId(event.target.value)}>
              <option value="">Not specified</option>
              {types.map(type => <option key={type.id} value={type.id}>{(type as any).code ? `${(type as any).code} — ${type.name}` : type.name}</option>)}
            </select>
          </div>
          <div>
            <FieldLabel label="Date of sale" required />
            <input className="inp" type="date" value={saleDate} max={new Date().toISOString().slice(0, 10)} onChange={event => setSaleDate(event.target.value)} required />
          </div>
          <div>
            <FieldLabel label="Container size" optional />
            <select className="inp" value={containerSizeId} onChange={event => setContainerSizeId(event.target.value)}>
              <option value="">Not specified</option>
              {sizes.map(size => <option key={size.id} value={size.id}>{size.name}</option>)}
            </select>
          </div>
          <div>
            <FieldLabel label="Condition" optional />
            <select className="inp" value={containerConditionId} onChange={event => setContainerConditionId(event.target.value)}>
              <option value="">Not specified</option>
              {conditions.map(condition => <option key={condition.id} value={condition.id}>{condition.name}</option>)}
            </select>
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
          <button className="btn btn-primary" disabled={working || account.firstTransaction === null || (firstTransaction && (!companyName.trim() || !phone.trim() || !email.trim()))}>{working ? 'Recording…' : 'Record sale'}</button>
        </div>
      </form>
    </Modal>
  )
}
