import React, { useState, useEffect } from 'react'
import { api } from '../../lib/api'
import { Ic, I } from '../../components/ui/icons'
import Btn from '../../components/ui/Button'

type Channel = 'phone' | 'email'

type Outcome = {
  key: string
  label: string
  channel: Channel
  effect: { kind: 'remove' } | { kind: 'sms' | 'email'; value: string }
}

type ResultRow = {
  raw_value: string
  identity_type: Channel
  company_name: string | null
  contact_name: string | null
  action: 'removed' | 'already_removed' | 'updated' | 'unmatched'
  detail: string
}

const effectLabel = (o: Outcome) => o.effect.kind === 'remove'
  ? 'Removed'
  : o.effect.kind === 'sms' ? `SMS: ${o.effect.value}` : `Email: ${o.effect.value}`

/** Status-dot tone for an outcome's effect, in the design system's status colours. */
const effectTone = (o: Outcome) => o.effect.kind === 'remove'
  ? 'bad'
  : o.effect.kind === 'email' ? 'warn' : o.effect.value === 'Call/Text' ? 'ok' : 'info'

const ACTION_TONE: Record<ResultRow['action'], string> = {
  removed: 'bad',
  already_removed: 'off',
  updated: 'ok',
  unmatched: 'off',
}

/**
 * Processes the results of an outreach run. Each pasted batch is tagged with what happened
 * -- a landline, a hard bounce, an opt-out -- and the server applies that outcome's rule:
 * remove the identity, narrow a prospect's SMS deliverability, or flag its email with a
 * warning. Nothing is removed unless the outcome calls for it.
 */
const Deliverability = () => {
  const [tab, setTab] = useState<Channel>('email')
  const [outcomes, setOutcomes] = useState<Outcome[]>([])
  const [outcomeKey, setOutcomeKey] = useState('')
  const [pasteText, setPasteText] = useState('')
  const [showPaste, setShowPaste] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [results, setResults] = useState<ResultRow[]>([])
  const [resultOutcome, setResultOutcome] = useState<Outcome | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api.get('/data/deliverability/outcomes')
      .then(res => setOutcomes(res.data.data || []))
      .catch(() => setError('Could not load the deliverability rules.'))
  }, [])

  const tabOutcomes = outcomes.filter(o => o.channel === tab)
  const selected = outcomes.find(o => o.key === outcomeKey) ?? null
  const detectedCount = new Set(pasteText.split('\n').map(l => l.trim()).filter(Boolean)).size

  const openPaste = () => {
    setOutcomeKey(tabOutcomes[0]?.key ?? '')
    setError('')
    setShowPaste(true)
  }

  const submitPaste = async () => {
    if (!selected) return
    setSubmitting(true)
    setError('')
    try {
      const res = await api.post('/data/deliverability', { outcome: selected.key, text: pasteText })
      setResults(res.data.data || [])
      setResultOutcome(selected)
      setPasteText('')
      setShowPaste(false)
    } catch (err: any) {
      setError(err.response?.data?.error?.message ?? err.message ?? 'Could not process the pasted list.')
    } finally {
      setSubmitting(false)
    }
  }

  const counts = results.reduce<Record<string, number>>((acc, r) => ({ ...acc, [r.action]: (acc[r.action] ?? 0) + 1 }), {})
  const noun = tab === 'phone' ? 'numbers' : 'emails'

  return (
    <div className="page-scroll">
      <div className="page-header">
        <div>
          <h1 className="page-title">Deliverability</h1>
          <div className="page-desc">Paste the results of an outreach run and say what happened. Only removal outcomes add to the shared opt-out list; the rest update your prospects' SMS or email deliverability.</div>
        </div>
        <div className="page-actions">
          <Btn variant="primary" sm onClick={openPaste} disabled={tabOutcomes.length === 0}><Ic n={I.copy} size={13} /> Paste {noun} with an outcome</Btn>
        </div>
      </div>
      <div className="tabs">
        {([['email', 'Email'], ['phone', 'Phone / SMS']] as const).map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} className={`tab${tab === key ? ' active' : ''}`} onClick={() => setTab(key)}>{label}</button>
        ))}
      </div>
      <div className="page-content dash" style={{ paddingTop: 16 }}>
        <section className="chart-card flush">
          <div className="card-head">
            <div>
              <h2 className="chart-title">Results</h2>
              <div className="chart-sub" style={{ margin: 0 }}>
                {resultOutcome
                  ? `${resultOutcome.label}: ${[
                      counts.removed && `${counts.removed} removed`,
                      counts.already_removed && `${counts.already_removed} already opted out`,
                      counts.updated && `${counts.updated} updated`,
                      counts.unmatched && `${counts.unmatched} not matched`,
                    ].filter(Boolean).join(', ')}`
                  : 'From your last paste'}
              </div>
            </div>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="crm list">
              <thead><tr><th>Pasted value</th><th>Matched company</th><th>Contact</th><th>Type</th><th>Result</th></tr></thead>
              <tbody>
                {results.map((r, i) => (
                  <tr key={i}>
                    <td className="mono">{r.raw_value}</td>
                    <td style={{ fontWeight: 500 }}>{r.company_name || <span className="nil">—</span>}</td>
                    <td>{r.contact_name || <span className="nil">—</span>}</td>
                    <td className="muted">{r.identity_type}</td>
                    <td><span className={`status ${ACTION_TONE[r.action]}`}>{r.detail}</span></td>
                  </tr>
                ))}
                {results.length === 0 && (
                  <tr><td colSpan={5} className="empty-line" style={{ textAlign: 'center', padding: 28, color: 'var(--t4)' }}>Paste a list to see what it matched.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="chart-card flush">
          <div className="card-head">
            <div>
              <h2 className="chart-title">{tab === 'email' ? 'What happens to each email result' : 'What happens to each phone result'}</h2>
              <div className="chart-sub" style={{ margin: 0 }}>A phone outcome never changes a contact's email, and an email outcome never changes their phone, unless it removes them.</div>
            </div>
          </div>
          {tabOutcomes.map(o => (
            <div key={o.key} className="list-row">
              <span className="list-title" style={{ fontWeight: 400 }}>{o.label}</span>
              <span className={`status ${effectTone(o)}`}>{effectLabel(o)}</span>
            </div>
          ))}
        </section>
      </div>
      {showPaste && (
        <div className="overlay" onClick={() => !submitting && setShowPaste(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title">Paste {noun}</div>
              <Btn variant="ghost" sm className="btn-icon" ariaLabel="Close" onClick={() => setShowPaste(false)}><Ic n={I.x} size={14} /></Btn>
            </div>
            <div className="modal-body">
              {error && <div role="alert" className="inline-error" style={{ margin: '0 0 10px' }}>{error}</div>}
              <label style={{ display: 'block', fontSize: 13, fontWeight: 500, color: 'var(--t2)', marginBottom: 6 }}>What happened?</label>
              <select className="inp" value={outcomeKey} onChange={e => setOutcomeKey(e.target.value)} style={{ marginBottom: 6 }}>
                {tabOutcomes.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}
              </select>
              {selected && (
                <p style={{ fontSize: 13, color: 'var(--t3)', margin: '0 0 12px' }}>
                  {selected.effect.kind === 'remove'
                    ? 'Matching contacts are added to the shared opt-out list and dropped from every pipeline list.'
                    : `Matching prospects are set to ${effectLabel(selected)}. Nothing is removed.`}
                </p>
              )}
              <textarea
                className="inp"
                rows={8}
                value={pasteText}
                onChange={e => setPasteText(e.target.value)}
                placeholder={tab === 'phone' ? '+1-206-555-0088\n(701) 555-0341' : 'bounce@example.com\nfull@example.org'}
                style={{ height: 'auto', padding: '10px 12px', fontFamily: 'var(--mono)', fontSize: 12 }}
              />
              <div style={{ marginTop: 8, fontSize: 12.5, color: 'var(--t4)' }}>Detected: {detectedCount} {detectedCount === 1 ? 'entry' : 'entries'}</div>
            </div>
            <div className="modal-footer">
              <Btn variant="secondary" onClick={() => setShowPaste(false)}>Cancel</Btn>
              <button
                type="button"
                className={`btn ${selected?.effect.kind === 'remove' ? 'btn-danger' : 'btn-primary'}`}
                disabled={submitting || detectedCount === 0 || !selected}
                onClick={submitPaste}
              >
                {submitting ? 'Applying…' : selected?.effect.kind === 'remove' ? 'Match and remove' : 'Match and update'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default Deliverability
