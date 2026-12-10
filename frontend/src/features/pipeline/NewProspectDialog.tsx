/**
 * New prospect, entered manually.
 */
import { useState, type FormEvent } from 'react'
import { confirmContactMatch } from './confirmContactMatch'
import { api } from '../../lib/api'
import { TerritoryWarning } from '../../lib/territories'
import { formatPhoneNumber, formatPhoneAsYouType, hasAtSymbol } from '../../lib/formatters'
import SuggestInput from '../../components/ui/SuggestInput'
import {
  formatCountryAbbr,
  formatStateAbbr,
  formatCityTitleCase,
  getCountryForState,
  lookupCity,
  getCountrySuggestOptions,
  getStateSuggestOptions,
  getCitySuggestOptions,
  isKnownCountry,
} from '../../lib/places'
import { usePics, Modal, ErrorMessage, apiError, FieldLabel } from './shared'

const INDUSTRY_OPTIONS = ['Containers', 'Farms', 'Construction', 'Trucking', 'Logistics', 'Storage', 'Others']

export const NewProspectDialog = ({ isAdmin = false, onClose, onSaved }: {
  /** Only admins choose the PIC; everyone else owns what they add. */
  isAdmin?: boolean
  onClose: () => void
  onSaved: () => void
}) => {
  const pics = usePics()
  const [companyName, setCompanyName] = useState('')
  const [contactPerson, setContactPerson] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [picId, setPicId] = useState('')
  const [category, setCategory] = useState<'Proceed' | 'Removed'>('Proceed')
  const [smsDeliverability, setSmsDeliverability] = useState<'Call/Text' | 'Calls Only' | 'Text Only' | ''>('')
  const [industry, setIndustry] = useState('')
  const [industryOther, setIndustryOther] = useState('')
  const [serviceLocation, setServiceLocation] = useState('')
  const [country, setCountry] = useState('')
  const [stateProvince, setStateProvince] = useState('')
  const [city, setCity] = useState('')
  const [dateAdded, setDateAdded] = useState('')
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')

  const handleCountryChange = (val: string) => {
    setCountry(val)
    const norm = formatCountryAbbr(val)
    if (stateProvince && isKnownCountry(norm)) {
      const stateCountry = getCountryForState(stateProvince)
      if (stateCountry && stateCountry !== norm) {
        setStateProvince('')
        setCity('')
      }
    }
  }

  const handleCountryBlur = () => {
    setCountry(formatCountryAbbr(country))
  }

  // A state or city only fills in what is still blank. Overwriting a chosen value would turn
  // Ontario, Canada into Ontario, California the moment the city was typed.
  const handleStateChange = (val: string) => {
    setStateProvince(val)
    const inferred = getCountryForState(val)
    if (inferred && !country) setCountry(inferred)
  }

  const handleStateBlur = () => {
    const formatted = formatStateAbbr(stateProvince)
    setStateProvince(formatted)
    const inferred = getCountryForState(formatted)
    if (inferred && !country) setCountry(inferred)
  }

  const handleCityChange = (val: string) => setCity(val)

  // Looked up once the city is finished, not on every keystroke, so a half-typed name
  // cannot fill in the wrong state on the way to the right one.
  const handleCityBlur = () => {
    const formatted = formatCityTitleCase(city)
    setCity(formatted)
    const match = lookupCity(formatted, stateProvince, country)
    if (match) {
      if (!stateProvince) setStateProvince(match.state)
      if (!country) setCountry(match.country)
    }
  }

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
      const decision = await confirmContactMatch({ phone, email, contactPerson, companyName })
      if (!decision) return
      await api.post('/leads/prospects', {
        newContact: decision.newContact || undefined,
        companyName: companyName.trim(),
        contactPerson: contactPerson.trim() || undefined,
        phone: formatPhoneNumber(phone).trim() || undefined,
        email: email.trim() || undefined,
        picId: picId || undefined,
        category,
        smsDeliverability: smsDeliverability || undefined,
        industry: (industry === 'Others' ? industryOther.trim() : industry) || undefined,
        serviceLocation: serviceLocation.trim() || undefined,
        country: formatCountryAbbr(country.trim()) || undefined,
        stateProvince: formatStateAbbr(stateProvince.trim()) || undefined,
        city: formatCityTitleCase(city.trim()) || undefined,
        dateAdded: dateAdded || undefined,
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
    <Modal title="New prospect" description="Add a single prospect by hand, outside a spreadsheet import." onClose={onClose}>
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
          <div>
            <FieldLabel label="Date added" optional />
            <input className="inp" type="date" value={dateAdded} onChange={event => setDateAdded(event.target.value)} />
          </div>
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
            <FieldLabel label="Category" required />
            <select className="inp" value={category} onChange={event => setCategory(event.target.value as typeof category)}>
              <option value="Proceed">Proceed</option>
              <option value="Removed">Removed</option>
            </select>
          </div>
          <div>
            <FieldLabel label="SMS deliverability" optional />
            <select className="inp" value={smsDeliverability} onChange={event => setSmsDeliverability(event.target.value as typeof smsDeliverability)}>
              <option value="">Unknown</option>
              <option value="Call/Text">Call/Text</option>
              <option value="Calls Only">Calls Only</option>
              <option value="Text Only">Text Only</option>
            </select>
          </div>
          <div>
            <FieldLabel label="Industry" optional />
            <select className="inp" value={industry} onChange={event => setIndustry(event.target.value)}>
              <option value="">Not specified</option>
              {INDUSTRY_OPTIONS.map(value => <option key={value} value={value}>{value}</option>)}
            </select>
          </div>
          {industry === 'Others' && (
            <div>
              <FieldLabel label="Specify industry" optional />
              <input className="inp" value={industryOther} onChange={event => setIndustryOther(event.target.value)} />
            </div>
          )}
          <div>
            <FieldLabel label="Service location" optional />
            <input className="inp" value={serviceLocation} onChange={event => setServiceLocation(event.target.value)} placeholder="Location or yard" />
          </div>
          <div>
            <FieldLabel label="Country" optional />
            <SuggestInput
              value={country}
              onChange={val => handleCountryChange(val)}
              onBlur={handleCountryBlur}
              options={getCountrySuggestOptions()}
              placeholder="e.g. US, CA"
            />
          </div>
          <div>
            <FieldLabel label="State / Province" optional />
            <SuggestInput
              value={stateProvince}
              onChange={val => handleStateChange(val)}
              onBlur={handleStateBlur}
              options={getStateSuggestOptions(country)}
              placeholder="e.g. TX, CA, ON"
            />
            <TerritoryWarning state={stateProvince} />
          </div>
          <div>
            <FieldLabel label="City" optional />
            <SuggestInput
              value={city}
              onChange={val => handleCityChange(val)}
              onBlur={handleCityBlur}
              options={getCitySuggestOptions(stateProvince, country)}
              placeholder={stateProvince ? `Type city in ${stateProvince}...` : 'Type city...'}
            />
          </div>
          <div style={{ gridColumn: '1 / -1' }}><ErrorMessage message={error} /></div>
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={working || !companyName.trim()}>{working ? 'Creating…' : 'Create prospect'}</button>
        </div>
      </form>
    </Modal>
  )
}
