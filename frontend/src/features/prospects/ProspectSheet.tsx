import React, { useState, useEffect, useRef, lazy, Suspense } from 'react'
import { api } from '../../lib/api'
import { toast, askConfirm, askReason } from '../../lib/notify'
import { Ic, I } from '../../components/ui/icons'
import Btn from '../../components/ui/Button'
import { Badge } from '../../components/ui/primitives'
import ExportMenu from '../../components/ui/ExportMenu'
import RecordDetailModal from '../../components/ui/RecordDetailModal'
import type { Screen, BadgeStatus } from '../../app/types'
import AssignPicModal from '../../components/ui/AssignPicModal'
import EmptyTableState from '../../components/ui/EmptyTableState'
import { Skeleton, TableSkeleton } from '../../components/ui/SkeletonLoader'
import RefreshButton from '../../components/ui/RefreshButton'
import { confirmDelete } from '../../lib/deleteRecord'
const ProspectImportDialog = lazy(() => import('../import/ProspectImportDialog'))
import { NewWarmLeadDialog, NewProspectDialog, NewInquiryDialog, usePics, type WarmLeadOption } from '../pipeline/PipelineDialogs'
import { mapPipelineRow } from '../../hooks/mapPipelineRow'
import { useProspects } from '../../hooks/useProspects'
import { useWarmLeads } from '../../hooks/useWarmLeads'
import { exportToCSV, readDensity, writeDensity } from '../../lib/exporters'
import { formatPhoneNumber, formatPhoneAsYouType, hasAtSymbol } from '../../lib/formatters'
import SuggestInput from '../../components/ui/SuggestInput'
import {
  COUNTRY_OPTIONS,
  STATE_PROVINCE_OPTIONS,
  COMMON_CITIES,
  formatCountryAbbr,
  formatStateAbbr,
  formatCityTitleCase,
  getStatesForCountry,
  getCountryForState,
  getCitiesForState,
  getCitiesForCountry,
  lookupCity,
  getCountrySuggestOptions,
  getStateSuggestOptions,
  getCitySuggestOptions,
} from '../../lib/places'
import type { DensityOption } from '../../app/types'
import SegmentPill from '../../components/ui/SegmentPill'

const ProspectSheet = ({ mode = 'prospect', onNav, role }: { mode?: 'prospect' | 'warm'; onNav?: (s: Screen) => void; role?: string }) => {
  const isAdmin = role === 'admin'
  // Admins look across every PIC by default; everyone else sees their own records.
  const [picScope, setPicScope] = useState('all')
  const [selected, setSelected] = useState<string[]>([])
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [country, setCountry] = useState('')
  const [industry, setIndustry] = useState('')
  const [status, setStatus] = useState<'active' | 'converted' | 'removed' | 'all'>('active')
  const [missingContactOnly, setMissingContactOnly] = useState(false)
  const [tab, setTab] = useState('Standard View')

  const [revision, setRevision] = useState(0)
  const [importMode, setImportMode] = useState<'file' | 'paste' | null>(null)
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
    onDeleted: () => setRevision(v => v + 1),
  })
  const pics = usePics()

  const [localOverrides, setLocalOverrides] = useState<Record<string, Record<string, any>>>({})
  const [editingCell, setEditingCell] = useState<{
    r: number;
    c: number;
    rowId: string;
    field: string;
    value: string;
    originalValue: string;
    isCustom?: boolean;
  } | null>(null)

  const scopeParam = isAdmin ? picScope : undefined
  const _prospectsData = useProspects(revision, mode === 'prospect' ? status : 'active', mode === 'prospect', scopeParam)
  const _warmData = useWarmLeads(revision, mode === 'warm', scopeParam)
  const prospectsData = mode === 'warm' ? _warmData : _prospectsData
  const isLoading = mode === 'warm' ? _warmData.loading : _prospectsData.loading
  // A different status or PIC scope is loading: the rows on screen belong to the old one.
  const isStale = !!(mode === 'warm' ? _warmData.stale : _prospectsData.stale)
  const listMeta = mode === 'warm' ? _warmData.meta : _prospectsData.meta

  const commitCellEdit = async (rowId: string, field: string, newValue: string, oldValue: string) => {
    setEditingCell(null);
    let finalValue = newValue.trim();

    if (field === 'phone' || field === 'phone2') {
      finalValue = formatPhoneNumber(finalValue);
    } else if (field === 'emailAddr' || field === 'email2') {
      if (finalValue && !hasAtSymbol(finalValue)) {
        toast('Email must contain an "@"', 'error');
        return;
      }
    } else if (field === 'country') {
      finalValue = formatCountryAbbr(finalValue);
    } else if (field === 'state') {
      finalValue = formatStateAbbr(finalValue);
    } else if (field === 'city') {
      finalValue = formatCityTitleCase(finalValue);
    }

    if (finalValue === oldValue) return;

    const newOverrides: Record<string, string> = { [field]: finalValue };
    let autoFilledState: string | undefined;
    let autoFilledCountry: string | undefined;

    if (field === 'city' && finalValue) {
      const currentRow = prospectsData.find(r => r.id === rowId);
      const currentState = localOverrides[rowId]?.state || (currentRow as any)?.state || '';
      const currentCountry = localOverrides[rowId]?.country || (currentRow as any)?.country || '';
      const match = lookupCity(finalValue, currentState);
      if (match) {
        if (!currentState || currentState !== match.state) {
          autoFilledState = match.state;
          newOverrides['state'] = match.state;
        }
        if (!currentCountry || currentCountry !== match.country) {
          autoFilledCountry = match.country;
          newOverrides['country'] = match.country;
        }
      }
    } else if (field === 'state' && finalValue) {
      const inferred = getCountryForState(finalValue);
      const currentRow = prospectsData.find(r => r.id === rowId);
      const currentCountry = localOverrides[rowId]?.country || (currentRow as any)?.country || '';
      if (inferred && (!currentCountry || currentCountry !== inferred)) {
        autoFilledCountry = inferred;
        newOverrides['country'] = inferred;
      }
    }

    setLocalOverrides(prev => ({
      ...prev,
      [rowId]: { ...(prev[rowId] || {}), ...newOverrides },
    }));

    const stage = mode === 'prospect' ? 'prospect' : 'warm_lead';
    try {
      await api.patch(`/leads/${stage}/${rowId}/cell`, {
        field,
        value: finalValue,
      });
      if (autoFilledState) {
        await api.patch(`/leads/${stage}/${rowId}/cell`, {
          field: 'state',
          value: autoFilledState,
        }).catch(() => {});
      }
      if (autoFilledCountry) {
        await api.patch(`/leads/${stage}/${rowId}/cell`, {
          field: 'country',
          value: autoFilledCountry,
        }).catch(() => {});
      }
      toast('Saved', 'success');
    } catch (err: any) {
      toast(err.response?.data?.error?.message ?? 'Failed to update cell', 'error');
      setLocalOverrides(prev => {
        const next = { ...prev };
        if (next[rowId]) {
          delete next[rowId][field];
          if (autoFilledState) delete next[rowId]['state'];
          if (autoFilledCountry) delete next[rowId]['country'];
        }
        return next;
      });
      setRevision(v => v + 1);
    }
  };

  const handleConvert = async (id: string) => {
    try {
      await api.post(`/leads/prospects/${id}/convert-to-warm-lead`);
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
      toast(checked ? `Entire company ${companyName ? `"${companyName}" ` : ''}& all contacts removed and blocked` : 'Contact removed from active lists', 'success')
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

  const countries = [...new Set(prospectsData.map(r => r.country).filter(Boolean))].sort() as string[]
  const industries = [...new Set(prospectsData.map(r => r.industry).filter(Boolean))].sort() as string[]
  const filtered = prospectsData.filter(r => {
    const term = search.trim().toLowerCase()
    const matchesSearch = !term || [r.company, r.city, r.contact, r.emailAddr, r.phone]
      .some(value => String(value || '').toLowerCase().includes(term))
    return matchesSearch
      && (!category || r.cat === category)
      && (!country || r.country === country)
      && (!industry || r.industry === industry)
      && (!missingContactOnly || r.contactMissing)
  })

  const proceed = filtered.filter(r => r.cat === 'Proceed').length
  const callElig = filtered.filter(r => r.cat === 'Proceed' && (r.sms === 'Call/Text' || r.sms === 'Calls Only')).length
  const textElig = filtered.filter(r => r.cat === 'Proceed' && (r.sms === 'Call/Text' || r.sms === 'Text Only')).length
  const emailElig = filtered.filter(r => r.cat === 'Proceed' && r.emailAddr).length
  const missingContact = prospectsData.filter(r => r.contactMissing).length

  const COLS = [
    // Company and Contact lead every view and stay frozen while the grid scrolls sideways.
    { key: 'K', label: 'Company', field: 'company', w: 210 },
    { key: 'L', label: 'Contact', field: 'contact', w: 160 },
    { key: 'A', label: 'Date Added', field: 'added', w: 108 },
    { key: 'B', label: 'PIC', field: 'pic', w: 70 },
    ...(mode === 'warm' ? [{ key: 'B2', label: 'Entry Path', field: 'entryPath', w: 112 }] : []),
    { key: 'C', label: 'Category', field: 'cat', w: 90, badge: true },
    { key: 'D', label: 'SMS Deliv.', field: 'sms', w: 100, badge: true },
    { key: 'E', label: 'Email Deliv.', field: 'email', w: 148, badge: true },
    { key: 'F', label: 'Industry', field: 'industry', w: 110 },
    { key: 'G', label: 'Territory', field: 'territory', w: 110 },
    { key: 'H', label: 'Country', field: 'country', w: 120 },
    { key: 'I', label: 'State/Province', field: 'state', w: 120 },
    { key: 'J', label: 'City', field: 'city', w: 108 },
    { key: 'M', label: 'Direct Line', field: 'phone', w: 148, mono: true },
    { key: 'N', label: 'Phone 2', field: 'phone2', w: 140, mono: true },
    { key: 'O', label: 'Email — Active', field: 'emailAddr', w: 200, mono: true },
    { key: 'P', label: 'Email 2', field: 'email2', w: 180, mono: true },
    { key: 'Q', label: 'Address', field: 'address', w: 260 },
  ]

  const getVal = (row: ReturnType<typeof mapPipelineRow>, field: string): string => {
    if (localOverrides[row.id]?.[field] !== undefined) return localOverrides[row.id][field];
    return (row as any)[field] || '';
  }

  // Each tab is a real column subset of COLS rather than a decorative label --
  // null means "show everything."
  const VIEW_FIELDS: Record<string, string[] | null> = {
    'Standard View':  null,
    'Address Prep':   ['company', 'contact', 'country', 'state', 'city', 'address', 'phone'],
    'Compact Outreach': ['company', 'contact', 'pic', 'cat', 'phone', 'emailAddr'],
  }
  const visibleCols = VIEW_FIELDS[tab] ? COLS.filter(c => VIEW_FIELDS[tab]!.includes(c.field)) : COLS
  // Checkbox + row-number column. It grows with the largest row number so 3-,
  // 4- and 5-digit numbers never run under the Company column:
  // 14px inset + 16px checkbox + 8px gap + ~7px per mono digit + 10px clearance.
  const rowNumW = Math.max(52, 48 + String(Math.max(1, filtered.length)).length * 7)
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

  // ── Spreadsheet-style cell selection & keyboard navigation ─────────────────
  type CellRef = { r: number; c: number }
  const [anchor, setAnchor] = useState<CellRef | null>(null)
  const [focusCell, setFocusCell] = useState<CellRef | null>(null)
  const draggingRef = useRef(false)

  const bounds = anchor && focusCell
    ? {
        r1: Math.min(anchor.r, focusCell.r), r2: Math.max(anchor.r, focusCell.r),
        c1: Math.min(anchor.c, focusCell.c), c2: Math.max(anchor.c, focusCell.c),
      }
    : null

  const inSelection = (r: number, c: number) =>
    !!bounds && r >= bounds.r1 && r <= bounds.r2 && c >= bounds.c1 && c <= bounds.c2

  const beginSelect = (r: number, c: number, extend: boolean) => {
    draggingRef.current = true
    if (extend && anchor) setFocusCell({ r, c })
    else { setAnchor({ r, c }); setFocusCell({ r, c }) }
  }

  useEffect(() => {
    const stop = () => { draggingRef.current = false }
    window.addEventListener('mouseup', stop)
    return () => window.removeEventListener('mouseup', stop)
  }, [])

  // Keyboard navigation & activation for spreadsheet grid
  useEffect(() => {
    if (!bounds || editingCell) return
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return

      if (event.key === 'Escape') {
        event.preventDefault()
        setAnchor(null)
        setFocusCell(null)
      } else if (event.key === 'Enter' || event.key === 'F2') {
        if (bounds.r1 === bounds.r2 && bounds.c1 === bounds.c2) {
          const row = filtered[bounds.r1]
          const col = visibleCols[bounds.c1]
          if (row && col && !['added', 'entryPath'].includes(col.field)) {
            event.preventDefault()
            const val = getVal(row, col.field)
            setEditingCell({
              r: bounds.r1,
              c: bounds.c1,
              rowId: row.id,
              field: col.field,
              value: String(val || ''),
              originalValue: String(val || ''),
            })
          }
        }
      } else if (event.key === 'ArrowDown') {
        event.preventDefault()
        if (event.shiftKey) {
          const currR = focusCell?.r ?? bounds.r2
          const nextR = Math.min(filtered.length - 1, currR + 1)
          setFocusCell(prev => prev ? { ...prev, r: nextR } : { r: nextR, c: bounds.c1 })
        } else {
          const currR = focusCell?.r ?? bounds.r2
          const currC = focusCell?.c ?? bounds.c1
          const nextR = Math.min(filtered.length - 1, currR + 1)
          setAnchor({ r: nextR, c: currC })
          setFocusCell({ r: nextR, c: currC })
        }
      } else if (event.key === 'ArrowUp') {
        event.preventDefault()
        if (event.shiftKey) {
          const currR = focusCell?.r ?? bounds.r1
          const nextR = Math.max(0, currR - 1)
          setFocusCell(prev => prev ? { ...prev, r: nextR } : { r: nextR, c: bounds.c1 })
        } else {
          const currR = focusCell?.r ?? bounds.r1
          const currC = focusCell?.c ?? bounds.c1
          const nextR = Math.max(0, currR - 1)
          setAnchor({ r: nextR, c: currC })
          setFocusCell({ r: nextR, c: currC })
        }
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        if (event.shiftKey) {
          const currC = focusCell?.c ?? bounds.c2
          const nextC = Math.min(visibleCols.length - 1, currC + 1)
          setFocusCell(prev => prev ? { ...prev, c: nextC } : { r: bounds.r1, c: nextC })
        } else {
          const currR = focusCell?.r ?? bounds.r1
          const currC = focusCell?.c ?? bounds.c2
          const nextC = Math.min(visibleCols.length - 1, currC + 1)
          setAnchor({ r: currR, c: nextC })
          setFocusCell({ r: currR, c: nextC })
        }
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault()
        if (event.shiftKey) {
          const currC = focusCell?.c ?? bounds.c1
          const nextC = Math.max(0, currC - 1)
          setFocusCell(prev => prev ? { ...prev, c: nextC } : { r: bounds.r1, c: nextC })
        } else {
          const currR = focusCell?.r ?? bounds.r1
          const currC = focusCell?.c ?? bounds.c1
          const nextC = Math.max(0, currC - 1)
          setAnchor({ r: currR, c: nextC })
          setFocusCell({ r: currR, c: nextC })
        }
      } else if (event.key === 'Tab') {
        event.preventDefault()
        const currR = focusCell?.r ?? bounds.r1
        const currC = focusCell?.c ?? bounds.c1
        if (event.shiftKey) {
          if (currC > 0) {
            setAnchor({ r: currR, c: currC - 1 })
            setFocusCell({ r: currR, c: currC - 1 })
          } else if (currR > 0) {
            setAnchor({ r: currR - 1, c: visibleCols.length - 1 })
            setFocusCell({ r: currR - 1, c: visibleCols.length - 1 })
          }
        } else {
          if (currC < visibleCols.length - 1) {
            setAnchor({ r: currR, c: currC + 1 })
            setFocusCell({ r: currR, c: currC + 1 })
          } else if (currR < filtered.length - 1) {
            setAnchor({ r: currR + 1, c: 0 })
            setFocusCell({ r: currR + 1, c: 0 })
          }
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [bounds, anchor, focusCell, editingCell, filtered, visibleCols, localOverrides])

  // Ctrl/Cmd+C over the grid copies the selected block, not the whole page.
  useEffect(() => {
    if (!bounds) return
    const onCopy = (event: KeyboardEvent) => {
      if (!(event.key === 'c' && (event.ctrlKey || event.metaKey))) return
      const target = event.target as HTMLElement | null
      // Don't hijack copying out of an input the user is editing.
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return

      const rows = filtered.slice(bounds.r1, bounds.r2 + 1)
      const cols = visibleCols.slice(bounds.c1, bounds.c2 + 1)
      const tsv = rows.map(row => cols.map(col => getVal(row, col.field)).join('\t')).join('\n')
      if (!tsv) return
      event.preventDefault()
      navigator.clipboard.writeText(tsv).then(() => {
        const cellCount = rows.length * cols.length
        toast(`Copied ${cellCount} cell${cellCount === 1 ? '' : 's'}.`, 'success')
      }).catch(() => toast('Could not copy to the clipboard.', 'error'))
    }
    window.addEventListener('keydown', onCopy)
    return () => window.removeEventListener('keydown', onCopy)
  }, [bounds, filtered, visibleCols, localOverrides])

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
            onRefresh={() => setRevision(v => v + 1)}
          />
          <ExportMenu data={filtered} filename="pipeline_data" />
          {mode === 'prospect' && <Btn variant="secondary" sm onClick={() => setImportMode('paste')}><Ic n={I.copy} size={13} /> Paste bulk</Btn>}
          {mode === 'prospect' && <Btn variant="secondary" sm onClick={() => setImportMode('file')}><Ic n={I.upload} size={13} /> Import Excel</Btn>}
          {mode === 'prospect' && <Btn variant="primary" sm onClick={() => setShowNewProspect(true)}><Ic n={I.plus} size={13} /> New prospect</Btn>}
          {mode === 'warm' && <Btn variant="primary" sm onClick={() => setShowNewWarmLead(true)}><Ic n={I.plus} size={13} /> New warm lead</Btn>}
        </div>
      </div>

      {/* Stats: counts cover the rows in view (search and filters applied). */}
      <div className="stat-strip in-page" aria-label="Counts for the rows in view">
        {[
          { label: 'Records in view', val: filtered.length, sub: `${proceed.toLocaleString()} marked Proceed` },
          { label: 'Call eligible', val: callElig, sub: 'have a phone number' },
          { label: 'Text eligible', val: textElig, sub: 'can receive texts' },
          { label: 'Email eligible', val: emailElig, sub: 'have an email address' },
        ].map(s => (
          <div key={s.label} className="stat-cell">
            <div className="stat-label">{s.label}</div>
            <div className="stat-value">{isStale ? <Skeleton width={56} height={20} style={{ display: 'inline-block', verticalAlign: 'middle' }} /> : s.val.toLocaleString()}</div>
            <div className="stat-sub">{isStale ? <Skeleton width={110} height={10} style={{ display: 'inline-block', verticalAlign: 'middle' }} /> : s.sub}</div>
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

      {/* The API returns at most the newest ~1,000 records per request, and search and
          filters run on what was returned. Say so when the list was cut off, instead of
          letting a partial list pass for the whole thing. */}
      {listMeta?.truncated && (
        <div role="status" className="notice">
          Showing the newest {prospectsData.length.toLocaleString()} of {(listMeta.scope_total ?? prospectsData.length).toLocaleString()} {label}. Search and filters only cover these rows{isAdmin && picScope === 'all' ? ' — pick a PIC to narrow the list' : ''}.
        </div>
      )}

      {/* Tabs -- each one shows a real subset of columns, see VIEW_FIELDS above */}
      <div className="tabs">
        {Object.keys(VIEW_FIELDS).map(t => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={`tab${tab === t ? ' active' : ''}`} onClick={() => setTab(t)}>{t}</button>
        ))}
      </div>

      {/* Spreadsheet table */}
      <div className="table-wrap">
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
          {!isStale && filtered.map((row, ri) => {
            const isRemoved = row.cat === 'Removed'
            const isSel = selected.includes(row.id)
            return (
              <div
                key={row.id}
                className={`grid-row${isSel ? ' selected' : ''}${isRemoved ? ' removed' : ''}`}
                style={{ display: 'flex' }}
              >
                {/* Checkbox + row num */}
                <div className="grid-rownum" style={{ width: rowNumW, minWidth: rowNumW, position: 'sticky', left: 0, zIndex: 1 }}>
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
                  const isEditable = !['added', 'entryPath'].includes(col.field)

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
                        if (!isEditable) return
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
                        <div
                          style={{
                            position: 'absolute',
                            inset: 0,
                            zIndex: 20,
                            background: 'var(--ws, #ffffff)',
                            display: 'flex',
                            alignItems: 'center',
                            boxShadow: '0 0 0 2px var(--brand, #315EF6)',
                          }}
                          onClick={e => e.stopPropagation()}
                          onMouseDown={e => e.stopPropagation()}
                        >
                          {col.field === 'cat' ? (
                            <select
                              autoFocus
                              className="inp"
                              style={{ width: '100%', height: '100%', border: 'none', borderRadius: 0, padding: '0 6px', fontSize: 12, background: 'transparent' }}
                              value={editingCell.value}
                              onChange={e => setEditingCell({ ...editingCell, value: e.target.value })}
                              onBlur={() => commitCellEdit(row.id, col.field, editingCell.value, editingCell.originalValue)}
                              onKeyDown={e => {
                                if (e.key === 'Enter') commitCellEdit(row.id, col.field, editingCell.value, editingCell.originalValue)
                                if (e.key === 'Escape') setEditingCell(null)
                              }}
                            >
                              <option value="Proceed">Proceed</option>
                              <option value="Removed">Removed</option>
                            </select>
                          ) : col.field === 'sms' ? (
                            <select
                              autoFocus
                              className="inp"
                              style={{ width: '100%', height: '100%', border: 'none', borderRadius: 0, padding: '0 6px', fontSize: 12, background: 'transparent' }}
                              value={editingCell.value}
                              onChange={e => setEditingCell({ ...editingCell, value: e.target.value })}
                              onBlur={() => commitCellEdit(row.id, col.field, editingCell.value, editingCell.originalValue)}
                              onKeyDown={e => {
                                if (e.key === 'Enter') commitCellEdit(row.id, col.field, editingCell.value, editingCell.originalValue)
                                if (e.key === 'Escape') setEditingCell(null)
                              }}
                            >
                              <option value="">—</option>
                              <option value="Call/Text">Call/Text</option>
                              <option value="Calls Only">Calls Only</option>
                              <option value="Text Only">Text Only</option>
                            </select>
                          ) : col.field === 'email' ? (
                            <select
                              autoFocus
                              className="inp"
                              style={{ width: '100%', height: '100%', border: 'none', borderRadius: 0, padding: '0 6px', fontSize: 12, background: 'transparent' }}
                              value={editingCell.value}
                              onChange={e => setEditingCell({ ...editingCell, value: e.target.value })}
                              onBlur={() => commitCellEdit(row.id, col.field, editingCell.value, editingCell.originalValue)}
                              onKeyDown={e => {
                                if (e.key === 'Enter') commitCellEdit(row.id, col.field, editingCell.value, editingCell.originalValue)
                                if (e.key === 'Escape') setEditingCell(null)
                              }}
                            >
                              <option value="Available">Available</option>
                              <option value="Unavailable">Unavailable</option>
                              <option value="Mail Delivery Report">Mail Delivery Report</option>
                              <option value="Bounced">Bounced</option>
                              <option value="Hard Bounce">Hard Bounce</option>
                              <option value="Soft Bounce">Soft Bounce</option>
                              <option value="Unsubscribed">Unsubscribed</option>
                              <option value="Spam Complaint">Spam Complaint</option>
                            </select>
                          ) : col.field === 'pic' ? (
                            <select
                              autoFocus
                              className="inp"
                              style={{ width: '100%', height: '100%', border: 'none', borderRadius: 0, padding: '0 6px', fontSize: 12, background: 'transparent' }}
                              value={editingCell.value}
                              onChange={e => setEditingCell({ ...editingCell, value: e.target.value })}
                              onBlur={() => commitCellEdit(row.id, col.field, editingCell.value, editingCell.originalValue)}
                              onKeyDown={e => {
                                if (e.key === 'Enter') commitCellEdit(row.id, col.field, editingCell.value, editingCell.originalValue)
                                if (e.key === 'Escape') setEditingCell(null)
                              }}
                            >
                              <option value="">Unassigned</option>
                              {pics.map(p => <option key={p.id} value={p.name}>{p.name}</option>)}
                            </select>
                          ) : col.field === 'country' ? (
                            <SuggestInput
                              autoFocus
                              className="inp"
                              inputStyle={{ width: '100%', height: '100%', border: 'none', borderRadius: 0, padding: '0 8px', fontSize: 12.5, background: 'transparent' }}
                              value={editingCell.value}
                              onChange={val => setEditingCell({ ...editingCell, value: val })}
                              onSelect={item => commitCellEdit(row.id, col.field, item.value, editingCell.originalValue)}
                              onBlur={() => commitCellEdit(row.id, col.field, editingCell.value, editingCell.originalValue)}
                              options={getCountrySuggestOptions()}
                              placeholder="US or CA..."
                              onKeyDown={e => {
                                if (e.key === 'Enter') {
                                  e.preventDefault()
                                  commitCellEdit(row.id, col.field, editingCell.value, editingCell.originalValue)
                                } else if (e.key === 'Escape') {
                                  setEditingCell(null)
                                }
                              }}
                            />
                          ) : col.field === 'state' ? (
                            <SuggestInput
                              autoFocus
                              className="inp"
                              inputStyle={{ width: '100%', height: '100%', border: 'none', borderRadius: 0, padding: '0 8px', fontSize: 12.5, background: 'transparent' }}
                              value={editingCell.value}
                              onChange={val => setEditingCell({ ...editingCell, value: val })}
                              onSelect={item => commitCellEdit(row.id, col.field, item.value, editingCell.originalValue)}
                              onBlur={() => commitCellEdit(row.id, col.field, editingCell.value, editingCell.originalValue)}
                              options={getStateSuggestOptions(cellCountry)}
                              placeholder="e.g. TX, CA..."
                              onKeyDown={e => {
                                if (e.key === 'Enter') {
                                  e.preventDefault()
                                  commitCellEdit(row.id, col.field, editingCell.value, editingCell.originalValue)
                                } else if (e.key === 'Escape') {
                                  setEditingCell(null)
                                }
                              }}
                            />
                          ) : col.field === 'city' ? (
                            <SuggestInput
                              autoFocus
                              className="inp"
                              inputStyle={{ width: '100%', height: '100%', border: 'none', borderRadius: 0, padding: '0 8px', fontSize: 12.5, background: 'transparent' }}
                              value={editingCell.value}
                              onChange={val => setEditingCell({ ...editingCell, value: val })}
                              onSelect={item => commitCellEdit(row.id, col.field, item.value, editingCell.originalValue)}
                              onBlur={() => commitCellEdit(row.id, col.field, editingCell.value, editingCell.originalValue)}
                              options={getCitySuggestOptions(cellState, cellCountry)}
                              placeholder="Type city..."
                              onKeyDown={e => {
                                if (e.key === 'Enter') {
                                  e.preventDefault()
                                  commitCellEdit(row.id, col.field, editingCell.value, editingCell.originalValue)
                                } else if (e.key === 'Escape') {
                                  setEditingCell(null)
                                }
                              }}
                            />
                          ) : (
                            <input
                              autoFocus
                              className="inp"
                              style={{ width: '100%', height: '100%', border: 'none', borderRadius: 0, padding: '0 8px', fontSize: 12.5, background: 'transparent' }}
                              value={editingCell.value}
                              onChange={e => {
                                const isPhone = ['phone', 'phone2'].includes(col.field)
                                setEditingCell({ ...editingCell, value: isPhone ? formatPhoneAsYouType(e.target.value) : e.target.value })
                              }}
                              onFocus={e => e.target.select()}
                              onBlur={() => commitCellEdit(row.id, col.field, editingCell.value, editingCell.originalValue)}
                              onKeyDown={e => {
                                if (e.key === 'Enter') {
                                  e.preventDefault()
                                  commitCellEdit(row.id, col.field, editingCell.value, editingCell.originalValue)
                                  if (ri < filtered.length - 1) {
                                    setAnchor({ r: ri + 1, c: ci })
                                    setFocusCell({ r: ri + 1, c: ci })
                                  }
                                } else if (e.key === 'Tab') {
                                  e.preventDefault()
                                  commitCellEdit(row.id, col.field, editingCell.value, editingCell.originalValue)
                                  const nextCi = e.shiftKey ? Math.max(0, ci - 1) : Math.min(visibleCols.length - 1, ci + 1)
                                  setAnchor({ r: ri, c: nextCi })
                                  setFocusCell({ r: ri, c: nextCi })
                                  const nextCol = visibleCols[nextCi]
                                  if (nextCol && !['added', 'entryPath'].includes(nextCol.field)) {
                                    setEditingCell({
                                      r: ri,
                                      c: nextCi,
                                      rowId: row.id,
                                      field: nextCol.field,
                                      value: String(getVal(row, nextCol.field) || ''),
                                      originalValue: String(getVal(row, nextCol.field) || ''),
                                    })
                                  }
                                } else if (e.key === 'Escape') {
                                  setEditingCell(null)
                                }
                              }}
                            />
                          )}
                        </div>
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
                  {mode === 'prospect'
                    ? <Btn variant="ghost" sm onClick={(e) => { e.stopPropagation(); handleConvert(row.id); }}>To warm lead</Btn>
                    : <Btn variant="ghost" sm onClick={(e) => { e.stopPropagation(); setInquiryWarmLeadId(row.id); }}>Inquiry</Btn>
                  }
                  <Btn variant="ghost" sm onClick={(e) => { e.stopPropagation(); handleRemove(row); }}>Remove</Btn>
                  <Btn variant="ghost" sm className="icon-danger" title="Permanently delete this record" ariaLabel={`Delete ${row.company || 'record'} permanently`} onClick={(e) => { e.stopPropagation(); handleDelete(row); }}>
                    <Ic n={I.removed} size={13} />
                  </Btn>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Footer */}
      <div className="grid-foot">
        <span>
          Showing {isStale ? <Skeleton width={28} height={10} style={{ display: 'inline-block', verticalAlign: 'middle' }} /> : filtered.length.toLocaleString()} of {(listMeta?.scope_total ?? prospectsData.length).toLocaleString()} active records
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
          <button type="button" aria-label="Assign PIC" onClick={() => setShowAssignPic(true)}><Ic n={I.customer} size={14} /><span className="bb-label">Assign PIC</span></button>
          {mode === 'prospect'
            ? <button type="button" aria-label="Move to warm leads" onClick={() => Promise.all(selected.map(handleConvert))}><Ic n={I.lead} size={14} /><span className="bb-label">Move to warm leads</span></button>
            : <button type="button" aria-label="Create inquiry" onClick={() => setInquiryWarmLeadId(selected[0])}><Ic n={I.inquiry} size={14} /><span className="bb-label">Create inquiry</span></button>}
          <button type="button" className="bulk-close" aria-label="Clear selection" onClick={() => setSelected([])}><Ic n={I.x} size={14} /></button>
        </div>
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
          onClose={() => setShowNewWarmLead(false)}
          onSaved={() => setRevision(value => value + 1)}
        />
      )}
      {showNewProspect && (
        <NewProspectDialog
          onClose={() => setShowNewProspect(false)}
          onSaved={() => setRevision(value => value + 1)}
        />
      )}
      {inquiryWarmLeadId && (
        <NewInquiryDialog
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
