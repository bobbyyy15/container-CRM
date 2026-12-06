import { useEffect, useState } from 'react'
import { api } from '../../lib/api'
import { toast, askConfirm } from '../../lib/notify'
import { Ic, I } from '../../components/ui/icons'
import Btn from '../../components/ui/Button'

type Status = { linked: false } | { linked: true; url: string; lastSyncedAt: string | null }

type SyncResult = {
  url: string
  lastSyncedAt: string
  rowCount: number
  prospectsUpdated: number
  conflicts: { row: number; company: string; field: string; crm: string; sheet: string }[]
  notApplied: { row: number; company: string; field: string; value: string; reason: string }[]
  failed: { row: number; company: string; message: string }[]
  imported: { importedCount?: number; duplicateCount?: number; removedCount?: number; conflictCount?: number; skippedCount?: number; errorCount?: number } | null
  unknownRows: number
  duplicateRows: { row: number; firstRow: number }[]
  restoredRows: number
}

const errorText = (error: any, fallback: string) => error?.response?.data?.error?.message ?? error?.message ?? fallback

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : 'never')

/** The summary line for a finished sync, and whether anything needs a look. */
const describe = (r: SyncResult) => {
  const parts = [`${r.prospectsUpdated} prospect${r.prospectsUpdated === 1 ? '' : 's'} updated from the sheet`]
  if (r.imported?.importedCount) parts.push(`${r.imported.importedCount} new added`)
  if (r.imported?.duplicateCount) parts.push(`${r.imported.duplicateCount} new rows already existed`)
  if (r.conflicts.length) parts.push(`${r.conflicts.length} conflict${r.conflicts.length === 1 ? '' : 's'} (CRM kept)`)
  if (r.notApplied.length) parts.push(`${r.notApplied.length} not applied`)
  if (r.failed.length) parts.push(`${r.failed.length} failed`)
  if (r.restoredRows) parts.push(`${r.restoredRows} deleted rows put back`)
  if (r.unknownRows) parts.push(`${r.unknownRows} rows for prospects no longer in your list dropped`)
  const needsLook = r.conflicts.length + r.notApplied.length + r.failed.length > 0
  return { text: parts.join(' · '), needsLook }
}

const SheetSyncDialog = ({ onClose, onSynced }: { onClose: () => void; onSynced: () => void }) => {
  const [status, setStatus] = useState<Status | null>(null)
  const [working, setWorking] = useState<'' | 'link' | 'sync' | 'unlink'>('')
  const [result, setResult] = useState<SyncResult | null>(null)
  const [message, setMessage] = useState('')

  useEffect(() => {
    api.get('/sheet-sync')
      .then(res => setStatus(res.data.data))
      .catch(error => setMessage(errorText(error, 'Could not check the linked sheet.')))
  }, [])

  const link = async () => {
    setWorking('link'); setMessage('')
    try {
      const res = await api.post('/sheet-sync/link')
      setStatus({ linked: true, url: res.data.data.url, lastSyncedAt: res.data.data.lastSyncedAt })
      toast('Google Sheet created with your prospects.', 'success')
    } catch (error) {
      setMessage(errorText(error, 'Could not create the Google Sheet.'))
    } finally {
      setWorking('')
    }
  }

  const sync = async () => {
    setWorking('sync'); setMessage(''); setResult(null)
    try {
      const res = await api.post('/sheet-sync/run')
      const data: SyncResult = res.data.data
      setResult(data)
      setStatus({ linked: true, url: data.url, lastSyncedAt: data.lastSyncedAt })
      const { text, needsLook } = describe(data)
      toast(text, needsLook ? 'error' : 'success')
      onSynced()
    } catch (error) {
      setMessage(errorText(error, 'The sync failed.'))
    } finally {
      setWorking('')
    }
  }

  const unlink = async () => {
    const ok = await askConfirm({
      title: 'Unlink this Google Sheet?',
      message: 'The sheet stays in your Google Drive, but it will no longer sync. Linking again creates a new sheet.',
      confirmLabel: 'Unlink',
    })
    if (!ok) return
    setWorking('unlink'); setMessage('')
    try {
      await api.delete('/sheet-sync/link')
      setStatus({ linked: false }); setResult(null)
    } catch (error) {
      setMessage(errorText(error, 'Could not unlink the sheet.'))
    } finally {
      setWorking('')
    }
  }

  const summary = result ? describe(result) : null

  return (
    <div role="dialog" aria-modal="true" aria-label="Google Sheet sync" style={{ position: 'fixed', inset: 0, zIndex: 100, background: 'rgba(15,23,42,.52)', display: 'grid', placeItems: 'center', padding: 24 }}>
      <div className="card" style={{ width: 'min(680px, 96vw)', maxHeight: '90vh', overflow: 'auto', background: 'var(--ws)', boxShadow: '0 24px 80px rgba(15,23,42,.28)' }}>
        <div style={{ padding: '18px 20px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div className="page-title" style={{ fontSize: 18 }}>Google Sheet sync</div>
            <div className="page-desc">Work on your prospects in a Google Sheet, then sync to bring both sides up to date.</div>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={onClose} disabled={Boolean(working)}>Close</button>
        </div>

        <div style={{ padding: 20, display: 'grid', gap: 14, fontSize: 13 }}>
          {!status && !message && <div style={{ color: 'var(--t3)' }}>Checking…</div>}

          {status && !status.linked && (
            <>
              <div>
                Linking creates a new spreadsheet in your Google Drive holding your active prospects. Edit it like
                any sheet: change cells, or add a row at the bottom with the <b>CRM ID</b> left blank for a new prospect.
              </div>
              <div><Btn variant="primary" sm onClick={link} disabled={Boolean(working)}><Ic n={I.link} size={13} /> {working === 'link' ? 'Creating the sheet…' : 'Link a Google Sheet'}</Btn></div>
            </>
          )}

          {status?.linked && (
            <>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <Btn variant="primary" sm onClick={sync} disabled={Boolean(working)}><Ic n={I.sync} size={13} /> {working === 'sync' ? 'Syncing…' : 'Sync now'}</Btn>
                <a className="btn btn-secondary btn-sm" href={status.url} target="_blank" rel="noreferrer"><Ic n={I.export} size={13} /> Open sheet</a>
                <Btn variant="secondary" sm onClick={unlink} disabled={Boolean(working)}>Unlink</Btn>
                <span style={{ color: 'var(--t3)' }}>Last synced {when(status.lastSyncedAt)}</span>
              </div>
              <ul style={{ margin: 0, paddingLeft: 18, color: 'var(--t2)', display: 'grid', gap: 4 }}>
                <li>A cell changed only in the sheet is saved to the CRM. A cell changed only in the CRM goes to the sheet.</li>
                <li>If both changed the same cell, the CRM value is kept and the conflict is listed here.</li>
                <li>Deleting a row in the sheet does not delete the prospect; the row comes back on the next sync.</li>
                <li>Do not edit the sheet while a sync is running: the sheet is rewritten at the end.</li>
              </ul>
            </>
          )}

          {message && <div className="status bad" style={{ padding: '8px 10px' }}>{message}</div>}

          {result && summary && (
            <div style={{ display: 'grid', gap: 10 }}>
              <div className={`status ${summary.needsLook ? 'warn' : 'ok'}`} style={{ padding: '8px 10px' }}>{summary.text}.</div>
              {result.conflicts.length > 0 && (
                <SyncTable
                  title="Conflicts: changed on both sides, CRM value kept"
                  head={['Row', 'Company', 'Field', 'CRM (kept)', 'Sheet (discarded)']}
                  rows={result.conflicts.map(c => [c.row, c.company, c.field, c.crm || '(blank)', c.sheet || '(blank)'])}
                />
              )}
              {result.notApplied.length > 0 && (
                <SyncTable
                  title="Sheet values not applied"
                  head={['Row', 'Company', 'Field', 'Value', 'Why']}
                  rows={result.notApplied.map(n => [n.row, n.company, n.field, n.value || '(blank)', n.reason])}
                />
              )}
              {result.failed.length > 0 && (
                <SyncTable
                  title="Rows that could not be saved"
                  head={['Row', 'Company', 'Error']}
                  rows={result.failed.map(f => [f.row, f.company, f.message])}
                />
              )}
              {result.duplicateRows.length > 0 && (
                <div style={{ color: 'var(--t2)' }}>
                  {result.duplicateRows.length} row{result.duplicateRows.length === 1 ? '' : 's'} repeated another row's CRM ID and
                  {result.duplicateRows.length === 1 ? ' was' : ' were'} ignored (sheet rows {result.duplicateRows.map(d => d.row).join(', ')}).
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

const SyncTable = ({ title, head, rows }: { title: string; head: string[]; rows: (string | number)[][] }) => (
  <div>
    <div style={{ fontWeight: 600, marginBottom: 6 }}>{title}</div>
    <div style={{ maxHeight: 220, overflow: 'auto', border: '1px solid var(--border)', borderRadius: 8 }}>
      <table className="crm list" style={{ width: '100%' }}>
        <thead><tr>{head.map(h => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}</tbody>
      </table>
    </div>
  </div>
)

export default SheetSyncDialog
