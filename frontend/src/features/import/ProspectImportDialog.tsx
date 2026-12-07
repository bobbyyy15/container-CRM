import { useRef, useState, useEffect } from 'react'
import { Ic, I } from '../../components/ui/icons'
import { api } from '../../lib/api'
import { toast } from '../../lib/notify'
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

/**
 * Rows per request.
 *
 * The API and the database function both refuse more than 5,000 rows in one call, and at
 * roughly 2.4 ms a row even 5,000 would hold the request open for about twelve seconds --
 * longer than the serverless function that serves the API is allowed to run. A thousand
 * rows lands near two and a half seconds, which leaves room for a slow connection without
 * making a 17,000-row sheet take dozens of round trips.
 */
const CHUNK_SIZE = 1000

/** Rows per request when updating existing prospects: each matched row is several writes. */
const UPDATE_CHUNK_SIZE = 500

type ImportMode = 'append' | 'update_matching' | 'replace_existing' | 'fill_empty'

const IMPORT_MODES: { key: ImportMode; label: string; help: string }[] = [
  { key: 'append', label: 'Append new', help: 'Adds rows as new prospects. Rows already in your list are reported as duplicates and left alone.' },
  { key: 'update_matching', label: 'Update matching', help: 'Finds your existing prospects by email or phone and overwrites them with every value the sheet fills in. Blank cells change nothing. Nothing new is added.' },
  { key: 'replace_existing', label: 'Replace existing', help: 'Finds your existing prospects by email or phone and makes them match the sheet exactly: a blank cell empties that field (company name and category are always kept). Nothing new is added.' },
  { key: 'fill_empty', label: 'Fill empty only', help: 'Finds your existing prospects by email or phone and fills in only the fields that are empty on the record. Nothing is overwritten and nothing new is added.' },
]

type UpdateRow = { row: number; outcome: string; company: string; detail: string }

const OUTCOME_COLOR: Record<string, string> = {
  updated: 'var(--green)', unmatched: 'var(--t3)', conflict: 'var(--amber)', skipped: 'var(--t3)', error: 'var(--red)',
}

/** Adds up the per-chunk summaries into the one the dialog reports. */
const addTotals = (a: Record<string, number>, b: Record<string, number>) => {
  const out = { ...a }
  for (const key of ['importedCount', 'duplicateCount', 'removedCount', 'conflictCount', 'skippedCount', 'errorCount', 'withoutContactCount', 'totalCount']) {
    out[key] = (a[key] ?? 0) + (b[key] ?? 0)
  }
  return out
}

export default function ProspectImportDialog({ open, initialMode, onClose, onImported }: Props) {
  const [mode, setMode] = useState<'file' | 'paste'>(initialMode)
  const [parsed, setParsed] = useState<ParsedProspectImport>(empty)
  const [paste, setPaste] = useState('')
  const [filename, setFilename] = useState<string>()
  const [working, setWorking] = useState(false)
  const [message, setMessage] = useState('')
  const [recorded, setRecorded] = useState<any[] | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [reading, setReading] = useState(false)
  const [loadingRecorded, setLoadingRecorded] = useState(false)
  const [isDragging, setIsDragging] = useState(false)
  const [importMode, setImportMode] = useState<ImportMode>('append')
  const [updateRows, setUpdateRows] = useState<UpdateRow[] | null>(null)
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
    setParsed(empty)
    setFilename(file.name)
    setReading(true)
    // Parsing a large workbook is synchronous and holds the UI thread -- 17,000 rows takes
    // about five seconds -- so let the browser paint "Reading..." before it starts.
    await new Promise(resolve => setTimeout(resolve, 0))
    try {
      setParsed(await parseProspectFile(file))
    } catch (error: any) {
      setParsed({ ...empty, errors: [{ message: error.message, kind: 'issue' }] })
    } finally {
      setReading(false)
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
    setUpdateRows(null)
    if (importMode !== 'append') {
      await updateExisting(currentSubmit)
      return
    }
    try {
      // Submit every parsed row, not just the "ready" ones -- a row missing a company name
      // or contact still gets recorded in import history with a specific reason instead of
      // being silently discarded (see process_prospect_import_batch).
      // One batch id for the whole sheet, so however many chunks it takes, import history
      // shows a single entry for the file.
      const batchId = crypto.randomUUID()
      let result: any = {}
      for (let index = 0; index < currentSubmit.length; index += CHUNK_SIZE) {
        const chunk = currentSubmit.slice(index, index + CHUNK_SIZE)
        setProgress({ done: index, total: currentSubmit.length })
        const response = await api.post('/data/imports', { rows: chunk, filename, batch_id: batchId })
        result = addTotals(result, response.data.data ?? {})
        result.batchId = batchId
      }
      setProgress(null)
      const withoutContact = result.withoutContactCount ? ` (${result.withoutContactCount} without a named contact)` : ''
      // Skipped and "recorded for review" are different things and are counted
      // separately by the database: skipped rows were incomplete in the source sheet and
      // need nothing from anyone, while a recorded row hit an actual fault. Only mention
      // each one when it happened, so a clean import reads as a clean import.
      const skipped = result.skippedCount ? ` · ${result.skippedCount} skipped (incomplete source rows)` : ''
      const recorded = result.errorCount ? ` · ${result.errorCount} recorded for review` : ''
      const summary = `${result.importedCount} imported${withoutContact} · ${result.duplicateCount} duplicates · ${result.removedCount} removed · ${result.conflictCount} conflicts${skipped}${recorded}`
      onImported()

      // The import is done and the grid behind this dialog already shows the result, so
      // close rather than making the user dismiss a box to see what they just imported.
      // The summary goes to a toast so it survives the close; anything that still needs a
      // person (a conflict, or a row recorded for review) is flagged as such, and the
      // dialog stays open so those rows can be read right here.
      const needsAttention = (result.conflictCount ?? 0) + (result.errorCount ?? 0) > 0
      if (!needsAttention) {
        toast(summary, 'success')
        setParsed(empty)
        setPaste('')
        setFilename(undefined)
        onClose()
        return
      }
      // Kept open only so the conflicts can be read. The file is released either way:
      // leaving it loaded meant the Import button stayed live and a second click sent the
      // whole sheet again.
      setParsed(empty)
      setPaste('')
      setFilename(undefined)
      setMessage(summary)
      toast(`Import finished with ${result.conflictCount} conflicts. Review them below.`, 'error')
    } catch (error: any) {
      setProgress(null)
      setMessage(error.response?.data?.error?.message ?? error.message ?? 'Import failed.')
    } finally {
      setWorking(false)
    }
  }

  // The update modes change prospects that already exist; nothing is added, and the
  // result lists each row that did not simply match and update.
  const updateExisting = async (rows: any[]) => {
    const modeLabel = IMPORT_MODES.find(m => m.key === importMode)!.label
    try {
      const totals: Record<string, number> = {}
      const listed: UpdateRow[] = []
      // One batch id for the whole sheet, as Append does, so import history has one entry per file.
      const batchId = crypto.randomUUID()
      let historyError = ''
      for (let index = 0; index < rows.length; index += UPDATE_CHUNK_SIZE) {
        setProgress({ done: index, total: rows.length })
        const response = await api.post('/data/imports', {
          rows: rows.slice(index, index + UPDATE_CHUNK_SIZE), filename, mode: importMode, row_offset: index, batch_id: batchId,
        })
        const data = response.data.data ?? {}
        if (data.historyError) historyError = data.historyError
        for (const key of ['updatedCount', 'unchangedCount', 'unmatchedCount', 'conflictCount', 'skippedCount', 'errorCount']) {
          totals[key] = (totals[key] ?? 0) + (data[key] ?? 0)
        }
        listed.push(...(data.rows ?? []))
      }
      setProgress(null)
      const part = (count: number | undefined, text: string) => count ? [`${count} ${text}`] : []
      const summary = [
        `${modeLabel}: ${totals.updatedCount ?? 0} updated`,
        ...part(totals.unchangedCount, 'already up to date'),
        ...part(totals.unmatchedCount, 'not found in your prospects'),
        ...part(totals.conflictCount, 'conflicts'),
        ...part(totals.skippedCount, 'without an email or phone'),
        ...part(totals.errorCount, 'failed'),
      ].join(' · ')
      if (totals.updatedCount) onImported()
      setParsed(empty)
      setPaste('')
      setFilename(undefined)
      setMessage(historyError ? `${summary}. ${historyError}` : summary)
      setUpdateRows(listed)
      toast(summary, (totals.conflictCount ?? 0) + (totals.errorCount ?? 0) > 0 ? 'error' : 'success')
    } catch (error: any) {
      setProgress(null)
      setMessage(error.response?.data?.error?.message ?? error.message ?? 'Import failed.')
    } finally {
      setWorking(false)
    }
  }

  const loadRecorded = async () => {
    setLoadingRecorded(true)
    try {
      const response = await api.get('/data/imports/conflicts')
      setRecorded((response.data.data ?? []).filter((row: any) => row.status === 'conflict' || row.status === 'error'))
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

          <div style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--t2)', marginBottom: 6 }}>What should the sheet do?</div>
            <div role="radiogroup" aria-label="Import mode" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {IMPORT_MODES.map(m => (
                <button
                  key={m.key}
                  type="button"
                  role="radio"
                  aria-checked={importMode === m.key}
                  className={`btn btn-sm ${importMode === m.key ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => { setImportMode(m.key); setUpdateRows(null) }}
                  disabled={working}
                >{m.label}</button>
              ))}
            </div>
            <div style={{ fontSize: 13, color: 'var(--t3)', marginTop: 6 }}>{IMPORT_MODES.find(m => m.key === importMode)!.help}</div>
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
              <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>
                {reading
                  ? 'Reading the file… a large sheet can take a few seconds.'
                  : '.xls, .xlsx or .csv. Every worksheet is checked for prospect columns.'}
              </div>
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
                {!updateRows && (
                <button type="button" className="btn btn-secondary btn-sm" onClick={loadRecorded} disabled={loadingRecorded}>
                  {loadingRecorded ? 'Loading…' : 'View conflicts / recorded rows'}
                </button>
                )}
              </div>
              {updateRows && updateRows.length > 0 && (
                <div style={{ marginTop: 10, borderTop: '1px solid var(--border)', paddingTop: 10, maxHeight: 240, overflow: 'auto' }}>
                  {updateRows.slice(0, 300).map(row => (
                    <div key={row.row} style={{ marginBottom: 6 }}>
                      <span style={{ color: OUTCOME_COLOR[row.outcome] ?? 'var(--t3)', textTransform: 'uppercase', fontSize: 10, fontWeight: 700, marginRight: 6 }}>{row.outcome}</span>
                      <span style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--t4)', marginRight: 6 }}>row {row.row}</span>
                      <span style={{ fontWeight: 600 }}>{row.company || '—'}</span>
                      <span style={{ color: 'var(--t3)' }}> — {row.detail}</span>
                    </div>
                  ))}
                  {updateRows.length > 300 && <div style={{ color: 'var(--t3)' }}>…and {updateRows.length - 300} more.</div>}
                </div>
              )}
              {recorded && (
                <div style={{ marginTop: 10, borderTop: '1px solid var(--border-s)', paddingTop: 10, maxHeight: 220, overflow: 'auto' }}>
                  {recorded.length === 0
                    ? <div style={{ color: 'var(--t3)' }}>No rows are currently waiting for review.</div>
                    : recorded.map(row => (
                      <div key={row.id} style={{ marginBottom: 8 }}>
                        <div style={{ fontWeight: 500 }}>
                          <span style={{ color: row.status === 'conflict' ? 'var(--amber)' : 'var(--red)', textTransform: 'uppercase', fontSize: 10, marginRight: 6 }}>{row.status}</span>
                          {row.reason ?? 'Recorded for review'}
                        </div>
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
            <button type="button" className="btn btn-ghost" onClick={onClose}>{message && !parsed.submitRows.length ? 'Close' : 'Cancel'}</button>
            {/* Once an import has run the file is released, so there is nothing left to
                submit and no button to click twice. */}
            {(parsed.submitRows.length > 0 || working) && (
            <button type="button" className="btn btn-primary" disabled={working || !parsed.submitRows.length} onClick={importRows}>
              {working
                ? (progress && progress.total > (importMode === 'append' ? CHUNK_SIZE : UPDATE_CHUNK_SIZE)
                  ? `${importMode === 'append' ? 'Importing' : 'Updating'} ${progress.done.toLocaleString()} of ${progress.total.toLocaleString()}…`
                  : importMode === 'append' ? 'Importing…' : 'Updating…')
                : importMode !== 'append'
                  ? `${IMPORT_MODES.find(m => m.key === importMode)!.label}: check ${parsed.submitRows.length} rows against your prospects`
                : parsed.submitRows.length > parsed.rows.length
                  ? `Import ${parsed.rows.length} rows, flag ${parsed.submitRows.length - parsed.rows.length} for review`
                  : parsed.rows.length ? `Import ${parsed.rows.length} rows` : 'Import'}
            </button>
            )}
        </div>
      </div>
    </div>
  )
}
