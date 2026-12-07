import { useEffect, useState } from 'react'
import { Ic, I } from '../../components/ui/icons'
import Btn from '../../components/ui/Button'
import EmptyTableState from '../../components/ui/EmptyTableState'
import { TableSkeleton } from '../../components/ui/SkeletonLoader'
import { PAGE_SIZE, contactName, pageLabel } from './directory'
import { useDirectoryList } from './useDirectoryList'
import ContactEditDialog, { type ContactRow } from './ContactEditDialog'

type Row = ContactRow & { companies: { id: string; name: string }[]; can_edit: boolean }

/**
 * Every contact you work, with the companies you can see them under. Editing is offered on
 * each row; the API decides whether you may (admin, or owner of one of its companies' accounts).
 */
const ContactDirectory = ({ isAdmin }: { isAdmin: boolean }) => {
  const [search, setSearch] = useState('')
  const [offset, setOffset] = useState(0)
  const [revision, setRevision] = useState(0)
  const [editing, setEditing] = useState<Row | null>(null)
  const { rows, total, loading, error } = useDirectoryList<Row>('/contacts', search, offset, revision)

  useEffect(() => { setOffset(0) }, [search])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Contacts</h1>
          <div className="page-desc">
            {isAdmin
              ? 'Every contact in the CRM.'
              : 'Every contact on your records, and on companies whose account you own. Only an admin or an account owner can edit a contact.'}
          </div>
        </div>
      </div>
      <div className="toolbar" style={{ paddingTop: 12 }}>
        <div className="search-field">
          <Ic n={I.search} size={13} />
          <input placeholder="Name, email or phone…" aria-label="Search contacts" value={search} onChange={e => setSearch(e.target.value)} />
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
            <th>Name</th><th>Company</th><th>Email</th><th>Phone</th>
            <th className="col-actions"><span className="sr-only">Actions</span></th>
          </tr></thead>
          {loading && rows.length === 0 ? (
            <TableSkeleton rows={8} cols={5} asTable={true} />
          ) : (
            <tbody>
              {rows.length === 0 ? (
                <EmptyTableState colSpan={5} icon={I.customer} title="No contacts found"
                  subtitle={search ? 'No contact you work matches that search.' : 'Contacts appear here once they are on one of your records.'} />
              ) : rows.map(c => (
                <tr key={c.id}>
                  <td><div className="cell-main">{contactName(c)}</div></td>
                  <td className="muted">{c.companies.map(co => co.name).join(', ')}</td>
                  <td className="muted">{[c.email_active, c.email_2].filter(Boolean).join(', ')}</td>
                  <td className="muted">{[c.phone_direct, c.phone_2].filter(Boolean).join(', ')}</td>
                  <td className="col-actions">{c.can_edit && <div className="row-actions"><Btn variant="ghost" sm onClick={() => setEditing(c)}>Edit</Btn></div>}</td>
                </tr>
              ))}
            </tbody>
          )}
        </table>
      </div>
      {editing && (
        <ContactEditDialog contact={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setRevision(r => r + 1) }} />
      )}
    </div>
  )
}

export default ContactDirectory
