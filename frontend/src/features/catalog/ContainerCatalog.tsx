import React, { useState } from 'react'
import { api } from '../../lib/api'
import { toast, askConfirm } from '../../lib/notify'
import { Ic, I } from '../../components/ui/icons'
import Btn from '../../components/ui/Button'
import { useCatalogList, type CatalogEntry } from '../../hooks/useCatalogList'

type Kind = 'sizes' | 'conditions' | 'categories'

const LISTS: { kind: Kind; title: string; noun: string; placeholder: string; mono?: boolean }[] = [
  { kind: 'sizes', title: 'Sizes', noun: 'size', placeholder: 'e.g. 45ft HC', mono: true },
  { kind: 'conditions', title: 'Condition grades', noun: 'condition', placeholder: 'e.g. Refurbished' },
  { kind: 'categories', title: 'Container types', noun: 'type', placeholder: 'e.g. Open-Top' },
]

/**
 * One catalog list. Admins can add an entry, or delete one that nothing uses -- the server
 * refuses a delete while any inquiry, sale or inventory record still refers to it, and
 * says which. There is no rename: inventory matches catalog entries by name, so a rename
 * would quietly detach every stock record using the old one.
 */
const CatalogCard = ({ list, entries, isAdmin, onChanged }: {
  list: typeof LISTS[number]
  entries: CatalogEntry[]
  isAdmin: boolean
  onChanged: () => void
}) => {
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [saving, setSaving] = useState(false)

  const add = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    setSaving(true)
    try {
      await api.post(`/catalog/${list.kind}`, { name, code: list.kind === 'categories' ? code : undefined })
      toast(`Added "${name.trim()}".`, 'success')
      setName('')
      setCode('')
      onChanged()
    } catch (err: any) {
      toast(err.response?.data?.error?.message ?? `Could not add the ${list.noun}.`, 'error')
    } finally {
      setSaving(false)
    }
  }

  const remove = async (entry: CatalogEntry) => {
    const { confirmed } = await askConfirm({
      title: `Delete "${entry.name}"?`,
      message: `It will no longer be offered on inquiries, sales or inventory. Entries already in use cannot be deleted.`,
      confirmLabel: 'Delete',
      danger: true,
    })
    if (!confirmed) return
    try {
      await api.delete(`/catalog/${list.kind}/${entry.id}`)
      toast(`Deleted "${entry.name}".`, 'success')
      onChanged()
    } catch (err: any) {
      toast(err.response?.data?.error?.message ?? `Could not delete the ${list.noun}.`, 'error')
    }
  }

  return (
    <section className="settings-section" aria-labelledby={`cat-${list.kind}`}>
      <div className="settings-head">
        <h2 id={`cat-${list.kind}`} className="chart-title">{list.title}</h2>
        <span className="count-pill">{entries.length}</span>
      </div>
      {entries.map(entry => (
        <div key={entry.id} className="settings-row" style={{ justifyContent: 'space-between', padding: '8px 0' }}>
          <span className={`list-title${list.mono ? ' mono' : ''}`}>
            {entry.name}
            {entry.code && <span className="muted" style={{ marginLeft: 8, fontSize: 12 }}>{entry.code}</span>}
          </span>
          {isAdmin
            ? <Btn variant="ghost" sm onClick={() => remove(entry)} title={`Delete this ${list.noun}`}><Ic n={I.x} size={12} /></Btn>
            : null}
        </div>
      ))}
      {entries.length === 0 && <div className="empty-line" style={{ padding: '14px 0' }}>None set up yet.</div>}
      {isAdmin && (
        <form onSubmit={add} style={{ display: 'flex', gap: 6, padding: '10px 0 8px', borderTop: '1px solid var(--border-s)' }}>
          <input className="inp" style={{ flex: 1 }} value={name} onChange={e => setName(e.target.value)} placeholder={list.placeholder} maxLength={60} aria-label={`New ${list.noun}`} />
          {list.kind === 'categories' && (
            <input className="inp" style={{ width: 70 }} value={code} onChange={e => setCode(e.target.value)} placeholder="Code" maxLength={10} aria-label="Type code" />
          )}
          <Btn variant="primary" sm disabled={saving || !name.trim()}>{saving ? 'Adding…' : 'Add'}</Btn>
        </form>
      )}
    </section>
  )
}

const ContainerCatalog = ({ role }: { role?: string }) => {
  const isAdmin = role === 'admin'
  const [revision, setRevision] = useState(0)
  const sizes = useCatalogList('/catalog/sizes', revision)
  const conditions = useCatalogList('/catalog/conditions', revision)
  const categories = useCatalogList('/catalog/categories', revision)
  const byKind: Record<Kind, CatalogEntry[]> = { sizes, conditions, categories }

  return (
    <div className="page-scroll">
      <div className="page-header">
        <div>
          <h1 className="page-title">Container catalog</h1>
          <div className="page-desc">
            The sizes, condition grades and container types you can pick on inquiries, sales and stock. Unit counts live on Stock.
            {isAdmin ? ' Entries in use cannot be deleted; renaming is not offered because stock matches them by name.' : ' Only admins can change this list.'}
          </div>
        </div>
      </div>
      <div className="page-content catalog-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
        {LISTS.map(list => (
          <CatalogCard key={list.kind} list={list} entries={byKind[list.kind]} isAdmin={isAdmin} onChanged={() => setRevision(v => v + 1)} />
        ))}
      </div>
    </div>
  )
}

export default ContainerCatalog
