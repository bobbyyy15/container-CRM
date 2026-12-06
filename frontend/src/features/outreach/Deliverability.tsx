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

const effectColor = (o: Outcome) => o.effect.kind === 'remove'
  ? 'var(--red)'
  : o.effect.kind === 'email' ? 'var(--amber)' : o.effect.value === 'Call/Text' ? 'var(--green)' : 'var(--brand)'

const ACTION_STYLE: Record<ResultRow['action'], string> = {
  removed: 'var(--red)',
  already_removed: 'var(--t4)',
  updated: 'var(--green)',
  unmatched: 'var(--t4)',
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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div className="tabs">
        {([['email', 'Email'], ['phone', 'Phone / SMS']] as const).map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} className={`tab${tab === key ? ' active' : ''}`} onClick={() => setTab(key)}>{label}</button>
        ))}
      </div>
      <div style={{ padding: '12px 20px', borderBottom: '1px solid var(--border-s)', display: 'flex', gap: 10, alignItems: 'center', flexShrink: 0 }}>
        <Btn variant="secondary" sm onClick={openPaste} disabled={tabOutcomes.length === 0}>
          <Ic n={I.copy} size={13} /> Paste {tab === 'phone' ? 'Numbers' : 'Emails'} With An Outcome
        </Btn>
        <div style={{ padding: '6px 12px', background: 'var(--s2)', borderRadius: 8, fontSize: 12, color: 'var(--t3)' }}>
          Paste one {tab === 'phone' ? 'number' : 'email'} per line and say what happened. Only removal outcomes add to the shared suppression list; the rest update your prospects' deliverability.
        </div>
      </div>
      <div style={{ flex: 1, overflow: 'auto', padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="card" style={{ overflow: 'hidden' }}>
          <div style={{ padding: '12px 18px', borderBottom: '1px solid var(--border-s)', fontWeight: 600, fontSize: 13, color: 'var(--t1)' }}>
            Processing Results
            {resultOutcome && (
              <span style={{ color: 'var(--t4)', fontWeight: 500 }}>
                {' '}— {resultOutcome.label}: {[
                  counts.removed && `${counts.removed} removed`,
                  counts.already_removed && `${counts.already_removed} already suppressed`,
                  counts.updated && `${counts.updated} updated`,
                  counts.unmatched && `${counts.unmatched} not matched`,
                ].filter(Boolean).join(', ')}
              </span>
            )}
          </div>
          <table className="crm">
            <thead><tr><th>Pasted Value</th><th>Matched Company</th><th>Contact</th><th>Type</th><th>Result</th></tr></thead>
            <tbody>
              {results.map((r, i) => (
                <tr key={i}>
                  <td className="mono" style={{ fontSize: 12 }}>{r.raw_value}</td>
                  <td style={{ fontWeight: 600, fontSize: 12.5 }}>{r.company_name || <span style={{ color: 'var(--t4)' }}>—</span>}</td>
                  <td style={{ fontSize: 12.5 }}>{r.contact_name || <span style={{ color: 'var(--t4)' }}>—</span>}</td>
                  <td><span className="badge b-blue">{r.identity_type}</span></td>
                  <td><span style={{ fontSize: 12.5, fontWeight: 600, color: ACTION_STYLE[r.action] }}>{r.detail}</span></td>
                </tr>
              ))}
              {results.length === 0 && (
                <tr><td colSpan={5} style={{ textAlign: 'center', padding: 30, color: 'var(--t4)', fontSize: 13 }}>Paste a list to get started.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="card" style={{ padding: 18 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--t1)', marginBottom: 12 }}>
            {tab === 'email' ? 'Email Deliverability Rules' : 'SMS & Phone Deliverability Rules'}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            {tabOutcomes.map(o => (
              <div key={o.key} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 11px', background: 'var(--s2)', borderRadius: 8 }}>
                <span style={{ fontSize: 12.5, color: 'var(--t3)', flex: 1 }}>{o.label}</span>
                <Ic n={I.arrowRight} size={12} style={{ color: 'var(--border)', flexShrink: 0 }} />
                <span style={{ fontSize: 12.5, fontWeight: 700, color: effectColor(o) }}>{effectLabel(o)}</span>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 10, fontSize: 11.5, color: 'var(--t4)' }}>
            A phone outcome never changes a contact's email, and an email outcome never changes their phone -- unless it removes them.
          </div>
        </div>
      </div>
      {showPaste && (
        <div className="overlay" onClick={() => !submitting && setShowPaste(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title">Paste {tab === 'phone' ? 'Numbers' : 'Emails'}</div>
              <Btn variant="ghost" sm onClick={() => setShowPaste(false)}><Ic n={I.x} size={16} /></Btn>
            </div>
            <div className="modal-body">
              {error && <div style={{ padding: '9px 11px', borderRadius: 8, background: 'var(--red-bg)', color: 'var(--red)', fontSize: 12, marginBottom: 10 }}>{error}</div>}
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--t2)', marginBottom: 6 }}>What happened?</label>
              <select className="inp" value={outcomeKey} onChange={e => setOutcomeKey(e.target.value)} style={{ marginBottom: 6 }}>
                {tabOutcomes.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}
              </select>
              {selected && (
                <div style={{ fontSize: 11.5, marginBottom: 12, color: effectColor(selected), fontWeight: 600 }}>
                  {selected.effect.kind === 'remove'
                    ? 'These will be added to the shared Removed list and dropped from every pipeline list.'
                    : `Matching prospects will be set to ${effectLabel(selected)}. Nothing is removed.`}
                </div>
              )}
              <textarea
                className="inp"
                rows={8}
                value={pasteText}
                onChange={e => setPasteText(e.target.value)}
                placeholder={tab === 'phone' ? '+1-206-555-0088\n(701) 555-0341' : 'bounce@example.com\nfull@example.org'}
                style={{ height: 'auto', padding: '10px 12px', fontFamily: 'var(--mono)', fontSize: 12 }}
              />
              <div style={{ marginTop: 8, fontSize: 11.5, color: 'var(--t4)' }}>Detected: {detectedCount} {detectedCount === 1 ? 'entry' : 'entries'}</div>
            </div>
            <div className="modal-footer">
              <Btn variant="ghost" onClick={() => setShowPaste(false)}>Cancel</Btn>
              <button
                className={`btn ${selected?.effect.kind === 'remove' ? 'btn-danger' : 'btn-primary'}`}
                disabled={submitting || detectedCount === 0 || !selected}
                onClick={submitPaste}
              >
                {submitting ? 'Applying…' : selected?.effect.kind === 'remove' ? 'Match & Remove' : 'Match & Update'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default Deliverability
