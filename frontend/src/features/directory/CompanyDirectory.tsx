import { useEffect, useState } from 'react'
import { api } from '../../lib/api'
import { toast } from '../../lib/notify'
import { Ic, I } from '../../components/ui/icons'
import Btn from '../../components/ui/Button'
import { ChipPIC } from '../../components/ui/primitives'
import EmptyTableState from '../../components/ui/EmptyTableState'
import { TableSkeleton } from '../../components/ui/SkeletonLoader'
import type { Screen, NavIntent } from '../../app/types'
import { PAGE_SIZE, changedFields, contactName, pageLabel, place } from './directory'
import { useDirectoryList } from './useDirectoryList'
import ContactEditDialog, { type ContactRow } from './ContactEditDialog'

type CompanyRow = {
  id: string; name: string; industry: string | null; city: string | null; state: string | null; country: string | null
  account_owner_pic_id: string | null; owner_name: string | null; records: number
}

type CompanyDetail = {
  company: {
    id: string; name: string; industry: string | null; address_street: string | null; address_city: string | null
    address_state: string | null; address_country: string | null; address_postal_code: string | null
    owner_name: string | null; account_claimed_at: string | null
  }
  canEdit: boolean
  contacts: ContactRow[]
  records: Record<'prospects' | 'warmLeads' | 'inquiries' | 'quotations' | 'sales' | 'customerAccounts', any[]>
  scope: 'all' | 'own'
}

const COMPANY_FIELDS = [
  { key: 'name', label: 'Company name' },
  { key: 'industry', label: 'Industry' },
  { key: 'address_street', label: 'Street address' },
  { key: 'address_city', label: 'City' },
  { key: 'address_state', label: 'State / province' },
  { key: 'address_country', label: 'Country' },
  { key: 'address_postal_code', label: 'Postal code' },
] as const
type CompanyField = typeof COMPANY_FIELDS[number]['key']

/** Each pipeline stage in the detail panel, and the screen its rows open. */
const STAGES: { key: keyof CompanyDetail['records']; label: string; screen: Screen; describe: (r: any) => string }[] = [
  { key: 'prospects', label: 'Prospects', screen: 'prospects', describe: r => `${r.category ?? ''}${r.lifecycle_status && r.lifecycle_status !== 'active' ? ` (${r.lifecycle_status})` : ''}` },
  { key: 'warmLeads', label: 'Warm leads', screen: 'warm-leads', describe: r => r.status },
  { key: 'inquiries', label: 'Inquiries', screen: 'inquiries', describe: r => `${r.status}${r.quantity ? ` · ${r.quantity} units` : ''}` },
  { key: 'quotations', label: 'Quotations', screen: 'quotations', describe: r => `${r.status} · $${Number(r.total_amount ?? 0).toLocaleString()}` },
  { key: 'sales', label: 'Sales', screen: 'sales-tracker', describe: r => `${r.sale_number ? `#${r.sale_number} · ` : ''}${r.status} · $${Number(r.revenue ?? 0).toLocaleString()}` },
  { key: 'customerAccounts', label: 'Customer accounts', screen: 'customers', describe: r => `${r.client_code} · since ${r.first_transaction_date}` },
]

const CompanyDirectory = ({ onNav }: { onNav?: (screen: Screen, intent?: NavIntent) => void }) => {
  const [search, setSearch] = useState('')
  const [offset, setOffset] = useState(0)
  const [revision, setRevision] = useState(0)
  const [openId, setOpenId] = useState<string | null>(null)
  const { rows, total, loading, error } = useDirectoryList<CompanyRow>('/companies', search, offset, revision)

  useEffect(() => { setOffset(0) }, [search])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Companies</h1>
          <div className="page-desc">Every company you work: as account owner, or through a prospect, lead, inquiry, quotation or sale. A company is shared, so only an admin or the PIC who owns its account can edit it.</div>
        </div>
      </div>
      <div className="toolbar" style={{ paddingTop: 12 }}>
        <div className="search-field">
          <Ic n={I.search} size={13} />
          <input placeholder="Company name, city or state…" aria-label="Search companies" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <div className="toolbar-right">
          <span className="count-label">{pageLabel(offset, rows.length, total)}</span>
          <Btn variant="secondary" sm disabled={offset === 0 || loading} onClick={() => setOffset(o => Math.max(0, o - PAGE_SIZE))}>Previous</Btn>
          <Btn variant="secondary" sm disabled={offset + rows.length >= total || loading} onClick={() => setOffset(o => o + PAGE_SIZE)}>Next</Btn>
        </div>
      </div>
      {error && <div className="status bad" style={{ margin: '0 20px 8px', padding: '8px 10px' }}>{error}</div>}
      <div className="table-wrap">
        <table className="crm list">
          <thead><tr>
            <th>Company</th><th>Industry</th><th>Location</th><th>Account owner</th><th className="r">Your records</th>
            <th className="col-actions"><span className="sr-only">Actions</span></th>
          </tr></thead>
          {loading && rows.length === 0 ? (
            <TableSkeleton rows={8} cols={6} asTable={true} />
          ) : (
            <tbody>
              {rows.length === 0 ? (
                <EmptyTableState colSpan={6} icon={I.building} title="No companies found"
                  subtitle={search ? 'No company you work matches that search.' : 'Companies appear here once you have a prospect or any other record for them.'} />
              ) : rows.map(c => (
                <tr key={c.id} onClick={() => setOpenId(c.id)} style={{ cursor: 'pointer' }}>
                  <td><div className="cell-main" title={c.name}>{c.name}</div></td>
                  <td className="muted">{c.industry}</td>
                  <td className="muted">{place(c.city, c.state, c.country)}</td>
                  <td>{c.owner_name ? <ChipPIC label={c.owner_name} /> : <span className="muted">No account yet</span>}</td>
                  <td className="r">{c.records.toLocaleString()}</td>
                  <td className="col-actions"><div className="row-actions"><Btn variant="ghost" sm onClick={() => setOpenId(c.id)}>View</Btn></div></td>
                </tr>
              ))}
            </tbody>
          )}
        </table>
      </div>
      {openId && (
        <CompanyPanel
          id={openId}
          onClose={() => setOpenId(null)}
          onChanged={() => setRevision(r => r + 1)}
          onNav={onNav ? (screen) => { setOpenId(null); onNav(screen) } : undefined}
        />
      )}
    </div>
  )
}

const CompanyPanel = ({ id, onClose, onChanged, onNav }: {
  id: string; onClose: () => void; onChanged: () => void; onNav?: (screen: Screen) => void
}) => {
  const [detail, setDetail] = useState<CompanyDetail | null>(null)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<Partial<Record<CompanyField, string>>>({})
  const [saving, setSaving] = useState(false)
  const [editContact, setEditContact] = useState<ContactRow | null>(null)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    api.get(`/companies/${id}`)
      .then(res => setDetail(res.data.data))
      .catch(err => setError(err.response?.data?.error?.message ?? 'Could not load this company.'))
  }, [id, revision])

  const startEdit = () => {
    if (!detail) return
    setDraft(Object.fromEntries(COMPANY_FIELDS.map(f => [f.key, detail.company[f.key] ?? ''])))
    setEditing(true)
  }

  const save = async () => {
    if (!detail) return
    const changes = changedFields(detail.company, draft)
    if (!Object.keys(changes).length) { setEditing(false); return }
    setSaving(true)
    try {
      await api.put(`/companies/${id}`, changes)
      toast('Company saved.', 'success')
      setEditing(false); setRevision(r => r + 1); onChanged()
    } catch (err: any) {
      toast(err.response?.data?.error?.message ?? 'Could not save the company.', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Company" style={{ position: 'fixed', inset: 0, zIndex: 100, background: 'rgba(15,23,42,.52)', display: 'grid', placeItems: 'center', padding: 24 }}>
      <div className="card" style={{ width: 'min(820px, 96vw)', maxHeight: '90vh', overflow: 'auto', background: 'var(--ws)', boxShadow: '0 24px 80px rgba(15,23,42,.28)' }}>
        <div style={{ padding: '18px 20px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div>
            <div className="page-title" style={{ fontSize: 18 }}>{detail?.company.name ?? 'Company'}</div>
            <div className="page-desc">
              {detail ? (detail.company.owner_name ? <>Account owner: {detail.company.owner_name}</> : 'No customer account yet') : ' '}
              {detail?.scope === 'own' && ' · Records below are your own PIC\'s only.'}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {detail?.canEdit && !editing && <Btn variant="secondary" sm onClick={startEdit}><Ic n={I.edit} size={13} /> Edit</Btn>}
            <button className="btn btn-ghost btn-sm" onClick={onClose}>Close</button>
          </div>
        </div>

        <div style={{ padding: 20, display: 'grid', gap: 18, fontSize: 13 }}>
          {error && <div className="status bad" style={{ padding: '8px 10px' }}>{error}</div>}
          {!detail && !error && <div style={{ color: 'var(--t3)' }}>Loading…</div>}

          {detail && editing && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12 }}>
              {COMPANY_FIELDS.map(f => (
                <div key={f.key}>
                  <label className="form-label">{f.label}</label>
                  <input className="inp" value={draft[f.key] ?? ''} onChange={e => setDraft(d => ({ ...d, [f.key]: e.target.value }))} />
                </div>
              ))}
              <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 8, alignItems: 'center' }}>
                <Btn variant="primary" sm onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save'}</Btn>
                <Btn variant="secondary" sm onClick={() => setEditing(false)} disabled={saving}>Cancel</Btn>
                <span style={{ color: 'var(--t3)' }}>This changes the company for every PIC that works it.</span>
              </div>
            </div>
          )}

          {detail && !editing && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 8 }}>
              {COMPANY_FIELDS.slice(1).map(f => (
                <div key={f.key}><div className="cell-sub">{f.label}</div><div>{detail.company[f.key] || <span className="muted">—</span>}</div></div>
              ))}
            </div>
          )}

          {detail && (
            <div>
              <div style={{ fontWeight: 600, marginBottom: 6 }}>Contacts ({detail.contacts.length})</div>
              {detail.contacts.length === 0 ? <div className="muted">No contacts you can see.</div> : (
                <table className="crm list" style={{ width: '100%' }}>
                  <thead><tr><th>Name</th><th>Email</th><th>Phone</th>{detail.canEdit && <th className="col-actions"><span className="sr-only">Actions</span></th>}</tr></thead>
                  <tbody>
                    {detail.contacts.map(c => (
                      <tr key={c.id}>
                        <td>{contactName(c)}</td>
                        <td className="muted">{[c.email_active, c.email_2].filter(Boolean).join(', ')}</td>
                        <td className="muted">{[c.phone_direct, c.phone_2].filter(Boolean).join(', ')}</td>
                        {detail.canEdit && <td className="col-actions"><Btn variant="ghost" sm onClick={() => setEditContact(c)}>Edit</Btn></td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {detail && STAGES.map(stage => {
            const list = detail.records[stage.key] ?? []
            if (!list.length) return null
            return (
              <div key={stage.key}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <div style={{ fontWeight: 600 }}>{stage.label} ({list.length})</div>
                  {onNav && <Btn variant="ghost" sm onClick={() => onNav(stage.screen)}>Open {stage.label.toLowerCase()}</Btn>}
                </div>
                <table className="crm list" style={{ width: '100%' }}>
                  <tbody>
                    {list.map(r => (
                      <tr key={r.id}>
                        <td>{stage.describe(r)}</td>
                        <td className="muted">{r.contact_name ?? ''}</td>
                        <td>{r.pic_name ? <ChipPIC label={r.pic_name} /> : null}</td>
                        <td className="muted">{(r.created_at ?? r.sale_date ?? '').slice(0, 10)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          })}
          {detail && STAGES.every(s => !(detail.records[s.key] ?? []).length) && (
            <div className="muted">{detail.scope === 'own' ? 'Your PIC has no records for this company.' : 'This company has no pipeline records.'}</div>
          )}
        </div>
      </div>
      {editContact && (
        <ContactEditDialog
          contact={editContact}
          onClose={() => setEditContact(null)}
          onSaved={() => { setEditContact(null); setRevision(r => r + 1) }}
        />
      )}
    </div>
  )
}

export default CompanyDirectory
