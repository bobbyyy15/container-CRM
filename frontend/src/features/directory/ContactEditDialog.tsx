import { useState } from 'react'
import { api } from '../../lib/api'
import { toast } from '../../lib/notify'
import Btn from '../../components/ui/Button'
import { changedFields, contactName } from './directory'

export type ContactRow = {
  id: string; first_name: string; last_name: string | null
  email_active: string | null; email_2: string | null; phone_direct: string | null; phone_2: string | null
}

const FIELDS = [
  { key: 'first_name', label: 'First name' },
  { key: 'last_name', label: 'Last name' },
  { key: 'email_active', label: 'Email' },
  { key: 'email_2', label: 'Email 2' },
  { key: 'phone_direct', label: 'Phone' },
  { key: 'phone_2', label: 'Phone 2' },
] as const
type Field = typeof FIELDS[number]['key']

/** Edits one contact. The API refuses unless the caller is an admin or owns one of its companies' accounts. */
const ContactEditDialog = ({ contact, onClose, onSaved }: { contact: ContactRow; onClose: () => void; onSaved: () => void }) => {
  const [draft, setDraft] = useState<Record<Field, string>>(
    Object.fromEntries(FIELDS.map(f => [f.key, contact[f.key] ?? ''])) as Record<Field, string>,
  )
  const [saving, setSaving] = useState(false)

  const save = async () => {
    const changes = changedFields(contact, draft)
    if (!Object.keys(changes).length) { onClose(); return }
    setSaving(true)
    try {
      await api.put(`/contacts/${contact.id}`, changes)
      toast('Contact saved.', 'success')
      onSaved()
    } catch (err: any) {
      toast(err.response?.data?.error?.message ?? 'Could not save the contact.', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Edit contact" style={{ position: 'fixed', inset: 0, zIndex: 110, background: 'rgba(15,23,42,.4)', display: 'grid', placeItems: 'center', padding: 24 }}>
      <div className="card" style={{ width: 'min(520px, 96vw)', background: 'var(--ws)', boxShadow: '0 24px 80px rgba(15,23,42,.28)' }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)' }}>
          <div className="page-title" style={{ fontSize: 16 }}>Edit {contactName(contact)}</div>
          <div className="page-desc">This changes the contact on every record that uses it.</div>
        </div>
        <div style={{ padding: 20, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          {FIELDS.map(f => (
            <div key={f.key}>
              <label className="form-label">{f.label}</label>
              <input className="inp" value={draft[f.key]} onChange={e => setDraft(d => ({ ...d, [f.key]: e.target.value }))} />
            </div>
          ))}
          <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 8 }}>
            <Btn variant="primary" sm onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save'}</Btn>
            <Btn variant="secondary" sm onClick={onClose} disabled={saving}>Cancel</Btn>
          </div>
        </div>
      </div>
    </div>
  )
}

export default ContactEditDialog
