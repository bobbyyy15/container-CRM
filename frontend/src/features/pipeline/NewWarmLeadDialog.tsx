/**
 * New warm lead, entered manually.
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
  isKnownCountry,
} from '../../lib/places'
import { usePics, Modal, ErrorMessage, apiError, FieldLabel } from './shared'

export const NewWarmLeadDialog = ({ isAdmin = false, initialIdentity, onClose, onSaved }: {
  /** Only admins choose the PIC; everyone else owns what they add. */
  isAdmin?: boolean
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
      const decision = await confirmContactMatch({ phone, email, contactPerson, companyName })
      if (!decision) return
      await api.post('/leads/warm-leads', {
        newContact: decision.newContact || undefined,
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
    <Modal title="New warm lead" description="Add a warm lead. Look up the client first to skip retyping their details." onClose={onClose}>
      <form onSubmit={submit}>
        <div className="modal-body" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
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
          <div style={{ gridColumn: '1 / -1', fontSize: 11, color: 'var(--t4)', marginTop: -6 }}>Add at least a contact person, phone, or email so this lead can be identified without a Prospect record.</div>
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
          <button className="btn btn-primary" disabled={working || !companyName.trim() || (!contactPerson.trim() && !phone.trim() && !email.trim())}>{working ? 'Creating…' : 'Create warm lead'}</button>
        </div>
      </form>
    </Modal>
  )
}
