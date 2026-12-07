import React, { useState, useEffect } from 'react'
import { api } from '../../lib/api'
import { toast, askConfirm, askReason } from '../../lib/notify'
import { Ic, I } from '../../components/ui/icons'
import Btn from '../../components/ui/Button'
import { Badge } from '../../components/ui/primitives'
import ExportMenu from '../../components/ui/ExportMenu'
import type { Screen, BadgeStatus } from '../../app/types'
import { usePics } from '../pipeline/PipelineDialogs'

const ACTIVITY_SECTIONS: {
  title: string; icon: string; color: string;
  fields: { key: string; label: string; targetKey?: string; hint?: string }[]
}[] = [
  { title: 'Email', icon: I.mail, color: '#315EF6', fields: [
    // Mail sent through Contact Outreach is counted by the CRM itself, so this
    // field is only for what it cannot see -- mail sent straight from Gmail.
    // Its value writes emails_manual; emails_completed is the generated total.
    { key: 'emails_completed', label: 'Emails sent outside the CRM', targetKey: 'daily_email_target',
      hint: 'Nothing fills this in. The CRM can send mail but cannot read your mailbox, so anything you send from Gmail, Outlook or your phone has to be counted here by hand.' },
    { key: 'email_replies',    label: 'Replies' },
    { key: 'emails_bounced',   label: 'Bounced or failed' },
  ]},
  { title: 'Calls', icon: I.phone, color: '#0D9488', fields: [
    { key: 'calls_completed',  label: 'Calls made', targetKey: 'daily_call_target_min' },
    { key: 'calls_answered',   label: 'Answered' },
    { key: 'calls_unanswered', label: 'No answer' },
  ]},
  { title: 'Texts', icon: I.inquiry, color: '#7C3AED', fields: [
    { key: 'texts_completed',  label: 'Texts sent', targetKey: 'daily_text_target' },
    { key: 'text_replies',     label: 'Replies' },
    { key: 'texts_opted_out',  label: 'Opted out' },
  ]},
]

const BLANK_ACTIVITY: Record<string, number> = Object.fromEntries(
  ACTIVITY_SECTIONS.flatMap(s => s.fields.map(f => [f.key, 0]))
)

const DailyTasks = () => {
  const pics = usePics()
  const [picId, setPicId] = useState('')
  // Only an admin may record or view another PIC's day; the API enforces this
  // too, so for everyone else the picker is fixed to their own PIC.
  const [isAdmin, setIsAdmin] = useState(false)
  const [entryDate, setEntryDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [form, setForm] = useState<Record<string, number>>(BLANK_ACTIVITY)
  const [notes, setNotes] = useState('')
  const [targets, setTargets] = useState<Record<string, number>>({})
  const [results, setResults] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [history, setHistory] = useState<any[]>([])
  // Written only by the send path (log_auto_email), never by this form.
  const [autoEmails, setAutoEmails] = useState(0)

  useEffect(() => {
    api.get('/settings/targets')
      .then(res => { if (res.data.success) setTargets(res.data.data || {}) })
      .catch(() => {})
  }, [])

  // Default to the signed-in user's own PIC identity where there is one.
  useEffect(() => {
    if (picId || !pics.length) return
    api.get('/auth/me')
      .then(res => {
        const me = res.data.data
        const admin = me?.role === 'admin'
        setIsAdmin(admin)
        const mine = me?.pic_id
        if (pics.some(p => p.id === mine)) setPicId(mine)
        else if (admin) setPicId(pics[0].id)
      })
      .catch(() => {})
  }, [pics, picId])

  // Load whatever is already recorded for this PIC/date so the form edits rather
  // than silently overwrites -- the upsert is keyed on (pic_id, entry_date).
  useEffect(() => {
    if (!picId || !entryDate) return
    setLoading(true)
    api.get('/settings/daily-activity', { params: { pic_id: picId, entry_date: entryDate } })
      .then(res => {
        const { activity, results: derived } = res.data.data || {}
        setResults(derived || {})
        if (activity) {
          // emails_completed is now generated (manual + auto), so the form has to
          // load the manual half -- loading the total would re-save the
          // auto-counted sends as manual ones and double them.
          setForm(Object.fromEntries(Object.keys(BLANK_ACTIVITY).map(k => [
            k, (k === 'emails_completed' ? activity.emails_manual : activity[k]) ?? 0,
          ])))
          setAutoEmails(activity.emails_auto ?? 0)
          setNotes(activity.notes || '')
        } else {
          setForm(BLANK_ACTIVITY)
          setAutoEmails(0)
          setNotes('')
        }
      })
      .catch(() => toast('Could not load that day’s activity.', 'error'))
      .finally(() => setLoading(false))
  }, [picId, entryDate])

  const save = async () => {
    if (!picId) return toast('Select a PIC first.', 'error')
    setSaving(true)
    try {
      await api.post('/settings/daily-activity', { pic_id: picId, entry_date: entryDate, ...form, notes })
      toast('Daily activity saved.', 'success')
    } catch (e: any) {
      toast(e.response?.data?.error?.message ?? 'Could not save the entry.', 'error')
    } finally {
      setSaving(false)
    }
  }

  const openHistory = async () => {
    setShowHistory(true)
    try {
      const res = await api.get('/settings/daily-activity/recent', { params: { limit: 30 } })
      setHistory(res.data.data || [])
    } catch {
      toast('Could not load previous entries.', 'error')
    }
  }

  const friendlyDate = new Date(`${entryDate}T00:00:00`).toLocaleDateString(undefined, {
    weekday: 'long', month: 'short', day: 'numeric', year: 'numeric',
  })

  return (
    <div className="page-scroll">
      <div className="page-header">
        <div>
          <h1 className="page-title">Daily log</h1>
          <div className="page-desc">Log the outreach a PIC finished on {friendlyDate}. It feeds Outreach progress and PIC performance. Emails sent from Outreach are counted for you; calls and texts aren't tracked automatically yet.</div>
        </div>
        <div className="page-actions">
          <Btn variant="secondary" sm onClick={openHistory}><Ic n={I.calendar} size={13} /> Previous entries</Btn>
          <Btn variant="primary" sm onClick={save} disabled={saving || loading}>{saving ? 'Saving…' : 'Save entry'}</Btn>
        </div>
      </div>
      <div className="page-content log-grid" style={{ paddingTop: 0 }}>
        <section className="chart-card log-context">
          <div className="log-context-fields">
            <div>
              <label className="form-label" htmlFor="log-date">Date</label>
              <input id="log-date" className="inp" type="date" value={entryDate} onChange={e => setEntryDate(e.target.value)} />
            </div>
            <div>
              <label className="form-label" htmlFor="log-pic">PIC</label>
              <select id="log-pic" className="sel" style={{ width: '100%', maxWidth: 'none', height: 36 }} value={picId} onChange={e => setPicId(e.target.value)}
                disabled={!isAdmin} title={isAdmin ? undefined : 'You record activity for your own PIC only.'}>
                {!picId && <option value="">No PIC identity linked to your account</option>}
                {pics.filter(p => isAdmin || p.id === picId).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
          </div>
        </section>

        {ACTIVITY_SECTIONS.map(section => (
          <section key={section.title} className="chart-card">
            <h2 className="chart-title" style={{ marginBottom: 12 }}>{section.title}</h2>
            {section.fields.map(f => {
              const target = f.targetKey ? Number(targets[f.targetKey]) || 0 : 0
              const done = (Number(form[f.key]) || 0) + (f.key === 'emails_completed' ? autoEmails : 0)
              return (
                <div key={f.key} style={{ marginBottom: 12 }}>
                  <label className="form-label" htmlFor={`log-${f.key}`} style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>{f.label}</span>
                    {target > 0 && (
                      <span className={done >= target ? 'status ok' : 'muted'} style={{ fontWeight: 400 }}>
                        {done} of {target}
                      </span>
                    )}
                  </label>
                  <input
                    id={`log-${f.key}`}
                    className="inp" type="number" min="0" inputMode="numeric"
                    value={form[f.key] || ''}
                    placeholder="0"
                    onChange={e => setForm({ ...form, [f.key]: e.target.value === '' ? 0 : Number(e.target.value) })}
                    style={{ fontVariantNumeric: 'tabular-nums' }}
                  />
                  {f.hint && <div style={{ fontSize: 12.5, color: 'var(--t4)', marginTop: 4, lineHeight: 1.4 }}>{f.hint}</div>}
                  {f.key === 'emails_completed' && (
                    <div className="log-auto">
                      <span>Counted automatically from Outreach</span>
                      <b>{autoEmails}</b>
                    </div>
                  )}
                </div>
              )
            })}
          </section>
        ))}

        {/* Results are counted from the pipeline itself rather than typed in, so they
            can't drift away from what actually happened in the CRM. */}
        <section className="chart-card flush">
          <div className="card-head">
            <div>
              <h2 className="chart-title">Leads and conversions</h2>
              <div className="chart-sub" style={{ margin: 0 }}>Counted from this PIC's pipeline on this date.</div>
            </div>
          </div>
          {[
            { label: 'Warm leads', key: 'warm_leads' },
            { label: 'Inquiries', key: 'inquiries' },
            { label: 'Quotations', key: 'quotations' },
            { label: 'Sales', key: 'sales' },
          ].map(f => (
            <div key={f.key} className="list-row">
              <span className="list-title" style={{ fontWeight: 400 }}>{f.label}</span>
              <span className="bar-num">{results[f.key] ?? 0}</span>
            </div>
          ))}
        </section>

        <section className="chart-card log-notes">
          <label className="form-label" htmlFor="log-notes">Notes</label>
          <textarea id="log-notes" className="inp" rows={3} value={notes} onChange={e => setNotes(e.target.value)} placeholder="Challenges, follow-ups, anything worth remembering…" style={{ height: 'auto', padding: '10px 12px' }} />
        </section>
      </div>

      {showHistory && (
        <div className="overlay" onClick={() => setShowHistory(false)}>
          <div className="modal" style={{ width: 720 }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title">Previous entries</div>
              <Btn variant="ghost" sm className="btn-icon" ariaLabel="Close" onClick={() => setShowHistory(false)}><Ic n={I.x} size={14} /></Btn>
            </div>
            <div className="modal-body" style={{ padding: 0, maxHeight: 420, overflow: 'auto' }}>
              {history.length === 0 ? (
                <div className="empty"><div className="empty-title">No entries recorded yet</div><div className="empty-desc">Saved daily activity will appear here.</div></div>
              ) : (
                <table className="crm">
                  <thead><tr>
                    <th>Date</th><th>PIC</th><th className="r">Emails</th><th className="r">Calls</th><th className="r">Texts</th><th>Notes</th>
                  </tr></thead>
                  <tbody>
                    {history.map((h: any) => (
                      <tr key={h.id} onClick={() => { setPicId(h.pic_id); setEntryDate(h.entry_date); setShowHistory(false) }}>
                        <td>{h.entry_date}</td>
                        <td style={{ fontWeight: 500 }}>{h.pics?.name || '—'}</td>
                        <td className="r">{h.emails_completed}</td>
                        <td className="r">{h.calls_completed}</td>
                        <td className="r">{h.texts_completed}</td>
                        <td className="muted truncate">{h.notes || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}


export default DailyTasks
