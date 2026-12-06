import { useRef, useState, useEffect } from 'react'
import { Ic, I } from '../../components/ui/icons'
import { api } from '../../lib/api'
import {
  parseProspectFile,
  parseProspectPaste,
  downloadProspectTemplate,
  type ParsedProspectImport,
} from './prospectImport'

type Props = {
  open: boolean
  initialMode: 'file' | 'paste'
  onClose: () => void
  onImported: () => void
}

const empty: ParsedProspectImport = { rows: [], submitRows: [], errors: [], sourceRows: 0 }

export default function ProspectImportDialog({ open, initialMode, onClose, onImported }: Props) {
  const [mode, setMode] = useState<'file' | 'paste'>(initialMode)
  const [parsed, setParsed] = useState<ParsedProspectImport>(empty)
  const [paste, setPaste] = useState('')
  const [filename, setFilename] = useState<string>()
  const [working, setWorking] = useState(false)
  const [message, setMessage] = useState('')
  const [recorded, setRecorded] = useState<any[] | null>(null)
  const [loadingRecorded, setLoadingRecorded] = useState(false)
  const [isDragging, setIsDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  // Auto-parse pasted text when it changes so the Import button is immediately active
  useEffect(() => {
    if (mode !== 'paste') return
    if (!paste.trim()) {
      setParsed(empty)
      return
    }
    const timer = setTimeout(() => {
      setFilename('pasted-spreadsheet')
      setRecorded(null)
      parseProspectPaste(paste).then(setParsed).catch(e => {
        setParsed({ ...empty, errors: [{ message: e.message, kind: 'issue' }] })
      })
    }, 120)
    return () => clearTimeout(timer)
  }, [paste, mode])

  if (!open) return null

  const chooseFile = async (file?: File) => {
    if (!file) return
    setMessage('')
    setRecorded(null)
    try {
      setFilename(file.name)
      setParsed(await parseProspectFile(file))
    } catch (error: any) {
      setParsed({ ...empty, errors: [{ message: error.message, kind: 'issue' }] })
    } finally {
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  const parsePaste = async () => {
    setFilename('pasted-spreadsheet')
    setRecorded(null)
    setParsed(await parseProspectPaste(paste))
  }

  const importRows = async () => {
    let currentSubmit = parsed.submitRows
    if (!currentSubmit.length && mode === 'paste' && paste.trim()) {
      const fresh = await parseProspectPaste(paste)
      setParsed(fresh)
      currentSubmit = fresh.submitRows
    }
    if (!currentSubmit.length) return
    setWorking(true)
    setMessage('')
    setRecorded(null)
    try {
      // Submit every parsed row, not just the "ready" ones -- a row missing a company name
      // or contact still gets recorded in import history with a specific reason instead of
      // being silently discarded (see process_prospect_import_batch).
      const response = await api.post('/data/imports', { rows: currentSubmit, filename })
      const result = response.data.data
      const withoutContact = result.withoutContactCount ? ` (${result.withoutContactCount} without a named contact)` : ''
      setMessage(
        `${result.importedCount} imported${withoutContact} · ${result.duplicateCount} duplicates · ${result.removedCount} removed · ${result.conflictCount} conflicts · ${result.errorCount} recorded for review`,
      )
      onImported()
    } catch (error: any) {
      setMessage(error.response?.data?.error?.message ?? error.message ?? 'Import failed.')
    } finally {
      setWorking(false)
    }
  }

  const loadRecorded = async () => {
    setLoadingRecorded(true)
    try {
      const response = await api.get('/data/imports/conflicts')
      setRecorded((response.data.data ?? []).filter((row: any) => row.status === 'error'))
    } catch (error: any) {
      setMessage(error.response?.data?.error?.message ?? error.message ?? 'Could not load recorded rows.')
    } finally {
      setLoadingRecorded(false)
    }
  }

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Import prospects" onClick={onClose}>
      <div className="modal" style={{ width: 760, display: 'flex', flexDirection: 'column', overflow: 'hidden' }} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 className="modal-title">Import prospects</h2>
            <div className="modal-desc">Check the preview first. Nothing is saved until you import.</div>
          </div>
          <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label="Close" onClick={onClose}><Ic n={I.x} size={14} /></button>
        </div>

        <div className="modal-body" style={{ overflowY: 'auto', flex: 1, minHeight: 0 }}>
          <div className="tabs" style={{ padding: 0, marginBottom: 16 }}>
            <button type="button" className={`tab${mode === 'file' ? ' active' : ''}`} onClick={() => { setMode('file'); setParsed(empty) }}>Excel / CSV file</button>
            <button type="button" className={`tab${mode === 'paste' ? ' active' : ''}`} onClick={() => { setMode('paste'); setParsed(empty) }}>Paste from sheet</button>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 12, fontSize: 13, color: 'var(--t3)', lineHeight: 1.45 }}>
            <span>Columns can be in any order and the header row doesn't have to be first. A vertical, labelled prospect form works too.</span>
            <button type="button" className="btn btn-secondary btn-sm" style={{ flexShrink: 0 }} onClick={downloadProspectTemplate}><Ic n={I.export} size={13} /> Template</button>
          </div>

          {mode === 'file' ? (
            <div
              onClick={() => inputRef.current?.click()}
              onDragOver={e => { e.preventDefault(); setIsDragging(true) }}
              onDragLeave={e => { e.preventDefault(); setIsDragging(false) }}
              onDrop={e => {
                e.preventDefault()
                setIsDragging(false)
                const droppedFile = e.dataTransfer.files?.[0]
                if (droppedFile) chooseFile(droppedFile)
              }}
              role="button"
              tabIndex={0}
              onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inputRef.current?.click() } }}
              className={`dropzone${isDragging ? ' dragging' : ''}`}
            >
              <input ref={inputRef} type="file" accept=".xls,.xlsx,.csv" hidden onChange={event => chooseFile(event.target.files?.[0])} />
              <div className="dropzone-title">{filename ?? (isDragging ? 'Drop to preview' : 'Choose a file or drop it here')}</div>
              <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>.xls, .xlsx or .csv. Every worksheet is checked for prospect columns.</div>
            </div>
          ) : (
            <div>
              <textarea className="inp" rows={9} value={paste} onChange={event => setPaste(event.target.value)} placeholder="Copy the header row and data from Excel or Google Sheets and paste it here" aria-label="Pasted rows" style={{ width: '100%', height: 'auto', padding: '10px 12px', resize: 'vertical', fontFamily: 'var(--mono)', fontSize: 12.5 }} />
              <button type="button" className="btn btn-secondary btn-sm" onClick={parsePaste} style={{ marginTop: 8 }}>Preview rows</button>
            </div>
          )}

          {(parsed.sourceRows > 0 || parsed.errors.length > 0) && (() => {
            const issues = parsed.errors.filter(note => note.kind === 'issue')
            const skipped = parsed.errors.filter(note => note.kind === 'skipped')
            return (
              <div className="import-result">
                <div className="stat-strip">
                  <div className="stat-cell"><div className="stat-label">Rows found</div><div className="stat-value">{parsed.sourceRows}</div></div>
                  <div className="stat-cell"><div className="stat-label"><span className="status ok">Ready</span></div><div className="stat-value">{parsed.rows.length}</div></div>
                  <div className="stat-cell"><div className="stat-label"><span className="status off">Skipped</span></div><div className="stat-value">{skipped.length}</div></div>
                  <div className="stat-cell"><div className="stat-label"><span className={`status ${issues.length ? 'bad' : 'off'}`}>Need attention</span></div><div className="stat-value">{issues.length}</div></div>
                </div>
                {parsed.rows.length > 0 && (
                  <div className="import-note">
                    <span className="muted">First rows: </span>{parsed.rows.slice(0, 3).map(row => `${row.company_name} (${row.contact_person || 'no contact yet'})`).join(', ')}
                  </div>
                )}
                {issues.length > 0 && (
                  <div className="import-note bad">
                    {issues.slice(0, 8).map(note => <div key={note.message}>{note.message}</div>)}
                    {issues.length > 8 && <div>…and {issues.length - 8} more.</div>}
                  </div>
                )}
                {skipped.length > 0 && (
                  <div className="import-note">
                    <div style={{ fontWeight: 500, color: 'var(--t2)', marginBottom: 4 }}>Skipped rows were incomplete in the source. Nothing to fix.</div>
                    {skipped.slice(0, 8).map(note => <div key={note.message}>{note.message}</div>)}
                    {skipped.length > 8 && <div>…and {skipped.length - 8} more.</div>}
                  </div>
                )}
              </div>
            )
          })()}

          {message && (
            <div className="import-message">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                <span>{message}</span>
                <button type="button" className="btn btn-secondary btn-sm" onClick={loadRecorded} disabled={loadingRecorded}>
                  {loadingRecorded ? 'Loading…' : 'View recorded rows'}
                </button>
              </div>
              {recorded && (
                <div style={{ marginTop: 10, borderTop: '1px solid var(--border-s)', paddingTop: 10, maxHeight: 220, overflow: 'auto' }}>
                  {recorded.length === 0
                    ? <div style={{ color: 'var(--t3)' }}>No rows are currently recorded for review.</div>
                    : recorded.map(row => (
                      <div key={row.id} style={{ marginBottom: 8 }}>
                        <div style={{ fontWeight: 500 }}>{row.reason ?? 'Recorded for review'}</div>
                        <div style={{ color: 'var(--t3)', fontSize: 12 }}>
                          {Object.entries(row.raw_data ?? {}).filter(([, value]) => value).map(([k, v]) => `${k}: ${v}`).join(' · ') || '(no data captured)'}
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}

        </div>
        <div className="modal-footer">
            <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={working || !parsed.submitRows.length} onClick={importRows}>
              {working
                ? 'Importing…'
                : parsed.submitRows.length > parsed.rows.length
                  ? `Import ${parsed.rows.length} rows, flag ${parsed.submitRows.length - parsed.rows.length} for review`
                  : parsed.rows.length ? `Import ${parsed.rows.length} rows` : 'Import'}
            </button>
        </div>
      </div>
    </div>
  )
}
