import React, { useState, useEffect } from 'react'
import { api } from '../../lib/api'
import { toast, askConfirm, askReason } from '../../lib/notify'
import { Ic, I } from '../../components/ui/icons'
import Btn from '../../components/ui/Button'
import { Badge } from '../../components/ui/primitives'
import ExportMenu from '../../components/ui/ExportMenu'
import type { Screen, BadgeStatus } from '../../app/types'
import type { RemovedMatchRow } from '../../app/types'

const Deliverability = () => {
  const [tab, setTab] = useState('Email')
  const [pasteText, setPasteText] = useState('')
  const [showPaste, setShowPaste] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [results, setResults] = useState<RemovedMatchRow[]>([])
  const [error, setError] = useState('')

  const detectedCount = pasteText.split('\n').map(l => l.trim()).filter(Boolean).length

  const submitPaste = async () => {
    setSubmitting(true)
    setError('')
    try {
      const res = await api.post('/leads/removed/bulk', { text: pasteText, reason: `Bulk paste from Deliverability (${tab})` })
      setResults(res.data.data || [])
      setPasteText('')
      setShowPaste(false)
    } catch (err: any) {
      setError(err.response?.data?.error?.message ?? err.message ?? 'Could not process the pasted list.')
    } finally {
      setSubmitting(false)
    }
  }

  const visibleResults = tab === 'Unmatched'
    ? results.filter(r => !r.company_name && !r.contact_name)
    : tab === 'Phone / SMS'
      ? results.filter(r => r.identity_type === 'phone')
      : tab === 'Email'
        ? results.filter(r => r.identity_type === 'email')
        : results

  return (
    <div className="page-scroll">
      <div className="page-header">
        <div>
          <h1 className="page-title">Deliverability</h1>
          <div className="page-desc">Paste bounced emails or failed numbers. Each is matched to a contact and added to the opt-out list, so it drops out of every outreach list.</div>
        </div>
        <div className="page-actions">
          <Btn variant="primary" sm onClick={() => setShowPaste(true)}><Ic n={I.copy} size={13} /> Paste {tab === 'Phone / SMS' ? 'failed numbers' : 'bounced emails'}</Btn>
        </div>
      </div>
      <div className="tabs">
        {['Email', 'Phone / SMS', 'Unmatched'].map(t => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={`tab${tab === t ? ' active' : ''}`} onClick={() => setTab(t)}>{t}</button>
        ))}
      </div>
      <div className="page-content dash" style={{ paddingTop: 16 }}>
        <section className="chart-card flush">
          <div className="card-head">
            <div>
              <h2 className="chart-title">Results</h2>
              <div className="chart-sub" style={{ margin: 0 }}>{results.length > 0 ? `${visibleResults.length} of ${results.length} pasted values` : 'From your last paste'}</div>
            </div>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="crm list">
              <thead><tr><th>Pasted value</th><th>Matched company</th><th>Contact</th><th>Type</th><th>Result</th></tr></thead>
              <tbody>
                {visibleResults.map((r, i) => (
                  <tr key={i}>
                    <td className="mono">{r.raw_value}</td>
                    <td style={{ fontWeight: 500 }}>{r.company_name || <span className="nil">—</span>}</td>
                    <td>{r.contact_name || <span className="nil">—</span>}</td>
                    <td className="muted">{r.identity_type}</td>
                    <td>
                      {r.was_new
                        ? <span className="status bad">Added to opt-outs</span>
                        : <span className="status off">Already opted out</span>}
                    </td>
                  </tr>
                ))}
                {visibleResults.length === 0 && (
                  <tr><td colSpan={5} className="empty-line" style={{ textAlign: 'center', padding: 28, color: 'var(--t4)' }}>
                    {results.length === 0 ? 'Paste a list to see what it matched.' : 'Nothing in this tab yet.'}
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="chart-card flush">
          <div className="card-head">
            <h2 className="chart-title">{tab === 'Email' ? 'What happens to each email result' : 'What happens to each phone result'}</h2>
          </div>
          {(tab === 'Email' ? [
            { from: 'Hard bounce', to: 'Opted out', tone: 'bad' },
            { from: 'Recipient not found', to: 'Opted out', tone: 'bad' },
            { from: 'Unsubscribed', to: 'Opted out', tone: 'bad' },
            { from: 'Spam complaint', to: 'Opted out', tone: 'bad' },
            { from: 'Soft bounce', to: 'Delivery report and warning', tone: 'warn' },
            { from: 'Mailbox full', to: 'Delivery report and warning', tone: 'warn' },
          ] : [
            { from: 'Opted out', to: 'Opted out', tone: 'bad' },
            { from: 'Invalid number', to: 'Opted out', tone: 'bad' },
            { from: 'Landline', to: 'Calls only', tone: 'info' },
            { from: 'SMS undeliverable, calls work', to: 'Calls only', tone: 'info' },
            { from: 'Calls and SMS work', to: 'Call and text', tone: 'ok' },
          ]).map((rule, i) => (
            <div key={i} className="list-row">
              <span className="list-title" style={{ fontWeight: 400 }}>{rule.from}</span>
              <span className={`status ${rule.tone}`}>{rule.to}</span>
            </div>
          ))}
        </section>
      </div>
      {showPaste && (
        <div className="overlay" onClick={() => !submitting && setShowPaste(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title">Paste {tab === 'Phone / SMS' ? 'failed numbers' : 'bounced emails'}</div>
              <Btn variant="ghost" sm className="btn-icon" ariaLabel="Close" onClick={() => setShowPaste(false)}><Ic n={I.x} size={14} /></Btn>
            </div>
            <div className="modal-body">
              <p style={{ fontSize: 13, color: 'var(--t3)', margin: '0 0 12px' }}>One phone number or email address per line. Matching contacts are added to the opt-out list.</p>
              {error && <div role="alert" className="inline-error" style={{ margin: '0 0 10px' }}>{error}</div>}
              <textarea
                className="inp"
                rows={8}
                value={pasteText}
                onChange={e => setPasteText(e.target.value)}
                placeholder={'+1-206-555-0088\nbounce@example.com\n+1-701-555-0341'}
                style={{ height: 'auto', padding: '10px 12px', fontFamily: 'var(--mono)', fontSize: 12 }}
              />
              <div style={{ marginTop: 8, fontSize: 12.5, color: 'var(--t4)' }}>Detected: {detectedCount} {detectedCount === 1 ? 'entry' : 'entries'}</div>
            </div>
            <div className="modal-footer">
              <Btn variant="secondary" onClick={() => setShowPaste(false)}>Cancel</Btn>
              <button type="button" className="btn btn-danger" disabled={submitting || detectedCount === 0} onClick={submitPaste}>
                {submitting ? 'Matching…' : 'Match and remove'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}


export default Deliverability
