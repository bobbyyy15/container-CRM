import React, { useState, useEffect, useMemo, useRef, lazy } from 'react'
import RollingNumber from '../../components/ui/RollingNumber'
import { api } from '../../lib/api'
import { toast, askReason } from '../../lib/notify'
import { Ic, I } from '../../components/ui/icons'
import Btn from '../../components/ui/Button'
import { Badge } from '../../components/ui/primitives'
import ExportMenu from '../../components/ui/ExportMenu'
import type { Screen, BadgeStatus } from '../../app/types'
import AssignPicModal from '../../components/ui/AssignPicModal'
import EmptyTableState from '../../components/ui/EmptyTableState'
import { Skeleton, TableSkeleton } from '../../components/ui/SkeletonLoader'
import RefreshButton from '../../components/ui/RefreshButton'
import { confirmDelete } from '../../lib/deleteRecord'
import { NewWarmLeadDialog, NewProspectDialog, NewInquiryDialog, usePics, type WarmLeadOption } from '../pipeline/PipelineDialogs'
import { usePipelineList } from '../../hooks/usePipelineList'
import { formatCountryAbbr } from '../../lib/places'
import { readDensity, writeDensity } from '../../lib/exporters'
import type { DensityOption } from '../../app/types'
import SegmentPill from '../../components/ui/SegmentPill'
import { buildColumns, VIEW_FIELDS, isEditableField } from './prospectColumns'
import { useCellEdits } from './useCellEdits'
import { useGridSelection } from './useGridSelection'
import CellEditor from './CellEditor'
import { useAppSettings } from '../../hooks/useAppSettings'

/** Another PIC whose records an admin let this user open (GET /leads/pic-access). */
type PicGrant = { pic_id: string; pic_name: string; can_edit: boolean; expires_at: string | null }

const ProspectImportDialog = lazy(() => import('../import/ProspectImportDialog'))
const SheetSyncDialog = lazy(() => import('./SheetSyncDialog'))

const ProspectSheet = ({ mode = 'prospect', onNav, role }: { mode?: 'prospect' | 'warm'; onNav?: (s: Screen) => void; role?: string }) => {
  const isAdmin = role === 'admin'
  // Common removal reasons from System settings, offered as one-click picks.
  const removalReasons = useAppSettings()?.reasons.removal ?? []
  // Admins look across every PIC by default; everyone else sees their own records.
  const [picScope, setPicScope] = useState('all')
  // A sales manager an admin gave access to other PICs can switch to one of them
  // ('' = their own records). Grants cover Prospects and Warm leads only.
  const [viewPic, setViewPic] = useState('')
  const [picAccess, setPicAccess] = useState<{ own: { id: string; name: string } | null; grants: PicGrant[] }>({ own: null, grants: [] })
  useEffect(() => {
    if (isAdmin) return
    let cancelled = false
    api.get('/leads/pic-access')
      .then(res => { if (!cancelled) setPicAccess(res.data.data) })
      .catch(() => { /* no grants: the switcher just stays hidden */ })
    return () => { cancelled = true }
  }, [isAdmin])
  const viewingGrant = picAccess.grants.find(g => g.pic_id === viewPic) ?? null
  // If a grant ends or is removed while it's selected, fall back to their own records.
  useEffect(() => {
    if (viewPic && !viewingGrant) setViewPic('')
  }, [viewPic, viewingGrant])
  const [selected, setSelected] = useState<string[]>([])
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [country, setCountry] = useState('')
  const [industry, setIndustry] = useState('')
  const [status, setStatus] = useState<'active' | 'converted' | 'removed' | 'all'>('active')
  const [missingContactOnly, setMissingContactOnly] = useState(false)
  const [tab, setTab] = useState('Standard View')

  const [revision, setRevision] = useState(0)
  // Rows the user just converted, removed or deleted. They leave the grid at once, instead
  // of staying on screen until the reload that follows (seconds on a large list) lands.
  const [hiddenIds, setHiddenIds] = useState<ReadonlySet<string>>(() => new Set())
  const hideRows = (ids: string[]) => {
    if (ids.length) setHiddenIds(prev => new Set([...prev, ...ids]))
  }
  const [importMode, setImportMode] = useState<'file' | 'paste' | null>(null)
  const [showSheetSync, setShowSheetSync] = useState(false)
  const [showNewWarmLead, setShowNewWarmLead] = useState(false)
  const [showNewProspect, setShowNewProspect] = useState(false)
  const [inquiryWarmLeadId, setInquiryWarmLeadId] = useState<string | null>(null)
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; colField: string; colLabel: string } | null>(null);
  const [showAssignPic, setShowAssignPic] = useState(false)

  // Distinct from Remove, next to it in every row: Remove files the record on the
  // Removed Sheet and suppresses the contact, Delete destroys the row. A Prospect
  // already converted to a Warm Lead is refused server-side.
  const handleDelete = (row: any) => confirmDelete({
    what: mode === 'warm' ? 'Warm Lead' : 'Prospect',
    name: row.company || row.contact || 'This record',
    endpoint: `/leads/${mode === 'warm' ? 'warm-leads' : 'prospects'}/${row.id}`,
    cacheKey: mode === 'warm' ? 'leads:warm-leads' : 'leads:prospects',
    onDeleted: () => {
      hideRows([row.id])
      setSelected(current => current.filter(value => value !== row.id))
      setRevision(v => v + 1)
    },
  })
  const pics = usePics()

  // Search runs on the server, so wait for a pause in typing before asking.
  const [debouncedSearch, setDebouncedSearch] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 250)
    return () => clearTimeout(t)
  }, [search])

  // Country options come back as stored ("US", "USA", "United States"); the dropdown
  // shows one abbreviation per country and filters on all of its spellings.
  const [countryGroups, setCountryGroups] = useState<Map<string, string[]>>(new Map())

  // Every record is reachable: search, filters and counts run on the server across
  // the whole list, and the grid loads further pages as it scrolls.
  const list = usePipelineList({
    endpoint: mode === 'warm' ? 'warm-leads' : 'prospects',
    status: mode === 'prospect' ? status : 'active',
    // Non-admins get their own records, unless they pick a PIC they were granted.
    pic: isAdmin ? picScope : (viewingGrant ? viewingGrant.pic_id : 'all'),
    filters: {
      search: debouncedSearch,
      country: country ? (countryGroups.get(country) ?? [country]).join('|') : '',
      industry,
      category,
      missingContact: mode === 'prospect' && missingContactOnly,
    },
    revision,
  })
  const prospectsData = list.rows

  // Report how a Refresh went once it lands (a slow list used to fail silently).
  const refreshAsked = useRef(false)
  useEffect(() => {
    if (!refreshAsked.current || list.refreshing) return
    refreshAsked.current = false
    if (list.error) toast(`Couldn't refresh: ${list.error}`, 'error')
    else toast(`${label} refreshed`, 'success')
  }, [list.refreshing, list.error])
  const isLoading = list.loading
  // A different filter is loading: the rows on screen belong to the old one.
  const isStale = list.stale
  const listMeta = list.meta
  // Someone else's records: the owner's hand-off and delete actions don't apply, and a
  // view-only grant can't change anything at all.
  const viewingOther = !!viewingGrant
  const readOnly = viewingOther && (listMeta?.access === 'view' || !viewingGrant?.can_edit)

  const { localOverrides, editingCell, setEditingCell, getVal, commitCellEdit } =
    useCellEdits({ mode, rows: prospectsData, onReload: () => setRevision(v => v + 1) })

  const handleConvert = async (id: string) => {
    try {
      await api.post(`/leads/prospects/${id}/convert-to-warm-lead`);
      // The Converted and All filters still list it.
      if (status === 'active' || status === 'removed') hideRows([id])
      setSelected(current => current.filter(value => value !== id))
      setRevision(value => value + 1)
    } catch (e: any) {
      toast(e.response?.data?.error?.message ?? 'Conversion failed.', 'error')
    }
  }

  const handleRemove = async (target: any) => {
    const id = typeof target === 'string' ? target : target.id
    const rowObj = typeof target === 'object' ? target : prospectsData.find(r => r.id === id)
    const companyName = rowObj?.company || ''
    const { confirmed, reason, checked } = await askReason({
      title: 'Remove from active lists',
      message: 'Why should this contact be removed from active CRM lists?',
      confirmLabel: 'Remove',
      danger: true,
      suggestions: removalReasons,
      checkboxLabel: companyName
        ? `Block entire company (${companyName}) and all associated contacts`
        : 'Block entire company and all associated contacts',
    })
    if (!confirmed || !reason) return
    try {
      await api.post(`/leads/${mode === 'prospect' ? 'prospect' : 'warm_lead'}/${id}/remove`, {
        reason,
        blockCompany: checked ?? false,
      })
      toast(checked ? `Entire company ${companyName ? `"${companyName}" ` : ''}blocked. Open inquiries and quotations elsewhere were kept and their owners notified.` : 'Contact removed from active lists', 'success')
      // The Removed and All filters still list it. A company block takes the company's
      // other rows with it.
      if (mode === 'warm' || status === 'active' || status === 'converted') {
        const companyId = rowObj?.companyId
        hideRows(checked && companyId
          ? prospectsData.filter(r => r.companyId === companyId).map(r => r.id)
          : [id])
      }
      setSelected(current => current.filter(value => value !== id))
      setRevision(value => value + 1)
    } catch (e: any) {
      toast(e.response?.data?.error?.message ?? 'Removal failed.', 'error')
    }
  }

  const handleAssignPic = async (picId: string) => {
    const stage = mode === 'prospect' ? 'prospect' : 'warm_lead'
    const results = await Promise.allSettled(
      selected.map(id => api.patch(`/leads/${stage}/${id}/pic`, { picId }))
    )
    const failed = results.filter(r => r.status === 'rejected').length
    setShowAssignPic(false)
    setSelected([])
    setRevision(value => value + 1)
    if (failed > 0) toast(`${failed} of ${selected.length} records could not be reassigned.`, 'error')
  }

  const label = mode === 'prospect' ? 'Prospect clients' : 'Warm leads'
  const desc = mode === 'prospect'
    ? 'Companies identified for outreach who have not yet replied or requested pricing.'
    : 'Prospects who replied, showed interest, or requested a quotation.'

  const facetCountries = listMeta?.facets?.countries
  const nextGroups = useMemo(() => {
    const groups = new Map<string, string[]>()
    for (const raw of facetCountries ?? []) {
      const abbr = formatCountryAbbr(raw) || raw
      groups.set(abbr, [...(groups.get(abbr) ?? []), raw])
    }
    return groups
  }, [facetCountries])
  // Keep the last known options while a filtered page loads (its facets are the same).
  useEffect(() => { if (facetCountries) setCountryGroups(nextGroups) }, [nextGroups, facetCountries])
  const countries = [...countryGroups.keys()].sort()
  const industries = listMeta?.facets?.industries ?? []
  // Another list is a fresh start: nothing on it was hidden by hand.
  useEffect(() => { setHiddenIds(new Set()) }, [mode, status, picScope, viewPic])
  // The server already applied search and filters; these are the rows loaded so far,
  // less the ones just converted, removed or deleted that a reload hasn't dropped yet.
  const filtered = useMemo(
    () => (hiddenIds.size ? prospectsData.filter(r => !hiddenIds.has(r.id)) : prospectsData),
    [prospectsData, hiddenIds],
  )
  const matchingTotal = Math.max(0, (listMeta?.total ?? prospectsData.length) - (prospectsData.length - filtered.length))

  const stats = listMeta?.stats
  const proceed = stats?.proceed ?? 0
  const callElig = stats?.call ?? 0
  const textElig = stats?.text ?? 0
  const emailElig = stats?.email ?? 0
  const missingContact = stats?.missing_contact ?? 0

  // A sales manager only ever sees their own PIC's rows, so the PIC column says nothing
  // to them, and editing it would hand the row away (or orphan it). Admins keep it.
  const COLS = buildColumns(mode).filter(c => isAdmin || c.field !== 'pic')

  const visibleCols = VIEW_FIELDS[tab] ? COLS.filter(c => VIEW_FIELDS[tab]!.includes(c.field)) : COLS
  // Exports hold what the sheet shows: its columns, in its order, under its headers --
  // not the raw records (internal timestamps, true/false flags, status codes).
  // Built when an export is picked, not on every render: a list can hold thousands of rows.
  const exportRows = () =>
    filtered.map(row => Object.fromEntries(visibleCols.map(col => [col.label, getVal(row, col.field)])))
  // Checkbox + row-number column. It grows with the largest row number so 3-,
  // 4- and 5-digit numbers never run under the Company column:
  // 14px inset + 16px checkbox + 8px gap + ~7px per mono digit + 10px clearance.
  const rowNumW = Math.max(52, 48 + String(Math.max(1, matchingTotal)).length * 7)
  // Left offsets for the frozen Company/Contact columns (after the checkbox column).
  const frozenLeft = (ci: number): number | undefined => {
    if (ci === 0 && visibleCols[0]?.field === 'company') return rowNumW
    if (ci === 1 && visibleCols[0]?.field === 'company' && visibleCols[1]?.field === 'contact') return rowNumW + visibleCols[0].w
    return undefined
  }

  // Row density is a personal preference, so it outlives the component. Shared by
  // the Prospect and Warm Lead views, which are the same sheet in two modes.
  const [density, setDensityState] = useState<DensityOption>(() => readDensity())
  const setDensity = (value: DensityOption) => {
    writeDensity(value)
    setDensityState(value)
  }
  const rowHeight = density === 'Compact' ? 30 : density === 'Comfortable' ? 46 : 38

  // Only the rows in view (plus a margin) are in the page. Every row is a few dozen
  // elements with sticky cells, so drawing all loaded rows (300 per page, more as you
  // scroll) froze the browser for seconds whenever the list changed, e.g. on a PIC switch.
  const ROW_H = rowHeight + 1 // cell height + the row's bottom border
  const OVERSCAN = 12
  const wrapRef = useRef<HTMLDivElement>(null)
  const topSpacerRef = useRef<HTMLDivElement>(null)
  const [viewport, setViewport] = useState({ top: 0, height: 900, listTop: 37 })
  const scrollFrame = useRef(0)
  const onGridScroll = (el: HTMLDivElement) => {
    if (scrollFrame.current) return
    scrollFrame.current = requestAnimationFrame(() => {
      scrollFrame.current = 0
      const spacer = topSpacerRef.current
      // Where the first row starts inside the scroll area (below the sticky header).
      const listTop = spacer
        ? spacer.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop
        : viewport.listTop
      setViewport({ top: el.scrollTop, height: el.clientHeight, listTop })
    })
  }
  useEffect(() => () => cancelAnimationFrame(scrollFrame.current), [])
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const observer = new ResizeObserver(() => onGridScroll(el))
    observer.observe(el)
    return () => observer.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // Measure again once rows replace the skeleton or empty state, which sit above them.
  const hasRows = !isStale && filtered.length > 0
  useEffect(() => {
    if (hasRows && wrapRef.current) onGridScroll(wrapRef.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasRows, rowHeight])
  const firstRow = Math.min(filtered.length, Math.max(0, Math.floor((viewport.top - viewport.listTop) / ROW_H) - OVERSCAN))
  const lastRow = Math.min(filtered.length, Math.ceil((viewport.top - viewport.listTop + viewport.height) / ROW_H) + OVERSCAN)

  // Spreadsheet-style selection, keyboard navigation and Ctrl/Cmd+C (see useGridSelection).
  const { anchor, setAnchor, setFocusCell, draggingRef, bounds, inSelection, beginSelect, selectCell } =
    useGridSelection({
      rows: filtered, cols: visibleCols, getVal, editingCell,
      setEditingCell: cell => { if (!cell || !readOnly) setEditingCell(cell) },
    })

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">{label}</h1>
          <div className="page-desc">{desc}</div>
        </div>
        <div className="page-actions">
          <RefreshButton
            cacheKey={mode === 'warm' ? 'leads:warm-leads' : 'leads:prospects'}
            label={label}
            onRefresh={() => { refreshAsked.current = true; setRevision(v => v + 1) }}
            busy={list.refreshing}
          />
          <ExportMenu data={exportRows} filename={mode === 'warm' ? 'warm_leads' : 'prospect_clients'} />
          {mode === 'prospect' && <Btn variant="secondary" sm onClick={() => setImportMode('paste')}><Ic n={I.copy} size={13} /> Paste bulk</Btn>}
          {mode === 'prospect' && <Btn variant="secondary" sm onClick={() => setImportMode('file')}><Ic n={I.upload} size={13} /> Import Excel</Btn>}
          {mode === 'prospect' && <Btn variant="secondary" sm onClick={() => setShowSheetSync(true)}><Ic n={I.sync} size={13} /> Google Sheet</Btn>}
          {mode === 'prospect' && <Btn variant="primary" sm onClick={() => setShowNewProspect(true)}><Ic n={I.plus} size={13} /> New prospect</Btn>}
          {mode === 'warm' && <Btn variant="primary" sm onClick={() => setShowNewWarmLead(true)}><Ic n={I.plus} size={13} /> New warm lead</Btn>}
        </div>
      </div>

      {/* Stats: counts cover the rows in view (search and filters applied). */}
      <div className="stat-strip in-page" aria-label="Counts for the rows in view">
        {[
          { label: 'Records in view', val: matchingTotal, sub: `${proceed.toLocaleString()} marked Proceed` },
          { label: 'Call eligible', val: callElig, sub: 'have a phone number' },
          { label: 'Text eligible', val: textElig, sub: 'can receive texts' },
          { label: 'Email eligible', val: emailElig, sub: 'have an email address' },
        ].map(s => (
          <div key={s.label} className="stat-cell">
            <div className="stat-label">{s.label}</div>
            <div className="stat-value"><RollingNumber value={s.val.toLocaleString()} /></div>
            <div className="stat-sub">{s.sub}</div>
          </div>
        ))}
      </div>

      {/* Toolbar */}
      <div className="toolbar">
        <div className="search-field">
          <Ic n={I.search} size={13} />
          <input placeholder={`Search ${label.toLowerCase()}…`} aria-label={`Search ${label.toLowerCase()}`} value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <select className="sel" value={category} onChange={e => setCategory(e.target.value)}><option value="">All Categories</option><option value="Proceed">Proceed</option></select>
        <select className="sel" value={country} onChange={e => setCountry(e.target.value)}><option value="">All Countries</option>{countries.map(value => <option key={value}>{value}</option>)}</select>
        <select className="sel" value={industry} onChange={e => setIndustry(e.target.value)}><option value="">All Industries</option>{industries.map(value => <option key={value}>{value}</option>)}</select>
        {isAdmin && (
          <select className="sel" value={picScope} onChange={e => setPicScope(e.target.value)} aria-label="PIC">
            <option value="all">All PICs</option>
            {pics.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        )}
        {!isAdmin && picAccess.grants.length > 0 && (
          <select className="sel" value={viewPic} onChange={e => { setViewPic(e.target.value); setSelected([]) }} aria-label="Whose records">
            <option value="">My records{picAccess.own ? ` (${picAccess.own.name})` : ''}</option>
            {picAccess.grants.map(g => (
              <option key={g.pic_id} value={g.pic_id}>{g.pic_name} · {g.can_edit ? 'can edit' : 'view only'}</option>
            ))}
          </select>
        )}
        {readOnly && <span className="status warn" title="An admin gave you view-only access to these records">View only</span>}
        {mode === 'prospect' && (
          <select className="sel" value={status} onChange={e => setStatus(e.target.value as typeof status)}>
            <option value="active">Active Prospects</option>
            <option value="converted">Converted</option>
            <option value="removed">Removed</option>
            <option value="all">All</option>
          </select>
        )}

        {mode === 'prospect' && missingContact > 0 && (
          <button
            type="button"
            className={`filter-chip${missingContactOnly ? ' on' : ''}`}
            aria-pressed={missingContactOnly}
            onClick={() => setMissingContactOnly(value => !value)}
            title="Companies imported without a named contact yet"
          >
            <span className="status warn">{missingContact.toLocaleString()} missing a contact</span>
          </button>
        )}

        <div className="toolbar-right">
          <Btn
            variant="secondary" sm
            onClick={() => {
              const withPhone = filtered.filter(r => r.phone)
              if (!withPhone.length) return toast('No phone numbers in the current view to copy.', 'error')
              navigator.clipboard.writeText(withPhone.map(r => r.phone).join('\n'))
              toast(`Copied ${withPhone.length} phone numbers for RingCentral.`, 'success')
            }}
          >
            <Ic n={I.phone} size={13} /> Copy for RingCentral
          </Btn>
        </div>
      </div>

      {/* Tabs -- each one shows a real subset of columns, see VIEW_FIELDS above */}
      <div className="tabs">
        {Object.keys(VIEW_FIELDS).map(t => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={`tab${tab === t ? ' active' : ''}`} onClick={() => setTab(t)}>{t}</button>
        ))}
      </div>

      {/* Spreadsheet table */}
      <div
        className="table-wrap"
        ref={wrapRef}
        onScroll={e => {
          // Fetch the next page while there is still a screenful of rows left.
          const el = e.currentTarget
          if (list.hasMore && el.scrollTop + el.clientHeight > el.scrollHeight - 800) list.loadMore()
          onGridScroll(el)
        }}
      >
        {contextMenu && (
          <>
            <div style={{ position: 'fixed', inset: 0, zIndex: 999 }} onClick={() => setContextMenu(null)} onContextMenu={(e) => { e.preventDefault(); setContextMenu(null); }} />
            <div style={{ position: 'fixed', top: contextMenu.y, left: contextMenu.x, zIndex: 1000, background: 'var(--ws)', border: '1px solid var(--border)', borderRadius: 8, padding: '4px', boxShadow: '0 8px 24px rgba(0,0,0,0.15)', minWidth: 160 }}>
              <div 
                style={{ padding: '8px 12px', display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', borderRadius: 4, fontSize: 13, color: 'var(--t2)', fontWeight: 500 }}
                onMouseEnter={e => e.currentTarget.style.background = 'var(--s2)'}
                onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                onClick={() => {
                  const dataToCopy = filtered.map(r => getVal(r, contextMenu.colField)).filter(Boolean).join('\n');
                  navigator.clipboard.writeText(dataToCopy);
                  setContextMenu(null);
                  toast(`Copied ${filtered.map(r => getVal(r, contextMenu.colField)).filter(Boolean).length} ${contextMenu.colLabel}s to clipboard.`, 'success');
                }}
              >
                <Ic n={I.copy} size={14} style={{ color: 'var(--brand)' }} />
                Copy Column ({contextMenu.colLabel})
              </div>
            </div>
          </>
        )}
        <div style={{ minWidth: 'max-content' }}>
          {/* Column header row */}
          <div className="grid-head" style={{ display: 'flex', position: 'sticky', top: 0, zIndex: 5 }}>
            {/* Row num + checkbox */}
            <div className="grid-rownum" style={{ width: rowNumW, minWidth: rowNumW, position: 'sticky', left: 0, zIndex: 6 }}>
              <input
                type="checkbox" className="cb" aria-label="Select all rows in view"
                checked={filtered.length > 0 && selected.length === filtered.length}
                ref={el => { if (el) el.indeterminate = selected.length > 0 && selected.length < filtered.length }}
                onChange={e => setSelected(e.target.checked ? filtered.map(r => r.id) : [])}
              />
            </div>
            {visibleCols.map((col, ci) => {
              const isColSelected = !!(bounds && ci >= bounds.c1 && ci <= bounds.c2 && bounds.r1 === 0 && bounds.r2 === filtered.length - 1)
              return (
                <div
                  key={col.key}
                  style={{
                    minWidth: col.w, width: col.w, padding: '0 12px', height: 36,
                    ...(frozenLeft(ci) !== undefined ? { position: 'sticky', left: frozenLeft(ci), zIndex: 6 } : {}),
                    borderRight: '1px solid var(--border-s)', cursor: 'pointer', userSelect: 'none',
                    display: 'flex', alignItems: 'center',
                    // Highlight the header when its whole column is the active selection.
                    // Frozen headers need an opaque fill, or scrolled headers show through.
                    background: isColSelected ? 'var(--brand-bg)' : frozenLeft(ci) !== undefined ? 'var(--s2)' : undefined,
                    // Same divider the frozen body cells draw after Contact.
                    boxShadow: ci === 1 && frozenLeft(1) !== undefined ? '1px 0 0 var(--border)' : undefined,
                  }}
                  title={`Click or drag to select ${col.label} · Ctrl+C to copy`}
                  onMouseDown={(e) => {
                    if (e.button !== 0) return
                    if (!filtered.length) return
                    draggingRef.current = true
                    if (e.shiftKey && anchor) {
                      setFocusCell({ r: filtered.length - 1, c: ci })
                    } else {
                      setAnchor({ r: 0, c: ci })
                      setFocusCell({ r: filtered.length - 1, c: ci })
                    }
                  }}
                  onMouseEnter={() => {
                    if (draggingRef.current && anchor) {
                      setFocusCell({ r: filtered.length - 1, c: ci })
                    }
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setContextMenu({ x: e.clientX, y: e.clientY, colField: col.field, colLabel: col.label });
                  }}
                >
                  <div>
                    <span className="col-header-letter">{col.key}</span>
                    <span className="grid-head-label">{col.label}</span>
                  </div>
                </div>
              )
            })}
            <div style={{ minWidth: 200, width: 200, padding: '0 12px', display: 'flex', alignItems: 'center' }}>
              <span className="grid-head-label">Actions</span>
            </div>
          </div>

          {/* Data rows */}
          {(isLoading && filtered.length === 0) || isStale ? (
            <TableSkeleton rows={10} cols={visibleCols.length + 1} asTable={false} columnWidths={[rowNumW, ...visibleCols.map(c => c.w)]} />
          ) : filtered.length === 0 ? (
            <EmptyTableState
              icon={mode === 'warm' ? I.lead : I.prospect}
              title={mode === 'warm' ? 'No warm leads found' : 'No prospect clients found'}
              subtitle={search || category || country || industry || status !== 'active' || missingContactOnly
                ? 'No records match your filters. Try clearing your search or filters.'
                : `No ${mode === 'warm' ? 'warm leads' : 'prospect clients'} in the system yet.`}
              actionLabel={mode === 'warm' ? 'New Warm Lead' : 'New Prospect'}
              onAction={() => mode === 'warm' ? setShowNewWarmLead(true) : setShowNewProspect(true)}
            />
          ) : null}
          {!isStale && <div ref={topSpacerRef} style={{ height: firstRow * ROW_H }} aria-hidden="true" />}
          {!isStale && filtered.slice(firstRow, lastRow).map((row, i) => {
            const ri = firstRow + i
            const isRemoved = row.cat === 'Removed'
            const isSel = selected.includes(row.id)
            return (
              <div
                key={row.id}
                className={`grid-row${isSel ? ' selected' : ''}${isRemoved ? ' removed' : ''}`}
                style={{ display: 'flex' }}
              >
                {/* Checkbox + row num */}
                <div className="grid-rownum" style={{ width: rowNumW, minWidth: rowNumW, position: 'sticky', left: 0, zIndex: 4 }}>
                  <input
                    type="checkbox"
                    className="cb"
                    aria-label={`Select ${row.company || 'row ' + (ri + 1)}`}
                    checked={isSel}
                    onChange={() => setSelected(current => current.includes(row.id) ? current.filter(id => id !== row.id) : [...current, row.id])}
                    onClick={e => e.stopPropagation()}
                  />
                  {/* Row number selects the whole row's cells, mirroring the header
                      selecting a whole column. */}
                  <span
                    style={{
                      fontSize: 11,
                      color: bounds && ri >= bounds.r1 && ri <= bounds.r2 && bounds.c1 === 0 && bounds.c2 === visibleCols.length - 1 ? 'var(--brand)' : 'var(--t4)',
                      fontWeight: bounds && ri >= bounds.r1 && ri <= bounds.r2 && bounds.c1 === 0 && bounds.c2 === visibleCols.length - 1 ? 700 : 400,
                      fontFamily: 'var(--mono)',
                      cursor: 'pointer',
                      userSelect: 'none'
                    }}
                    title="Click or drag to select this row · Ctrl+C to copy"
                    onMouseDown={(e) => {
                      if (e.button !== 0) return
                      e.stopPropagation()
                      draggingRef.current = true
                      if (e.shiftKey && anchor) {
                        setFocusCell({ r: ri, c: visibleCols.length - 1 })
                      } else {
                        setAnchor({ r: ri, c: 0 })
                        setFocusCell({ r: ri, c: visibleCols.length - 1 })
                      }
                    }}
                    onMouseEnter={() => {
                      if (draggingRef.current && anchor) {
                        setFocusCell({ r: ri, c: visibleCols.length - 1 })
                      }
                    }}
                  >{ri + 1}</span>
                </div>
                {visibleCols.map((col, ci) => {
                  const val = getVal(row, col.field)
                  const picked = inSelection(ri, ci)
                  const isEditing = editingCell && editingCell.r === ri && editingCell.c === ci
                  const isEditable = isEditableField(col.field)

                  const cellCountry = localOverrides[row.id]?.country || (row as any)?.country || ''
                  const cellState = localOverrides[row.id]?.state || (row as any)?.state || ''

                  return (
                    <div
                      key={col.key}
                      onMouseDown={event => {
                        if (isEditing) return
                        if (event.button !== 0) return
                        event.preventDefault()
                        beginSelect(ri, ci, event.shiftKey)
                      }}
                      onMouseEnter={() => {
                        if (draggingRef.current && anchor && !isEditing) setFocusCell({ r: ri, c: ci })
                      }}
                      onDoubleClick={event => {
                        event.stopPropagation()
                        if (!isEditable || readOnly) return
                        setEditingCell({
                          r: ri,
                          c: ci,
                          rowId: row.id,
                          field: col.field,
                          value: String(val || ''),
                          originalValue: String(val || ''),
                        })
                      }}
                      style={{
                        minWidth: col.w, width: col.w, padding: isEditing ? 0 : '0 12px', height: rowHeight,
                        display: 'flex', alignItems: 'center', overflow: isEditing ? 'visible' : 'hidden',
                        cursor: isEditing ? 'text' : isEditable ? 'cell' : 'default', userSelect: isEditing ? 'auto' : 'none',
                        position: frozenLeft(ci) !== undefined ? 'sticky' : 'relative',
                        left: frozenLeft(ci),
                        zIndex: frozenLeft(ci) !== undefined ? 3 : picked ? 2 : undefined,
                        background: picked ? 'var(--brand-bg)' : frozenLeft(ci) !== undefined ? 'inherit' : undefined,
                        boxShadow: ci === 1 && frozenLeft(1) !== undefined ? '1px 0 0 var(--border)' : undefined,
                        // Outline the block edges so a range reads as one selection.
                        borderRight: picked && bounds && ci === bounds.c2 ? '1px solid var(--brand)' : '1px solid var(--border-s)',
                        borderLeft: picked && bounds && ci === bounds.c1 ? '1px solid var(--brand)' : undefined,
                        borderTop: picked && bounds && ri === bounds.r1 ? '1px solid var(--brand)' : undefined,
                        borderBottom: picked && bounds && ri === bounds.r2 ? '1px solid var(--brand)' : undefined,
                      }}
                      title={isEditable ? 'Double-click or press Enter to edit' : undefined}
                    >
                      {isEditing ? (
                        <CellEditor
                          field={col.field}
                          value={editingCell.value}
                          onChange={value => setEditingCell({ ...editingCell, value })}
                          commit={(value = editingCell.value) => commitCellEdit(row.id, col.field, value, editingCell.originalValue)}
                          cancel={() => setEditingCell(null)}
                          pics={pics}
                          country={cellCountry}
                          state={cellState}
                          onEnter={() => { if (ri < filtered.length - 1) selectCell(ri + 1, ci) }}
                          onTab={backwards => {
                            const nextCi = backwards ? Math.max(0, ci - 1) : Math.min(visibleCols.length - 1, ci + 1)
                            selectCell(ri, nextCi)
                            const nextCol = visibleCols[nextCi]
                            if (nextCol && isEditableField(nextCol.field) && !readOnly) {
                              setEditingCell({
                                r: ri,
                                c: nextCi,
                                rowId: row.id,
                                field: nextCol.field,
                                value: String(getVal(row, nextCol.field) || ''),
                                originalValue: String(getVal(row, nextCol.field) || ''),
                              })
                            }
                          }}
                        />
                      ) : col.field === 'contact' && row.contactMissing ? (
                        <span className="status warn">No contact yet</span>
                      ) : col.badge && val ? (
                        <Badge status={val as BadgeStatus} />
                      ) : col.mono ? (
                        <span className="mono truncate" style={{ fontSize: 12.5, color: 'var(--t2)' }}>{val || <span className="nil">—</span>}</span>
                      ) : (
                        <span className="truncate" style={{ fontSize: 13, color: col.field === 'company' ? 'var(--t1)' : 'var(--t2)', fontWeight: col.field === 'company' ? 500 : 400 }}>
                          {val || <span className="nil">—</span>}
                        </span>
                      )}
                    </div>
                  )
                })}
                <div className="grid-actions" style={{ minWidth: 200, width: 200 }}>
                  {!readOnly && (mode === 'prospect'
                    ? <Btn variant="ghost" sm onClick={(e) => { e.stopPropagation(); handleConvert(row.id); }}>To warm lead</Btn>
                    : <Btn variant="ghost" sm onClick={(e) => { e.stopPropagation(); setInquiryWarmLeadId(row.id); }}>Inquiry</Btn>
                  )}
                  {!readOnly && <Btn variant="ghost" sm onClick={(e) => { e.stopPropagation(); handleRemove(row); }}>Remove</Btn>}
                  {/* Deleting stays with the owner and admins, even with edit access. */}
                  {!viewingOther && (
                    <Btn variant="ghost" sm className="icon-danger" title="Permanently delete this record" ariaLabel={`Delete ${row.company || 'record'} permanently`} onClick={(e) => { e.stopPropagation(); handleDelete(row); }}>
                      <Ic n={I.removed} size={13} />
                    </Btn>
                  )}
                </div>
              </div>
            )
          })}
          {!isStale && lastRow < filtered.length && <div style={{ height: (filtered.length - lastRow) * ROW_H }} aria-hidden="true" />}
          {!isStale && list.loadingMore && (
            <div className="grid-more" role="status">Loading more…</div>
          )}
        </div>
      </div>

      {/* Footer */}
      <div className="grid-foot">
        <span>
          {isStale
            ? <Skeleton width={120} height={10} style={{ display: 'inline-block', verticalAlign: 'middle' }} />
            : matchingTotal === (listMeta?.scope_total ?? matchingTotal)
              ? `${matchingTotal.toLocaleString()} records`
              : `${matchingTotal.toLocaleString()} of ${(listMeta?.scope_total ?? 0).toLocaleString()} records match`}
          {!isStale && filtered.length < matchingTotal && ` · ${filtered.length.toLocaleString()} loaded, scroll for more`}
          {bounds && (
            <span style={{ marginLeft: 10, color: 'var(--t1)', fontWeight: 500 }}>
              · {bounds.r2 - bounds.r1 + 1} × {bounds.c2 - bounds.c1 + 1} selected — Ctrl+C to copy
            </span>
          )}
        </span>
        <div className="segmented" role="group" aria-label="Row density">
          <SegmentPill />
          {(['Compact', 'Standard', 'Comfortable'] as const).map(d => (
            <button
              key={d} type="button" className={density === d ? 'on' : ''}
              aria-pressed={density === d}
              onClick={() => setDensity(d)}
            >
              {d}
            </button>
          ))}
        </div>
      </div>
      {selected.length > 0 && (
        <div className="bulk-bar" role="toolbar" aria-label="Actions for selected rows">
          <span className="bulk-count">{selected.length.toLocaleString()} selected</span>
          <button type="button" aria-label="Copy phone numbers" onClick={() => {
            const phones = filtered.filter(r => selected.includes(r.id) && r.phone).map(r => r.phone)
            if (!phones.length) return toast('None of the selected rows has a phone number.', 'error')
            navigator.clipboard.writeText(phones.join('\n'))
            toast(`Copied ${phones.length} phone numbers for RingCentral.`, 'success')
          }}><Ic n={I.phone} size={14} /><span className="bb-label">Copy numbers</span></button>
          {!viewingOther && <button type="button" aria-label="Assign PIC" onClick={() => setShowAssignPic(true)}><Ic n={I.customer} size={14} /><span className="bb-label">Assign PIC</span></button>}
          {readOnly ? null : mode === 'prospect'
            ? <button type="button" aria-label="Move to warm leads" onClick={() => Promise.all(selected.map(handleConvert))}><Ic n={I.lead} size={14} /><span className="bb-label">Move to warm leads</span></button>
            : <button type="button" aria-label="Create inquiry" onClick={() => setInquiryWarmLeadId(selected[0])}><Ic n={I.inquiry} size={14} /><span className="bb-label">Create inquiry</span></button>}
          <button type="button" className="bulk-close" aria-label="Clear selection" onClick={() => setSelected([])}><Ic n={I.x} size={14} /></button>
        </div>
      )}
      {showSheetSync && (
        <SheetSyncDialog onClose={() => setShowSheetSync(false)} onSynced={() => setRevision(value => value + 1)} />
      )}
      {importMode && (
        <ProspectImportDialog
          key={importMode}
          open
          initialMode={importMode}
          onClose={() => setImportMode(null)}
          onImported={() => setRevision(value => value + 1)}
        />
      )}
      {showNewWarmLead && (
        <NewWarmLeadDialog
          isAdmin={isAdmin}
          onClose={() => setShowNewWarmLead(false)}
          onSaved={() => setRevision(value => value + 1)}
        />
      )}
      {showNewProspect && (
        <NewProspectDialog
          isAdmin={isAdmin}
          onClose={() => setShowNewProspect(false)}
          onSaved={() => setRevision(value => value + 1)}
        />
      )}
      {inquiryWarmLeadId && (
        <NewInquiryDialog
          isAdmin={isAdmin}
          warmLeads={prospectsData as WarmLeadOption[]}
          initialId={inquiryWarmLeadId}
          onClose={() => setInquiryWarmLeadId(null)}
          onSaved={() => { setSelected([]); setRevision(value => value + 1) }}
        />
      )}
      {showAssignPic && (
        <AssignPicModal
          count={selected.length}
          onClose={() => setShowAssignPic(false)}
          onAssign={handleAssignPic}
        />
      )}

    </div>
  )
}

// ─── Inquiry List ─────────────────────────────────────────────────────────────

export default ProspectSheet
