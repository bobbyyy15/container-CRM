import React, { useState } from 'react'
import { api } from '../../lib/api'
import { toast, askConfirm } from '../../lib/notify'
import { Ic, I } from '../../components/ui/icons'
import Btn from '../../components/ui/Button'
import { useCatalogList, type CatalogEntry } from '../../hooks/useCatalogList'

type Kind = 'sizes' | 'conditions' | 'categories'

const LISTS: { kind: Kind; title: string; noun: string; placeholder: string; mono?: boolean }[] = [
  { kind: 'sizes', title: 'Available Sizes', noun: 'size', placeholder: 'e.g. 45ft HC', mono: true },
  { kind: 'conditions', title: 'Condition Grades', noun: 'condition', placeholder: 'e.g. Refurbished' },
  { kind: 'categories', title: 'Container Types', noun: 'type', placeholder: 'e.g. Open-Top' },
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
    <div className="card" style={{ padding: 18 }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--t1)', marginBottom: 14 }}>{list.title}</div>
      {entries.map(entry => (
        <div key={entry.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '9px 0', borderBottom: '1px solid var(--border-s)' }}>
          <span className={list.mono ? 'mono' : undefined} style={{ fontWeight: list.mono ? 600 : 400, fontSize: 13 }}>
            {entry.name}
            {entry.code && <span style={{ marginLeft: 8, fontSize: 11, color: 'var(--t3)' }}>{entry.code}</span>}
          </span>
          {isAdmin
            ? <Btn variant="ghost" sm onClick={() => remove(entry)} title={`Delete this ${list.noun}`}><Ic n={I.x} size={12} /></Btn>
            : <span className="badge b-green">Available</span>}
        </div>
      ))}
      {entries.length === 0 && <div style={{ padding: '16px 0', fontSize: 12.5, color: 'var(--t4)', textAlign: 'center' }}>None configured.</div>}
      {isAdmin && (
        <form onSubmit={add} style={{ display: 'flex', gap: 6, marginTop: 12 }}>
          <input className="inp" style={{ flex: 1 }} value={name} onChange={e => setName(e.target.value)} placeholder={list.placeholder} maxLength={60} aria-label={`New ${list.noun}`} />
          {list.kind === 'categories' && (
            <input className="inp" style={{ width: 70 }} value={code} onChange={e => setCode(e.target.value)} placeholder="Code" maxLength={10} aria-label="Type code" />
          )}
          <Btn variant="primary" sm disabled={saving || !name.trim()}>{saving ? 'Adding…' : 'Add'}</Btn>
        </form>
      )}
    </div>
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
      <div className="page-content" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="page-header" style={{ padding: 0, border: 'none', marginBottom: 0 }}>
          <div>
            <div className="page-title">Container Catalog</div>
            <div className="page-desc">
              Sizes, condition grades and container types offered on inquiries, sales and inventory.
              {isAdmin ? ' Entries in use cannot be deleted; renaming is not offered because inventory matches them by name.' : ' Only admins can change this list.'}
            </div>
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16 }}>
          {LISTS.map(list => (
            <CatalogCard key={list.kind} list={list} entries={byKind[list.kind]} isAdmin={isAdmin} onChanged={() => setRevision(v => v + 1)} />
          ))}
        </div>
      </div>
    </div>
  )
}

export default ContainerCatalog
