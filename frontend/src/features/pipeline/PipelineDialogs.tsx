import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { TerritoryWarning } from '../../lib/territories'
import { api } from '../../lib/api'
import { fetchCached, getFromCache } from '../../lib/dataCache'
import { formatPhoneNumber, formatPhoneAsYouType, hasAtSymbol } from '../../lib/formatters'
import SuggestInput from '../../components/ui/SuggestInput'
import AccountChoice, { accountChoiceError, type AccountChoiceValue } from '../sales/AccountChoice'
import {
  COUNTRY_OPTIONS,
  STATE_PROVINCE_OPTIONS,
  COMMON_CITIES,
  formatCountryAbbr,
  formatStateAbbr,
  formatCityTitleCase,
  getStatesForCountry,
  getCountryForState,
  getCitiesForState,
  getCitiesForCountry,
  lookupCity,
  isKnownCountry,
  getCountrySuggestOptions,
  getStateSuggestOptions,
  getCitySuggestOptions,
} from '../../lib/places'

type CatalogOption = { id: string; name: string }

const useCatalog = (path: string) => {
  const [options, setOptions] = useState<CatalogOption[]>(() => getFromCache(`catalog:${path}`) ?? [])
  useEffect(() => {
    let cancelled = false
    fetchCached(`catalog:${path}`, () => api.get(path).then(res => res.data.data ?? []), 300_000)
      .then(data => { if (!cancelled) setOptions(data) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [path])
  return options
}

export type PicOption = { id: string; name: string }

export const usePics = () => {
  const [options, setOptions] = useState<PicOption[]>(() => getFromCache('pics:all') ?? [])
  useEffect(() => {
    let cancelled = false
    fetchCached('pics:all', () => api.get('/pics').then(res => res.data.data ?? []), 300_000)
      .then(data => { if (!cancelled) setOptions(data) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])
  return options
}

export type WarmLeadOption = { id: string; company: string; contact: string }
export type InquiryOption = { id: string; ref: string; company: string; contact: string }
export type QuotationOption = {
  id: string; ref: string; co: string; status: string; qty: number; sellTotal: number
  /** The customer account the quotation's inquiry is tied to, when it is. */
  inquiryAccountId?: string | null
  inquiryClientCode?: string
}

const Modal = ({ title, description, onClose, children }: {
  title: string
  description: string
  onClose: () => void
  children: ReactNode
}) => (
  <div className="overlay" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
    <div className="modal" style={{ width: 520 }} onClick={event => event.stopPropagation()}>
      <div className="modal-header">
        <div>
          <div className="modal-title">{title}</div>
          <div style={{ fontSize: 12, color: 'var(--t3)', marginTop: 3 }}>{description}</div>
        </div>
        <button className="btn btn-ghost btn-sm" onClick={onClose}>Close</button>
      </div>
      {children}
    </div>
  </div>
)

const ErrorMessage = ({ message }: { message: string }) => message
  ? <div style={{ padding: '9px 11px', borderRadius: 8, background: 'var(--red-bg)', color: 'var(--red)', fontSize: 12 }}>{message}</div>
  : null

const apiError = (error: any) => error.response?.data?.error?.message ?? error.message ?? 'The operation failed.'

const FieldLabel = ({ label, required, optional, style }: { label: string; required?: boolean; optional?: boolean; style?: React.CSSProperties }) => (
  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6, ...style }}>
    {label}
    {required && <span style={{ color: 'var(--red, #DC2626)', marginLeft: 3, fontWeight: 700 }} title="Required">*</span>}
    {optional && <span style={{ color: 'var(--t4)', fontWeight: 400, fontSize: 11, marginLeft: 4 }}>(optional)</span>}
  </label>
)

export const NewInquiryDialog = ({ warmLeads, initialId, initialIdentity, customerAccountId, onClose, onSaved }: {
  warmLeads: WarmLeadOption[]
  initialId?: string
  initialIdentity?: string
  /** The customer account the inquiry is raised for, e.g. from an Active Client. */
  customerAccountId?: string
  onClose: () => void
  onSaved: () => void
}) => {
  const sizes = useCatalog('/catalog/sizes')
  const conditions = useCatalog('/catalog/conditions')
  const pics = usePics()
  // A Warm Lead usually starts the chain, but an existing customer/contact can get a fresh
  // inquiry with no Warm Lead in between at all.
  const [source, setSource] = useState<'warmLead' | 'manual'>(initialId ? 'warmLead' : 'manual')
  const [warmLeadId, setWarmLeadId] = useState(initialId ?? warmLeads[0]?.id ?? '')
  const [identity, setIdentity] = useState(initialIdentity ?? '')
  const [lookupState, setLookupState] = useState<'idle' | 'searching' | 'found' | 'notfound'>('idle')
  const [matchedStage, setMatchedStage] = useState<string | null>(null)
  const [companyName, setCompanyName] = useState('')
  const [contactPerson, setContactPerson] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [stateProvince, setStateProvince] = useState('')
  const [country, setCountry] = useState('')
  // Where the customer is, in full: state and country alone left the address half
  // recorded at the one moment somebody is actually looking them up.
  const [city, setCity] = useState('')
  const [picId, setPicId] = useState('')
  const [containerSizeId, setContainerSizeId] = useState('')
  const [containerConditionId, setContainerConditionId] = useState('')
  const [quantity, setQuantity] = useState(1)
  const [neededByDate, setNeededByDate] = useState('')
  const [askingPrice, setAskingPrice] = useState('')
  const [requirements, setRequirements] = useState('')
  const [specialRequirements, setSpecialRequirements] = useState('')
  const [remarks, setRemarks] = useState('')
  const [followUpDate, setFollowUpDate] = useState('')
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => { if (!containerSizeId && sizes.length) setContainerSizeId(sizes[0].id) }, [sizes, containerSizeId])
  useEffect(() => { if (!containerConditionId && conditions.length) setContainerConditionId(conditions[0].id) }, [conditions, containerConditionId])

  // Resolve typed email/phone/name to an existing client and auto-fill the rest of the form.
  useEffect(() => {
    const value = identity.trim()
    if (source !== 'manual' || value.length < 3) { setLookupState('idle'); setMatchedStage(null); return }

    setLookupState('searching')
    let cancelled = false
    const handle = setTimeout(() => {
      api.get('/leads/client-lookup', { params: { identity: value } })
        .then(response => {
          if (cancelled) return
          const match = response.data.data
          if (!match) { setLookupState('notfound'); setMatchedStage(null); return }

          setLookupState('found')
          setMatchedStage(match.stage ?? null)
          setCompanyName(match.company_name ?? '')
          setContactPerson(match.contact_person ?? '')
          setEmail(match.email ?? '')
          setPhone(formatPhoneNumber(match.phone ?? ''))
          setStateProvince(match.state_province ?? '')
          setCountry(match.country ?? '')
          // Keep the inquiry with whoever already owns the relationship.
          if (match.pic_id) setPicId(match.pic_id)
        })
        .catch(() => { if (!cancelled) setLookupState('notfound') })
    }, 350)

    return () => { cancelled = true; clearTimeout(handle) }
  }, [identity, source])

  const clearLookup = () => {
    setIdentity('')
    setLookupState('idle')
    setMatchedStage(null)
    setCompanyName('')
    setContactPerson('')
    setPhone('')
    setEmail('')
    setStateProvince('')
    setCountry('')
    setPicId('')
  }

  // Either an identity that resolved to a client, or a company typed in by hand.
  const canSubmit = containerSizeId && containerConditionId
    && (source === 'warmLead'
      ? Boolean(warmLeadId)
      : Boolean(companyName.trim()) || (lookupState === 'found' && Boolean(identity.trim())))

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!canSubmit) return
    if (email.trim() && !hasAtSymbol(email)) {
      setError('Email must contain an "@"')
      return
    }
    setWorking(true)
    setError('')
    try {
      const shared = {
        containerSizeId,
        containerConditionId,
        quantity,
        neededByDate: neededByDate || undefined,
        askingPrice: askingPrice ? Number(askingPrice) : undefined,
        requirements: requirements.trim() || undefined,
        specialRequirements: specialRequirements.trim() || undefined,
        remarks: remarks.trim() || undefined,
        followUpDate: followUpDate || undefined,
        customerAccountId: customerAccountId || undefined,
      }
      if (source === 'warmLead') {
        await api.post(`/leads/warm-leads/${warmLeadId}/create-inquiry`, {
          ...shared,
          stateProvince: formatStateAbbr(stateProvince.trim()) || undefined,
          country: formatCountryAbbr(country.trim()) || undefined,
          city: formatCityTitleCase(city.trim()) || undefined,
        })
      } else {
        await api.post('/leads/inquiries', {
          ...shared,
          companyName: companyName.trim(),
          contactPerson: contactPerson.trim() || undefined,
          phone: formatPhoneNumber(phone).trim() || undefined,
          email: email.trim() || undefined,
          stateProvince: formatStateAbbr(stateProvince.trim()) || undefined,
          country: formatCountryAbbr(country.trim()) || undefined,
          city: formatCityTitleCase(city.trim()) || undefined,
          picId: picId || undefined,
        })
      }
      onSaved()
      onClose()
    } catch (caught) {
      setError(apiError(caught))
    } finally {
      setWorking(false)
    }
  }

  return (
    <Modal title="Create inquiry" description="Start from a Warm Lead or record a direct customer inquiry with automatic client lookup." onClose={onClose}>
      <form onSubmit={submit}>
        <div className="modal-body" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div className="tabs" style={{ gridColumn: '1 / -1', padding: 0 }}>
            <button type="button" className={`tab${source === 'warmLead' ? ' active' : ''}`} onClick={() => setSource('warmLead')}>From Warm Lead</button>
            <button type="button" className={`tab${source === 'manual' ? ' active' : ''}`} onClick={() => setSource('manual')}>Direct Inquiry (Fast Lookup)</button>
          </div>

          {source === 'warmLead' ? (
            warmLeads.length ? (
              <>
                <div style={{ gridColumn: '1 / -1' }}>
                  <FieldLabel label="Warm lead" required />
                  <select className="inp" value={warmLeadId} onChange={event => setWarmLeadId(event.target.value)} required>
                    {warmLeads.map(lead => <option key={lead.id} value={lead.id}>{lead.company} — {lead.contact}</option>)}
                  </select>
                </div>
              </>
            ) : (
              <div style={{ gridColumn: '1 / -1', padding: 12, background: 'var(--brand-bg)', borderRadius: 8, fontSize: 12 }}>
                There are no active warm leads. Convert a Prospect, add a Warm Lead directly, or switch to "Direct Inquiry".
              </div>
            )
          ) : (
            <>
              {/* Quick Client Lookup Card */}
              <div style={{
                gridColumn: '1 / -1',
                padding: '12px 14px',
                borderRadius: 8,
                border: '1px solid var(--border-s, #E5E7EB)',
                background: 'var(--surface-subtle, rgba(0,0,0,0.02))',
                display: 'flex',
                flexDirection: 'column',
                gap: 6
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--t1)', display: 'flex', alignItems: 'center', gap: 5 }}>
                    <span>⚡ Quick Client Auto-Lookup</span>
                  </div>
                  {identity && (
                    <button
                      type="button"
                      onClick={clearLookup}
                      style={{ fontSize: 11, background: 'none', border: 'none', color: 'var(--t4)', cursor: 'pointer', textDecoration: 'underline' }}
                    >
                      Clear & Search Again
                    </button>
                  )}
                </div>
                <input
                  className="inp"
                  value={identity}
                  onChange={event => setIdentity(event.target.value)}
                  placeholder="Enter client email, phone number, or company name…"
                  autoFocus
                />
                <div style={{ fontSize: 11.5, marginTop: 2, display: 'flex', alignItems: 'center', gap: 6 }}>
                  {lookupState === 'searching' && (
                    <span style={{ color: 'var(--brand, #2563EB)' }}>🔍 Searching records across CRM…</span>
                  )}
                  {lookupState === 'found' && (
                    <span style={{ color: 'var(--green, #16A34A)', fontWeight: 600 }}>
                      ✓ Existing client record found ({matchedStage?.replace('_', ' ')}). Details auto-filled below!
                    </span>
                  )}
                  {lookupState === 'notfound' && (
                    <span style={{ color: 'var(--amber, #D97706)' }}>
                      ℹ️ No existing record found. Fill in Company Name below to create a new client.
                    </span>
                  )}
                  {lookupState === 'idle' && (
                    <span style={{ color: 'var(--t4)' }}>
                      💡 Enter an email or phone to auto-pull all customer & PIC details without re-typing.
                    </span>
                  )}
                </div>
              </div>

              <div style={{ gridColumn: '1 / -1' }}>
                <FieldLabel label="Company" required />
                <div style={{ position: 'relative' }}>
                  <input
                    className="inp"
                    value={companyName}
                    onChange={event => setCompanyName(event.target.value)}
                    placeholder="Company Name"
                    required
                  />
                  {lookupState === 'found' && companyName && (
                    <span style={{
                      position: 'absolute',
                      right: 10,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      fontSize: 10,
                      fontWeight: 600,
                      color: 'var(--green, #16A34A)',
                      background: 'rgba(22, 163, 74, 0.1)',
                      padding: '2px 6px',
                      borderRadius: 4
                    }}>
                      Auto-filled
                    </span>
                  )}
                </div>
              </div>
              <div>
                <FieldLabel label="Contact person" optional />
                <input className="inp" value={contactPerson} onChange={event => setContactPerson(event.target.value)} placeholder="Full Name" />
              </div>
              <div>
                <FieldLabel label="PIC (Account Owner)" optional />
                <select className="inp" value={picId} onChange={event => setPicId(event.target.value)}>
                  <option value="">Unassigned</option>
                  {pics.map(pic => <option key={pic.id} value={pic.id}>{pic.name}</option>)}
                </select>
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
            </>
          )}

          {(source === 'warmLead' ? warmLeads.length > 0 : true) && <>
            <div>
              <FieldLabel label="City" optional />
              <input className="inp" value={city} onChange={event => setCity(event.target.value)} onBlur={() => setCity(formatCityTitleCase(city))} placeholder="e.g. Pueblo" />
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
                placeholder="Type country (e.g. US, CA)..."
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
                  if (inferred && !country) setCountry(inferred)
                }}
                options={getStateSuggestOptions(country)}
                placeholder="Type state (e.g. TX, CA, ON)..."
              />
              <TerritoryWarning state={stateProvince} />
            </div>
            <div>
              <FieldLabel label="Container size" required />
              <select className="inp" value={containerSizeId} onChange={event => setContainerSizeId(event.target.value)} required>
                {sizes.map(size => <option key={size.id} value={size.id}>{size.name}</option>)}
              </select>
            </div>
            <div>
              <FieldLabel label="Condition" required />
              <select className="inp" value={containerConditionId} onChange={event => setContainerConditionId(event.target.value)} required>
                {conditions.map(condition => <option key={condition.id} value={condition.id}>{condition.name}</option>)}
              </select>
            </div>
            <div>
              <FieldLabel label="Quantity" required />
              <input className="inp" type="number" min="1" value={quantity} onChange={event => setQuantity(Number(event.target.value))} required />
            </div>
            <div>
              <FieldLabel label="Asking price ($)" optional />
              <input className="inp" type="number" min="0" step="0.01" value={askingPrice} onChange={event => setAskingPrice(event.target.value)} placeholder="Target budget" />
            </div>
            <div>
              <FieldLabel label="Needed by" optional />
              <input className="inp" type="date" value={neededByDate} onChange={event => setNeededByDate(event.target.value)} />
            </div>
            <div>
              <FieldLabel label="Follow-up date" optional />
              <input className="inp" type="date" value={followUpDate} onChange={event => setFollowUpDate(event.target.value)} />
            </div>
            <div style={{ gridColumn: '1 / -1' }}>
              <FieldLabel label="Inquiry details" optional />
              <textarea className="inp" rows={3} value={requirements} onChange={event => setRequirements(event.target.value)} placeholder="What the customer is asking for…" />
            </div>
            <div style={{ gridColumn: '1 / -1' }}>
              <FieldLabel label="Special requirements" optional />
              <textarea className="inp" rows={2} value={specialRequirements} onChange={event => setSpecialRequirements(event.target.value)} placeholder="Liftgate delivery, modification, timing constraints…" />
            </div>
            <div style={{ gridColumn: '1 / -1' }}>
              <FieldLabel label="Remarks" optional />
              <textarea className="inp" rows={2} value={remarks} onChange={event => setRemarks(event.target.value)} placeholder="Internal notes…" />
            </div>
          </>}
          <div style={{ gridColumn: '1 / -1' }}><ErrorMessage message={error} /></div>
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={working || !canSubmit}>{working ? 'Creating…' : 'Create Inquiry'}</button>
        </div>
      </form>
    </Modal>
  )
}

export const NewWarmLeadDialog = ({ initialIdentity, onClose, onSaved }: {
  initialIdentity?: string
  onClose: () => void
  onSaved: () => void
}) => {
  const pics = usePics()
  const [identity, setIdentity] = useState(initialIdentity ?? '')
  const [lookupState, setLookupState] = useState<'idle' | 'searching' | 'found' | 'notfound'>('idle')
  const [matchedStage, setMatchedStage] = useState<string | null>(null)
  const [companyName, setCompanyName] = useState('')
  const [contactPerson, setContactPerson] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [stateProvince, setStateProvince] = useState('')
  const [country, setCountry] = useState('')
  const [picId, setPicId] = useState('')
  const [notes, setNotes] = useState('')
  const [previousInquiryIndicator, setPreviousInquiryIndicator] = useState(false)
  const [source, setSource] = useState('')
  const [followUpDate, setFollowUpDate] = useState('')
  const [followUpNotes, setFollowUpNotes] = useState('')
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')

  // Resolve typed email/phone/name to an existing client and auto-fill the form
  useEffect(() => {
    const value = identity.trim()
    if (value.length < 3) { setLookupState('idle'); setMatchedStage(null); return }

    setLookupState('searching')
    let cancelled = false
    const handle = setTimeout(() => {
      api.get('/leads/client-lookup', { params: { identity: value } })
        .then(response => {
          if (cancelled) return
          const match = response.data.data
          if (!match) { setLookupState('notfound'); setMatchedStage(null); return }

          setLookupState('found')
          setMatchedStage(match.stage ?? null)
          setCompanyName(match.company_name ?? '')
          setContactPerson(match.contact_person ?? '')
          setEmail(match.email ?? '')
          setPhone(formatPhoneNumber(match.phone ?? ''))
          setStateProvince(match.state_province ?? '')
          setCountry(match.country ?? '')
          if (match.pic_id) setPicId(match.pic_id)
        })
        .catch(() => { if (!cancelled) setLookupState('notfound') })
    }, 350)

    return () => { cancelled = true; clearTimeout(handle) }
  }, [identity])

  const clearLookup = () => {
    setIdentity('')
    setLookupState('idle')
    setMatchedStage(null)
    setCompanyName('')
    setContactPerson('')
    setPhone('')
    setEmail('')
    setStateProvince('')
    setCountry('')
    setPicId('')
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!companyName.trim() || (!contactPerson.trim() && !phone.trim() && !email.trim())) return
    if (email.trim() && !hasAtSymbol(email)) {
      setError('Email must contain an "@"')
      return
    }
    setWorking(true)
    setError('')
    try {
      await api.post('/leads/warm-leads', {
        companyName: companyName.trim(),
        contactPerson: contactPerson.trim() || undefined,
        phone: formatPhoneNumber(phone).trim() || undefined,
        email: email.trim() || undefined,
        stateProvince: formatStateAbbr(stateProvince.trim()) || undefined,
        country: formatCountryAbbr(country.trim()) || undefined,
        picId: picId || undefined,
        notes: notes.trim() || undefined,
        previousInquiryIndicator,
        source: source.trim() || undefined,
        followUpDate: followUpDate || undefined,
        followUpNotes: followUpNotes.trim() || undefined,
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
    <Modal title="New warm lead" description="Record a warm lead with optional automatic client lookup." onClose={onClose}>
      <form onSubmit={submit}>
        <div className="modal-body" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          {/* Quick Client Lookup Card */}
          <div style={{
            gridColumn: '1 / -1',
            padding: '12px 14px',
            borderRadius: 8,
            border: '1px solid var(--border-s, #E5E7EB)',
            background: 'var(--surface-subtle, rgba(0,0,0,0.02))',
            display: 'flex',
            flexDirection: 'column',
            gap: 6
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--t1)', display: 'flex', alignItems: 'center', gap: 5 }}>
                <span>⚡ Quick Client Auto-Lookup</span>
              </div>
              {identity && (
                <button
                  type="button"
                  onClick={clearLookup}
                  style={{ fontSize: 11, background: 'none', border: 'none', color: 'var(--t4)', cursor: 'pointer', textDecoration: 'underline' }}
                >
                  Clear & Search Again
                </button>
              )}
            </div>
            <input
              className="inp"
              value={identity}
              onChange={event => setIdentity(event.target.value)}
              placeholder="Enter client email, phone number, or company name…"
              autoFocus
            />
            <div style={{ fontSize: 11.5, marginTop: 2, display: 'flex', alignItems: 'center', gap: 6 }}>
              {lookupState === 'searching' && (
                <span style={{ color: 'var(--brand, #2563EB)' }}>🔍 Searching records across CRM…</span>
              )}
              {lookupState === 'found' && (
                <span style={{ color: 'var(--green, #16A34A)', fontWeight: 600 }}>
                  ✓ Existing client record found ({matchedStage?.replace('_', ' ')}). Details auto-filled below!
                </span>
              )}
              {lookupState === 'notfound' && (
                <span style={{ color: 'var(--amber, #D97706)' }}>
                  ℹ️ No existing record found. Fill in Company Name below to create a new client.
                </span>
              )}
              {lookupState === 'idle' && (
                <span style={{ color: 'var(--t4)' }}>
                  💡 Enter an email or phone to auto-pull all customer & PIC details without re-typing.
                </span>
              )}
            </div>
          </div>

          <div style={{ gridColumn: '1 / -1' }}>
            <FieldLabel label="Company" required />
            <div style={{ position: 'relative' }}>
              <input
                className="inp"
                value={companyName}
                onChange={event => setCompanyName(event.target.value)}
                placeholder="Company Name"
                required
              />
              {lookupState === 'found' && companyName && (
                <span style={{
                  position: 'absolute',
                  right: 10,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  fontSize: 10,
                  fontWeight: 600,
                  color: 'var(--green, #16A34A)',
                  background: 'rgba(22, 163, 74, 0.1)',
                  padding: '2px 6px',
                  borderRadius: 4
                }}>
                  Auto-filled
                </span>
              )}
            </div>
          </div>
          <div style={{ gridColumn: '1 / -1', fontSize: 11, color: 'var(--t4)', marginTop: -6 }}>Add at least a contact person, phone, or email so this lead can be identified without a Prospect record.</div>
          <div>
            <FieldLabel label="Contact person" optional />
            <input className="inp" value={contactPerson} onChange={event => setContactPerson(event.target.value)} placeholder="Full Name" />
          </div>
          <div>
            <FieldLabel label="PIC (Account Owner)" optional />
            <select className="inp" value={picId} onChange={event => setPicId(event.target.value)}>
              <option value="">Unassigned</option>
              {pics.map(pic => <option key={pic.id} value={pic.id}>{pic.name}</option>)}
            </select>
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
              placeholder="Type country (e.g. US, CA)..."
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
                if (inferred && !country) setCountry(inferred)
              }}
              options={getStateSuggestOptions(country)}
              placeholder="Type state (e.g. TX, CA, ON)..."
            />
            <TerritoryWarning state={stateProvince} />
          </div>
          <div>
            <FieldLabel label="Source" optional />
            <input className="inp" value={source} onChange={event => setSource(event.target.value)} placeholder="Referral, cold call, trade show…" />
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 600, marginTop: 20 }}>
            <input type="checkbox" checked={previousInquiryIndicator} onChange={event => setPreviousInquiryIndicator(event.target.checked)} />
            Made a previous inquiry (details not on file)
          </label>
          <div>
            <FieldLabel label="Follow-up date" optional />
            <input className="inp" type="date" value={followUpDate} onChange={event => setFollowUpDate(event.target.value)} />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <FieldLabel label="Notes" optional />
            <textarea className="inp" rows={3} value={notes} onChange={event => setNotes(event.target.value)} placeholder="Whatever is still known about this contact…" />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <FieldLabel label="Follow-up notes" optional />
            <textarea className="inp" rows={2} value={followUpNotes} onChange={event => setFollowUpNotes(event.target.value)} placeholder="Next steps…" />
          </div>
          <div style={{ gridColumn: '1 / -1' }}><ErrorMessage message={error} /></div>
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={working || !companyName.trim() || (!contactPerson.trim() && !phone.trim() && !email.trim())}>{working ? 'Creating…' : 'Create Warm Lead'}</button>
        </div>
      </form>
    </Modal>
  )
}

const INDUSTRY_OPTIONS = ['Containers', 'Farms', 'Construction', 'Trucking', 'Logistics', 'Storage', 'Others']

export const NewProspectDialog = ({ onClose, onSaved }: {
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
      await api.post('/leads/prospects', {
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
    <Modal title="New prospect" description="Manually add a prospect that isn't from a spreadsheet import." onClose={onClose}>
      <form onSubmit={submit}>
        <div className="modal-body" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div style={{ gridColumn: '1 / -1' }}>
            <FieldLabel label="Company" required />
            <input className="inp" value={companyName} onChange={event => setCompanyName(event.target.value)} placeholder="Company Name" required />
          </div>
          <div>
            <FieldLabel label="Contact person" optional />
            <input className="inp" value={contactPerson} onChange={event => setContactPerson(event.target.value)} placeholder="Full Name" />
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
          <div>
            <FieldLabel label="PIC" optional />
            <select className="inp" value={picId} onChange={event => setPicId(event.target.value)}>
              <option value="">Unassigned</option>
              {pics.map(pic => <option key={pic.id} value={pic.id}>{pic.name}</option>)}
            </select>
          </div>
          <div>
            <FieldLabel label="Category" required />
            <select className="inp" value={category} onChange={event => setCategory(event.target.value as typeof category)}>
              <option value="Proceed">Proceed</option>
              <option value="Removed">Removed</option>
            </select>
          </div>
          <div>
            <FieldLabel label="SMS Deliverability" optional />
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
            <input className="inp" value={serviceLocation} onChange={event => setServiceLocation(event.target.value)} placeholder="Location or Yard" />
          </div>
          <div>
            <FieldLabel label="Country" optional />
            <SuggestInput
              value={country}
              onChange={val => handleCountryChange(val)}
              onBlur={handleCountryBlur}
              options={getCountrySuggestOptions()}
              placeholder="Type country (e.g. US, CA)..."
            />
          </div>
          <div>
            <FieldLabel label="State / Province" optional />
            <SuggestInput
              value={stateProvince}
              onChange={val => handleStateChange(val)}
              onBlur={handleStateBlur}
              options={getStateSuggestOptions(country)}
              placeholder="Type state (e.g. TX, CA, ON)..."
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
          <button className="btn btn-primary" disabled={working || !companyName.trim()}>{working ? 'Creating…' : 'Create Prospect'}</button>
        </div>
      </form>
    </Modal>
  )
}

export const NewManualSaleDialog = ({ initialData, onClose, onSaved }: {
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
    <Modal title="Record sale manually" description="For a sale that didn't go through a Quotation." onClose={onClose}>
      <form onSubmit={submit}>
        <div className="modal-body" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <AccountChoice value={account} onChange={setAccount} />
          {firstTransaction && (<>
          <div style={{ gridColumn: '1 / -1' }}>
            <FieldLabel label="Company" required />
            <input className="inp" value={companyName} onChange={event => setCompanyName(event.target.value)} placeholder="Company Name" required />
          </div>
          <div>
            <FieldLabel label="Contact person" optional />
            <input className="inp" value={contactPerson} onChange={event => setContactPerson(event.target.value)} placeholder="Full Name" />
          </div>
          <div>
            <FieldLabel label="PIC" optional />
            <select className="inp" value={picId} onChange={event => setPicId(event.target.value)}>
              <option value="">Unassigned</option>
              {pics.map(pic => <option key={pic.id} value={pic.id}>{pic.name}</option>)}
            </select>
          </div>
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
              placeholder="Type country (e.g. US, CA)..."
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
              placeholder="Type state (e.g. TX, CA, ON)..."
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
            <FieldLabel label="Tracking Buy / unit ($)" required />
            <input className="inp" type="number" min="0" step="1" value={buyPerUnit || ''} onChange={event => setBuyPerUnit(event.target.value === '' ? 0 : Number(event.target.value))} placeholder="0" required />
          </div>
          <div>
            <FieldLabel label="Tracking Sell / unit ($)" required />
            <input className="inp" type="number" min="0" step="1" value={sellPerUnit || ''} onChange={event => setSellPerUnit(event.target.value === '' ? 0 : Number(event.target.value))} placeholder="0" required />
          </div>
          <div style={{ gridColumn: '1 / -1', padding: 12, borderRadius: 8, background: 'var(--s2)', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
            <div>
              <div style={{ fontSize: 11, color: 'var(--t3)', marginBottom: 2 }}>Total buying cost</div>
              <div style={{ fontWeight: 700, fontFamily: 'var(--mono)' }}>${buyingCost.toLocaleString()}</div>
            </div>
            <div>
              <div style={{ fontSize: 11, color: 'var(--t3)', marginBottom: 2 }}>Revenue</div>
              <div style={{ fontWeight: 700, fontFamily: 'var(--mono)', color: 'var(--brand)' }}>${revenue.toLocaleString()}</div>
            </div>
            <div>
              <div style={{ fontSize: 11, color: 'var(--t3)', marginBottom: 2 }}>Gross profit</div>
              <div style={{ fontWeight: 800, fontFamily: 'var(--mono)', color: grossProfit >= 0 ? 'var(--green)' : 'var(--red)' }}>${grossProfit.toLocaleString()}</div>
            </div>
          </div>
          <div style={{ gridColumn: '1 / -1' }}><ErrorMessage message={error} /></div>
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={working || account.firstTransaction === null || (firstTransaction && (!companyName.trim() || !phone.trim() || !email.trim()))}>{working ? 'Recording…' : 'Record Sale'}</button>
        </div>
      </form>
    </Modal>
  )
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
              <FieldLabel label="Unit price ($)" required />
              <input className="inp" type="number" min="0" step="0.01" value={unitPrice || ''} onChange={event => setUnitPrice(event.target.value === '' ? 0 : Number(event.target.value))} placeholder="0" required />
            </div>
            <div style={{ gridColumn: '1 / -1' }}>
              <FieldLabel label="Valid until" optional />
              <input className="inp" type="date" value={validUntil} onChange={event => setValidUntil(event.target.value)} />
            </div>
            <div style={{ gridColumn: '1 / -1', padding: 10, borderRadius: 8, background: 'var(--s2)', fontWeight: 700 }}>Quotation total: ${(quantity * unitPrice).toLocaleString()}</div>
          </> : <div style={{ gridColumn: '1 / -1', padding: 12, background: 'var(--brand-bg)', borderRadius: 8, fontSize: 12 }}>There are no active inquiries available for quotation.</div>}
          <div style={{ gridColumn: '1 / -1' }}><ErrorMessage message={error} /></div>
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={working || !inquiryId || !description.trim()}>{working ? 'Creating…' : 'Create Quotation'}</button>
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
  // Rates, not totals: the server derives Total Buy, Total Sell and Profit from them.
  const [buyRate, setBuyRate] = useState(0)
  const [sellRate, setSellRate] = useState(initial?.qty ? (initial.sellTotal || 0) / initial.qty : initial?.sellTotal || 0)
  // An inquiry already tied to an account answers First Transaction; otherwise it is asked.
  const accountFor = (quote?: QuotationOption): AccountChoiceValue => quote?.inquiryAccountId
    ? { firstTransaction: false, customerAccountId: quote.inquiryAccountId, accountLabel: `${quote.co} (the inquiry's client)` }
    : { firstTransaction: null }
  const [account, setAccount] = useState<AccountChoiceValue>(() => accountFor(initial))
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')

  const totalBuy = buyRate * units
  const totalSell = sellRate * units
  const profit = totalSell - totalBuy

  const selectQuote = (id: string) => {
    setQuotationId(id)
    const next = accepted.find(item => item.id === id)
    if (next) {
      setUnits(next.qty || 1)
      setSellRate(next.qty ? next.sellTotal / next.qty : next.sellTotal)
      setAccount(accountFor(next))
    }
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!quotationId) return
    const accountError = accountChoiceError(account)
    if (accountError) {
      setError(accountError)
      return
    }
    setWorking(true)
    setError('')
    try {
      await api.post(`/deals/quotations/${quotationId}/convert-to-sale`, {
        total_units: units,
        buying_rate: buyRate,
        selling_price: sellRate,
        first_transaction: account.firstTransaction ?? undefined,
        customer_account_id: account.firstTransaction === false ? account.customerAccountId : undefined,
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
              <FieldLabel label="Buying rate / unit ($)" required />
              <input className="inp" type="number" min="0" step="0.01" value={buyRate || ''} onChange={event => setBuyRate(event.target.value === '' ? 0 : Number(event.target.value))} placeholder="0" required />
            </div>
            <div>
              <FieldLabel label="Selling price / unit ($)" required />
              <input className="inp" type="number" min="0" step="0.01" value={sellRate || ''} onChange={event => setSellRate(event.target.value === '' ? 0 : Number(event.target.value))} placeholder="0" required />
            </div>
            <div style={{ gridColumn: '1 / -1', padding: 10, borderRadius: 8, background: 'var(--s2)', display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, fontSize: 12 }}>
              <div>Total buy<div style={{ fontWeight: 700, fontFamily: 'var(--mono)' }}>${totalBuy.toLocaleString()}</div></div>
              <div>Total sell<div style={{ fontWeight: 700, fontFamily: 'var(--mono)' }}>${totalSell.toLocaleString()}</div></div>
              <div>Profit<div style={{ fontWeight: 700, fontFamily: 'var(--mono)', color: profit >= 0 ? 'var(--green)' : 'var(--red)' }}>${profit.toLocaleString()}</div></div>
              <div>Margin<div style={{ fontWeight: 700, fontFamily: 'var(--mono)' }}>{(totalSell > 0 ? profit / totalSell * 100 : 0).toFixed(1)}%</div></div>
            </div>
            <AccountChoice
              value={account}
              onChange={setAccount}
              firstTransactionHint="The quotation's contact must already have a phone and email on file."
            />
          </> : <div style={{ gridColumn: '1 / -1', padding: 12, background: 'var(--brand-bg)', borderRadius: 8, fontSize: 12 }}>No accepted quotations are available. Open Quotations and accept one first.</div>}
          <div style={{ gridColumn: '1 / -1' }}><ErrorMessage message={error} /></div>
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={working || !quotationId || account.firstTransaction === null}>{working ? 'Recording…' : 'Record Sale'}</button>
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
                  {s.company || 'Unknown Company'} (Total: ${(s.totalSell || 0).toLocaleString()})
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
            {submitting ? 'Generating…' : 'Generate Contract'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
