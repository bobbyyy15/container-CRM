/**
 * New inquiry: from a warm lead or entered manually against a company.
 */
import { useEffect, useState, type FormEvent } from 'react'
import { confirmContactMatch } from './confirmContactMatch'
import { api } from '../../lib/api'
import { TerritoryWarning } from '../../lib/territories'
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
import { useCatalog, usePics, type WarmLeadOption, Modal, ErrorMessage, apiError, FieldLabel } from './shared'
import { MoneyHint } from '../../components/ui/Money'

export const NewInquiryDialog = ({ isAdmin = false, warmLeads, initialId, initialIdentity, customerAccountId, onClose, onSaved }: {
  /** Only admins choose the PIC; everyone else owns what they add. */
  isAdmin?: boolean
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
        const decision = await confirmContactMatch({ phone, email, contactPerson, companyName })
        if (!decision) return
        await api.post('/leads/inquiries', {
          newContact: decision.newContact || undefined,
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
    <Modal title="Create inquiry" description="Start from a warm lead, or log a direct inquiry and look up the client." onClose={onClose}>
      <form onSubmit={submit}>
        <div className="modal-body" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div className="tabs" style={{ gridColumn: '1 / -1', padding: 0 }}>
            <button type="button" className={`tab${source === 'warmLead' ? ' active' : ''}`} onClick={() => setSource('warmLead')}>From a warm lead</button>
            <button type="button" className={`tab${source === 'manual' ? ' active' : ''}`} onClick={() => setSource('manual')}>Direct inquiry</button>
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
              <div className="notice" style={{ gridColumn: '1 / -1', margin: 0 }}>
                There are no active warm leads. Convert a prospect, add a warm lead, or switch to Direct inquiry.
              </div>
            )
          ) : (
            <>
              {/* Quick Client Lookup Card */}
              <div className="lookup-card" style={{ gridColumn: '1 / -1' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label className="form-label" style={{ margin: 0 }} htmlFor="client-lookup">Find an existing client</label>
                  {identity && (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={clearLookup}>Clear</button>
                  )}
                </div>
                <input
                  className="inp"
                  value={identity}
                  onChange={event => setIdentity(event.target.value)}
                  id="client-lookup"
                  placeholder="Email, phone or company name"
                  autoFocus
                />
                <div className="lookup-status" aria-live="polite">
                  {lookupState === 'searching' && (
                    <span className="muted">Searching…</span>
                  )}
                  {lookupState === 'found' && (
                    <span className="status ok">Found an existing client ({matchedStage?.replace('_', ' ')}). Their details are filled in below.</span>
                  )}
                  {lookupState === 'notfound' && (
                    <span className="muted">No match. Enter the company below to add a new client.</span>
                  )}
                  {lookupState === 'idle' && (
                    <span className="muted">Type an email or phone number to fill in the client and PIC for you.</span>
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
                    placeholder="Company name"
                    required
                  />
                  {lookupState === 'found' && companyName && (
                    <span className="autofill-tag">Filled in</span>
                  )}
                </div>
              </div>
              <div>
                <FieldLabel label="Contact person" optional />
                <input className="inp" value={contactPerson} onChange={event => setContactPerson(event.target.value)} placeholder="Full name" />
              </div>
              {isAdmin && (
                <div>
                  <FieldLabel label="PIC (account owner)" optional />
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
                  if (inferred && !country) setCountry(inferred)
                }}
                options={getStateSuggestOptions(country)}
                placeholder="e.g. TX, CA, ON"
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
              <FieldLabel label="Asking price (USD)" optional />
              <input className="inp" type="number" min="0" step="0.01" value={askingPrice} onChange={event => setAskingPrice(event.target.value)} placeholder="Target budget" />
              <MoneyHint value={askingPrice} />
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
          <button className="btn btn-primary" disabled={working || !canSubmit}>{working ? 'Creating…' : 'Create inquiry'}</button>
        </div>
      </form>
    </Modal>
  )
}
