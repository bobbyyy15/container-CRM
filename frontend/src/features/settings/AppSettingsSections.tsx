import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type TextareaHTMLAttributes } from 'react'
import { api } from '../../lib/api'
import { toast } from '../../lib/notify'
import { refreshAppSettings, useAppSettings, type AppSettings, type OutreachTemplate } from '../../hooks/useAppSettings'
import { BUILTIN_TEMPLATES, PLACEHOLDERS } from '../outreach/emailTemplates'
import { Ic, I } from '../../components/ui/icons'

/**
 * The configurable sections of System settings (migration 084). Each section edits
 * a draft and saves it with PUT /settings/app/:key; the server validates it.
 */

type Section = keyof AppSettings

const ROLE_OPTIONS = [
  { value: 'sales_manager', label: 'Sales manager' },
  { value: 'procurement', label: 'Procurement' },
  { value: 'operations', label: 'Operations' },
] as const

const lines = (text: string) => text.split('\n').map(l => l.trim()).filter(Boolean)

/** Draft state for one section, reset whenever the saved value changes. */
const useDraft = <K extends Section>(key: K, saved: AppSettings[K] | undefined) => {
  const [draft, setDraft] = useState<AppSettings[K] | undefined>(saved)
  const [saving, setSaving] = useState(false)
  useEffect(() => { setDraft(saved) }, [saved])
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved)

  const save = async (value: AppSettings[K] | undefined = draft, done = 'Saved.') => {
    if (!value) return false
    setSaving(true)
    try {
      await api.put(`/settings/app/${key}`, value)
      await refreshAppSettings()
      toast(done, 'success')
      return true
    } catch (err: any) {
      toast(err.response?.data?.error?.message ?? err.message, 'error')
      return false
    } finally {
      setSaving(false)
    }
  }
  return { draft, setDraft, dirty, saving, save, reset: () => setDraft(saved) }
}

/** One settings section: title and description on the left, fields on the right. */
export const SectionShell = ({ id, title, sub, children, footer, action }: {
  id: string; title: string; sub: ReactNode; children: ReactNode; footer?: ReactNode; action?: ReactNode
}) => (
  <section className="sys-section" id={`${id}-sec`} aria-labelledby={id}>
    <header className="sys-section-head">
      <h2 id={id} className="sys-section-title">{title}</h2>
      <p className="sys-section-sub">{sub}</p>
      {action && <div className="sys-section-action">{action}</div>}
    </header>
    <div className="sys-section-body">
      {children}
      {footer}
    </div>
  </section>
)

/** Appears only while the section has unsaved edits, and stays in view while scrolling it. */
const SaveBar = ({ dirty, saving, onSave, onReset }: { dirty: boolean; saving: boolean; onSave: () => void; onReset: () => void }) => {
  if (!dirty && !saving) return null
  return (
    <div className="sys-savebar" role="region" aria-label="Unsaved changes">
      <span className="sys-savebar-text">Unsaved changes</span>
      <button type="button" className="btn btn-ghost btn-sm" onClick={onReset} disabled={saving}>Discard</button>
      <button type="button" className="btn btn-primary btn-sm" onClick={onSave} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
    </div>
  )
}

const Field = ({ label, hint, htmlFor, children }: { label: string; hint?: ReactNode; htmlFor?: string; children: ReactNode }) => (
  <div className="sys-field">
    <label className="form-label" htmlFor={htmlFor}>{label}</label>
    {children}
    {hint && <div className="sys-hint">{hint}</div>}
  </div>
)

/**
 * A text box that grows with its text. `rows` is the smallest it gets; past about
 * 60% of the window it stops growing and scrolls instead.
 */
const GrowTextarea = ({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) => {
  const ref = useRef<HTMLTextAreaElement>(null)
  const fit = useCallback(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    const border = el.offsetHeight - el.clientHeight
    const max = Math.round(window.innerHeight * 0.6)
    const wanted = el.scrollHeight + border
    el.style.height = `${Math.min(wanted, max)}px`
    el.style.overflowY = wanted > max ? 'auto' : 'hidden'
  }, [])
  useLayoutEffect(fit, [fit, props.value])
  useEffect(() => {
    // The text wraps differently when the box changes width.
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    let width = el.clientWidth
    const observer = new ResizeObserver(() => {
      if (el.clientWidth !== width) { width = el.clientWidth; fit() }
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [fit])
  return <textarea ref={ref} className={`inp sys-textarea${className ? ` ${className}` : ''}`} {...props} />
}

/** An on/off setting: label and explanation on the left, a switch on the right. */
const Toggle = ({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) => (
  <label className="sys-row sys-switch-row">
    <span className="sys-row-text">
      <span className="list-title">{label}</span>
      {hint && <span className="list-sub">{hint}</span>}
    </span>
    <input type="checkbox" role="switch" className="sys-switch" checked={checked} onChange={e => onChange(e.target.checked)} />
  </label>
)

// ---- Sign-up and approval -------------------------------------------------------

const MAX_DOMAINS = 20
const DOMAIN_RE = /^[a-z0-9.-]+\.[a-z]{2,}$/

/** Accepts "yourcompany.com", "@yourcompany.com", "sam@yourcompany.com" or a website address. */
const normaliseDomain = (raw: string) => {
  let value = raw.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, '')
  if (value.includes('@')) value = value.slice(value.lastIndexOf('@') + 1)
  return value
}

const DomainList = ({ domains, onChange, pending, onPending }: {
  domains: string[]; onChange: (next: string[]) => void; pending: string; onPending: (v: string) => void
}) => {
  const [error, setError] = useState('')
  const add = () => {
    const domain = normaliseDomain(pending)
    if (!domain) return
    if (!DOMAIN_RE.test(domain)) { setError('Enter a domain like yourcompany.com.'); return }
    if (domains.includes(domain)) { setError(`${domain} is already on the list.`); return }
    if (domains.length >= MAX_DOMAINS) { setError(`You can add up to ${MAX_DOMAINS} domains.`); return }
    onChange([...domains, domain])
    onPending('')
    setError('')
  }
  return (
    <div className="sys-field">
      <label className="form-label" htmlFor="signup-domain-new">Allowed email domains</label>
      <div className="sys-add">
        <input
          id="signup-domain-new" className="inp" value={pending} placeholder="yourcompany.com"
          aria-invalid={error ? true : undefined} aria-describedby="signup-domain-hint"
          onChange={e => { onPending(e.target.value); if (error) setError('') }}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add() } }}
        />
        <button type="button" className="btn btn-secondary" onClick={add} disabled={!pending.trim()}>Add</button>
      </div>
      {error && <div className="sys-error" role="alert">{error}</div>}
      {domains.length > 0 && (
        <ul className="sys-chips" aria-label="Allowed domains">
          {domains.map(d => (
            <li key={d} className="sys-chip">
              <span>{d}</span>
              <button type="button" aria-label={`Remove ${d}`} onClick={() => onChange(domains.filter(x => x !== d))}>
                <Ic n={I.x} size={12} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="sys-hint" id="signup-domain-hint">
        {domains.length === 0
          ? 'Anyone can sign up with any email. Add a domain to let only that company’s emails in as normal; everyone else starts inactive.'
          : 'Only emails at these domains sign up as normal. Anyone else starts inactive until an admin activates them.'}
      </div>
    </div>
  )
}

export const SignupSection = () => {
  const settings = useAppSettings()
  const { draft, setDraft, dirty, saving, save, reset } = useDraft('signup', settings?.signup)
  const [pending, setPending] = useState('')
  if (!draft) return null
  // A domain typed but not yet added is saved too, if it is valid.
  const typed = normaliseDomain(pending)
  const withPending = typed && DOMAIN_RE.test(typed) && !draft.allowed_domains.includes(typed)
    ? { ...draft, allowed_domains: [...draft.allowed_domains, typed] }
    : draft

  return (
    <SectionShell
      id="set-signup" title="Sign-up and approval"
      sub="Who can create an account from the login page, and what they get."
      footer={<SaveBar dirty={dirty || !!pending.trim()} saving={saving} onSave={async () => { if (await save(withPending, 'Sign-up settings saved.')) setPending('') }} onReset={() => { reset(); setPending('') }} />}
    >
      <div className="sys-list">
        <Toggle
          checked={draft.require_approval}
          onChange={v => setDraft({ ...draft, require_approval: v })}
          label="New accounts need an admin's approval"
          hint="They can sign in but only see a waiting screen until an admin sets them to Active on Users."
        />
      </div>
      <Field label="Role for new accounts" htmlFor="signup-role" hint="Admins are only ever made by another admin.">
        <select id="signup-role" className="sel sys-narrow" value={draft.default_role} onChange={e => setDraft({ ...draft, default_role: e.target.value as typeof draft.default_role })}>
          {ROLE_OPTIONS.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
        </select>
      </Field>
      <DomainList
        domains={draft.allowed_domains}
        onChange={next => setDraft({ ...draft, allowed_domains: next })}
        pending={pending}
        onPending={setPending}
      />
    </SectionShell>
  )
}

// ---- Quotes and documents ---------------------------------------------------------

export const DocumentsSection = () => {
  const settings = useAppSettings()
  const { draft, setDraft, dirty, saving, save, reset } = useDraft('documents', settings?.documents)
  if (!draft) return null
  const company = draft.company
  const setCompany = (patch: Partial<typeof company>) => setDraft({ ...draft, company: { ...company, ...patch } })

  return (
    <SectionShell
      id="set-docs" title="Quotes and documents"
      sub="Defaults for new quotations and contracts, and the company details printed on PDF exports."
      footer={<SaveBar dirty={dirty} saving={saving} onSave={() => save(draft, 'Document settings saved.')} onReset={reset} />}
    >
      <div className="sys-grid">
        <Field label="Quotes valid for" htmlFor="doc-validity" hint="Fills in “Valid until” on new quotations. Leave empty to type it each time.">
          <div className="sys-unit">
            <input
              id="doc-validity" className="inp sys-num" type="number" min={1} max={365}
              value={draft.quote_validity_days ?? ''}
              onChange={e => setDraft({ ...draft, quote_validity_days: e.target.value ? Math.round(Number(e.target.value)) : null })}
            />
            <span>days</span>
          </div>
        </Field>
        <Field label="Contract number prefix" htmlFor="doc-prefix" hint={<>New contracts are numbered <span className="sys-sample">{(draft.contract_prefix || 'CT').toUpperCase()}-{new Date().getFullYear()}-0001</span>. A new prefix starts again at 0001.</>}>
          <input id="doc-prefix" className="inp sys-num" style={{ textTransform: 'uppercase' }} maxLength={6} value={draft.contract_prefix} onChange={e => setDraft({ ...draft, contract_prefix: e.target.value.toUpperCase() })} />
        </Field>
      </div>
      <h3 className="sys-subhead">Company details on PDF exports</h3>
      <div className="sys-grid">
        <Field label="Company name" htmlFor="co-name">
          <input id="co-name" className="inp" value={company.name} onChange={e => setCompany({ name: e.target.value })} placeholder="WaveContainers" />
        </Field>
        <Field label="Phone" htmlFor="co-phone">
          <input id="co-phone" className="inp" value={company.phone} onChange={e => setCompany({ phone: e.target.value })} />
        </Field>
        <Field label="Email" htmlFor="co-email">
          <input id="co-email" className="inp" type="email" value={company.email} onChange={e => setCompany({ email: e.target.value })} />
        </Field>
        <Field label="Website" htmlFor="co-web">
          <input id="co-web" className="inp" value={company.website} onChange={e => setCompany({ website: e.target.value })} />
        </Field>
      </div>
      <Field label="Address" htmlFor="co-address" hint="The name heads every PDF; the contact details and address go in its footer.">
        <input id="co-address" className="inp" value={company.address} onChange={e => setCompany({ address: e.target.value })} />
      </Field>
    </SectionShell>
  )
}

// ---- Reason lists -----------------------------------------------------------------

export const ReasonsSection = () => {
  const settings = useAppSettings()
  const saved = settings?.reasons
  const [removal, setRemoval] = useState('')
  const [loss, setLoss] = useState('')
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    setRemoval((saved?.removal ?? []).join('\n'))
    setLoss((saved?.loss ?? []).join('\n'))
  }, [saved])
  if (!saved) return null
  const dirty = lines(removal).join('\n') !== saved.removal.join('\n') || lines(loss).join('\n') !== saved.loss.join('\n')

  const save = async () => {
    setSaving(true)
    try {
      await api.put('/settings/app/reasons', { removal: lines(removal), loss: lines(loss) })
      await refreshAppSettings()
      toast('Reason lists saved.', 'success')
    } catch (err: any) {
      toast(err.response?.data?.error?.message ?? err.message, 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <SectionShell
      id="set-reasons" title="Reason lists"
      sub="Common reasons people pick from, so reports group them instead of counting every spelling separately. One reason per line."
      footer={<SaveBar dirty={dirty} saving={saving} onSave={save} onReset={() => { setRemoval(saved.removal.join('\n')); setLoss(saved.loss.join('\n')) }} />}
    >
      <div className="sys-grid">
        <Field label="Removal reasons" htmlFor="reasons-removal" hint="Offered when removing a prospect, warm lead or quotation. People can still type their own.">
          <GrowTextarea id="reasons-removal" rows={4} value={removal} onChange={e => setRemoval(e.target.value)} placeholder={'Asked not to be contacted\nWrong number\nNo longer in business'} />
        </Field>
        <Field label="Loss reasons" htmlFor="reasons-loss" hint="Offered when procurement rejects an inquiry ticket, and grouped on the Loss reasons chart. “Other” stays available.">
          <GrowTextarea id="reasons-loss" rows={4} value={loss} onChange={e => setLoss(e.target.value)} placeholder={'No stock in that size\nPrice too low\nLocation not serviced'} />
        </Field>
      </div>
    </SectionShell>
  )
}

// ---- Outreach email ---------------------------------------------------------------

const newTemplateId = () => `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

export const OutreachSection = () => {
  const settings = useAppSettings()
  const { draft, setDraft, dirty, saving, save, reset } = useDraft('outreach', settings?.outreach)
  const [openId, setOpenId] = useState<string | null>(null)
  if (!draft) return null
  const usingBuiltIn = draft.templates.length === 0
  const setTemplate = (id: string, patch: Partial<OutreachTemplate>) =>
    setDraft({ ...draft, templates: draft.templates.map(t => (t.id === id ? { ...t, ...patch } : t)) })
  const addTemplate = () => {
    const id = newTemplateId()
    setDraft({ ...draft, templates: [...draft.templates, { id, name: 'New template', subject: '', body: '{greeting}\n\n\n\n{signoff}' }] })
    setOpenId(id)
  }

  return (
    <SectionShell
      id="set-outreach" title="Outreach email"
      sub="The signature and templates used when sending email from Outreach."
      footer={<SaveBar dirty={dirty} saving={saving} onSave={() => save(draft, 'Outreach email saved.')} onReset={() => { reset(); setOpenId(null) }} />}
    >
      <Field label="Signature" htmlFor="out-signature" hint={<>Replaces “Best regards, your name” at the end of every template. Use <code>{'{sender}'}</code> and <code>{'{title}'}</code> for the person sending.</>}>
        <GrowTextarea id="out-signature" rows={4} value={draft.signature} onChange={e => setDraft({ ...draft, signature: e.target.value })} placeholder={'Best regards,\n{sender}\n{title}\nWaveContainers · (555) 010-0000'} />
      </Field>

      <div className="sys-field">
        <div className="sys-field-head">
          <span className="form-label">Templates</span>
          {usingBuiltIn ? (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDraft({ ...draft, templates: BUILTIN_TEMPLATES.map(({ desc: _desc, ...t }) => ({ ...t })) })}>
              Customise them
            </button>
          ) : (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setDraft({ ...draft, templates: [] }); setOpenId(null) }}>
              Go back to the built-in templates
            </button>
          )}
        </div>

        <div className="sys-list">
          {usingBuiltIn
            ? BUILTIN_TEMPLATES.map(t => (
              <div key={t.id} className="sys-row">
                <span className="sys-row-text">
                  <span className="list-title">{t.name}</span>
                  <span className="list-sub sys-clip">{t.subject}</span>
                </span>
                <span className="status off">Built-in</span>
              </div>
            ))
            : draft.templates.map((t, i) => {
              const open = openId === t.id
              return (
                <div key={t.id} className="sys-tpl">
                  <div className="sys-row">
                    <span className="sys-row-text">
                      <span className="list-title">{t.name.trim() || 'Untitled template'}</span>
                      <span className="list-sub sys-clip">{t.subject.trim() || 'No subject yet'}</span>
                    </span>
                    <button type="button" className="btn btn-ghost btn-sm" aria-expanded={open} onClick={() => setOpenId(open ? null : t.id)}>
                      {open ? 'Close' : 'Edit'}
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm sys-remove" onClick={() => { setDraft({ ...draft, templates: draft.templates.filter(x => x.id !== t.id) }); if (open) setOpenId(null) }}>
                      Remove
                    </button>
                  </div>
                  {open && (
                    <div className="sys-tpl-edit">
                      <Field label="Name" htmlFor={`tpl-${t.id}-name`}>
                        <input id={`tpl-${t.id}-name`} className="inp" aria-label={`Template ${i + 1} name`} value={t.name} onChange={e => setTemplate(t.id, { name: e.target.value })} placeholder="Template name" />
                      </Field>
                      <Field label="Subject" htmlFor={`tpl-${t.id}-subject`}>
                        <input id={`tpl-${t.id}-subject`} className="inp" aria-label={`Template ${i + 1} subject`} value={t.subject} onChange={e => setTemplate(t.id, { subject: e.target.value })} placeholder="Subject" />
                      </Field>
                      <Field label="Message" htmlFor={`tpl-${t.id}-body`}>
                        <GrowTextarea id={`tpl-${t.id}-body`} aria-label={`Template ${i + 1} body`} rows={6} value={t.body} onChange={e => setTemplate(t.id, { body: e.target.value })} placeholder="Message" />
                      </Field>
                    </div>
                  )}
                </div>
              )
            })}
        </div>
        {!usingBuiltIn && (
          <div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={addTemplate}>Add template</button>
          </div>
        )}
        <div className="sys-hint">
          Placeholders: {PLACEHOLDERS.map((p, i) => <span key={p}>{i > 0 && ' '}<code>{`{${p}}`}</code></span>)}
        </div>
      </div>
    </SectionShell>
  )
}

// ---- Notifications ----------------------------------------------------------------

const NOTIFICATION_TYPES = [
  { key: 'inquiry_pending_validation', label: 'New inquiry ticket', hint: 'Tells procurement a ticket is waiting for validation.' },
  { key: 'inquiry_approved', label: 'Ticket approved', hint: 'Tells the salesperson their ticket was approved.' },
  { key: 'inquiry_rejected', label: 'Ticket rejected', hint: 'Tells the salesperson their ticket was rejected, with the reason.' },
] as const

export const NotificationsSection = () => {
  const settings = useAppSettings()
  const { draft, setDraft, dirty, saving, save, reset } = useDraft('notifications', settings?.notifications)
  if (!draft) return null
  return (
    <SectionShell
      id="set-notify" title="Notifications"
      sub="Which events send a notification to the bell. Switching one off stops new ones; existing notifications stay."
      footer={<SaveBar dirty={dirty} saving={saving} onSave={() => save(draft, 'Notification settings saved.')} onReset={reset} />}
    >
      <div className="sys-list">
        {NOTIFICATION_TYPES.map(n => (
          <Toggle key={n.key} checked={draft[n.key]} onChange={v => setDraft({ ...draft, [n.key]: v })} label={n.label} hint={n.hint} />
        ))}
      </div>
    </SectionShell>
  )
}

// ---- Admin activity ---------------------------------------------------------------

type AuditRow = {
  id: string
  action: string
  summary: string
  created_at: string
  actor: { full_name: string | null; username: string | null; email: string | null } | null
}

const ACTIVITY_PREVIEW = 8

export const ActivitySection = () => {
  const [rows, setRows] = useState<AuditRow[] | null>(null)
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    try {
      const res = await api.get('/admin/audit-log', { params: { limit: 50 } })
      setRows(res.data.data ?? [])
      setError('')
    } catch (err: any) {
      setError(err.response?.data?.error?.message ?? 'Could not load admin activity.')
    }
  }, [])
  useEffect(() => { load() }, [load])

  const [showAll, setShowAll] = useState(false)
  const visible = rows ? (showAll ? rows : rows.slice(0, ACTIVITY_PREVIEW)) : []

  return (
    <SectionShell
      id="set-activity" title="Admin activity"
      sub="Role and status changes, PIC assignments and transfers, access grants and settings changes."
      action={<button type="button" className="btn btn-ghost btn-sm" onClick={load}>Refresh</button>}
    >
      {error && <div role="alert" className="notice bad">{error}</div>}
      {rows === null && !error && <div className="sys-hint">Loading…</div>}
      {rows?.length === 0 && <div className="sys-hint">Nothing yet. Admin changes made from now on are listed here.</div>}
      {visible.length > 0 && (
        <ol className="sys-log">
          {visible.map(r => (
            <li key={r.id} className="sys-log-row">
              <span className="sys-log-what">{r.summary}</span>
              <span className="sys-log-who">{r.actor?.full_name || r.actor?.username || r.actor?.email || 'Unknown admin'}</span>
              <time className="sys-log-when" dateTime={r.created_at}>
                {new Date(r.created_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
              </time>
            </li>
          ))}
        </ol>
      )}
      {rows && rows.length > ACTIVITY_PREVIEW && (
        <div className="sys-more">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowAll(v => !v)}>
            {showAll ? 'Show fewer' : `Show all ${rows.length}`}
          </button>
        </div>
      )}
    </SectionShell>
  )
}
