import React, { useState, useEffect, useRef, lazy, Suspense } from 'react'
import { api } from '../../lib/api'
import { toast, askConfirm, askReason } from '../../lib/notify'
import { Ic, I } from '../../components/ui/icons'
import Btn from '../../components/ui/Button'
import { Badge } from '../../components/ui/primitives'
import ExportMenu from '../../components/ui/ExportMenu'
import RecordDetailModal from '../../components/ui/RecordDetailModal'
import type { Screen, BadgeStatus, NavIntent, OutreachChannel } from '../../app/types'
import AssignPicModal from '../../components/ui/AssignPicModal'
import EmptyTableState from '../../components/ui/EmptyTableState'
import { Skeleton, TableSkeleton } from '../../components/ui/SkeletonLoader'
import RefreshButton from '../../components/ui/RefreshButton'
import { confirmDelete, confirmBulkDelete } from '../../lib/deleteRecord'
import { invalidateCache } from '../../lib/dataCache'
const ProspectImportDialog = lazy(() => import('../import/ProspectImportDialog'))
const SheetSyncDialog = lazy(() => import('./SheetSyncDialog'))
import { NewWarmLeadDialog, NewProspectDialog, NewInquiryDialog, usePics, type WarmLeadOption } from '../pipeline/PipelineDialogs'
import { mapPipelineRow } from '../../hooks/mapPipelineRow'
import { useProspects } from '../../hooks/useProspects'
import { useWarmLeads } from '../../hooks/useWarmLeads'
import { exportToCSV, readDensity, writeDensity } from '../../lib/exporters'
import { acceptValue, CLEARABLE_FIELDS, compareCells, isEditableField, isPickerField, matchesColumnFilters, parseClipboardGrid, planPaste } from './sheetGrid'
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

const ProspectSheet = ({ mode = 'prospect', onNav, role }: { mode?: 'prospect' | 'warm'; onNav?: (s: Screen, intent?: NavIntent) => void; role?: string }) => {
  const isAdmin = role === 'admin'
  // Admins look across every PIC by default; everyone else sees their own records.
  const [picScope, setPicScope] = useState('all')
  const [selected, setSelected] = useState<string[]>([])
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [country, setCountry] = useState('')
  const [industry, setIndustry] = useState('')
  const [stateFilter, setStateFilter] = useState('')
  const [status, setStatus] = useState<'active' | 'converted' | 'removed' | 'all'>('active')
  const [missingContactOnly, setMissingContactOnly] = useState(false)
  const [tab, setTab] = useState('Standard View')

  const [revision, setRevision] = useState(0)
  const [importMode, setImportMode] = useState<'file' | 'paste' | null>(null)
  const [showSheetSync, setShowSheetSync] = useState(false)
  const [showNewWarmLead, setShowNewWarmLead] = useState(false)
  const [showNewProspect, setShowNewProspect] = useState(false)
  const [inquiryWarmLeadId, setInquiryWarmLeadId] = useState<string | null>(null)
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; colField: string; colLabel: string } | null>(null);
  const [showAssignPic, setShowAssignPic] = useState(false)
  const [bulkDeleting, setBulkDeleting] = useState(false)
  const [deleteProgress, setDeleteProgress] = useState<{ done: number; total: number } | null>(null)
  const selectAllRef = useRef<HTMLInputElement>(null)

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

  const handleBulkDelete = async () => {
    if (!selected.length || bulkDeleting) return
    setBulkDeleting(true)
    try {
      await confirmBulkDelete({
        what: mode === 'warm' ? 'warm lead' : 'prospect',
        ids: [...selected],
        // One request per thousand records rather than one per record.
        bulkEndpoint: `/leads/${mode === 'warm' ? 'warm-leads' : 'prospects'}/bulk-delete`,
        onProgress: (done, total) => setDeleteProgress(done < total ? { done, total } : null),
        cacheKey: mode === 'warm' ? 'leads:warm-leads' : 'leads:prospects',
        onDeleted: deletedIds => {
          const done = new Set(deletedIds)
          setSelected(current => current.filter(id => !done.has(id)))
          if (deletedIds.length) setRevision(value => value + 1)
        },
      })
    } finally {
      setBulkDeleting(false)
      setDeleteProgress(null)
    }
  }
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

  // Returns whether the value was saved. `quiet` drops the per-cell toast, for paste and
  // clear, which report once for the whole block.
  const commitCellEdit = async (rowId: string, field: string, newValue: string, oldValue: string, opts: { quiet?: boolean } = {}): Promise<boolean> => {
    setEditingCell(null);
    let finalValue = newValue.trim();

    if (field === 'phone' || field === 'phone2') {
      finalValue = formatPhoneNumber(finalValue);
    } else if (field === 'emailAddr' || field === 'email2') {
      if (finalValue && !hasAtSymbol(finalValue)) {
        if (!opts.quiet) toast('Email must contain an "@"', 'error');
        return false;
      }
    } else if (field === 'country') {
      finalValue = formatCountryAbbr(finalValue);
    } else if (field === 'state') {
      finalValue = formatStateAbbr(finalValue);
    } else if (field === 'city') {
      finalValue = formatCityTitleCase(finalValue);
    }

    if (finalValue === oldValue) return true;

    const newOverrides: Record<string, string> = { [field]: finalValue };
    let autoFilledState: string | undefined;
    let autoFilledCountry: string | undefined;

    // A city or state only completes what is still blank. A location someone already set is
    // theirs, even when a city of the same name exists in another state.
    if (field === 'city' && finalValue) {
      const currentRow = prospectsData.find(r => r.id === rowId);
      const currentState = localOverrides[rowId]?.state || (currentRow as any)?.state || '';
      const currentCountry = localOverrides[rowId]?.country || (currentRow as any)?.country || '';
      const match = lookupCity(finalValue, currentState, currentCountry);
      if (match && !currentState) {
        autoFilledState = match.state;
        newOverrides['state'] = match.state;
      }
      if (match && !currentCountry) {
        autoFilledCountry = match.country;
        newOverrides['country'] = match.country;
      }
    } else if (field === 'state' && finalValue) {
      const inferred = getCountryForState(finalValue);
      const currentRow = prospectsData.find(r => r.id === rowId);
      const currentCountry = localOverrides[rowId]?.country || (currentRow as any)?.country || '';
      if (inferred && !currentCountry) {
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
      if (!opts.quiet) toast('Saved', 'success');
      return true;
    } catch (err: any) {
      if (!opts.quiet) toast(err.response?.data?.error?.message ?? 'Failed to update cell', 'error');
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
      return false;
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
  // Territories are worked state by state, and the same filter follows the counts through
  // to the outreach sheet.
  const states = [...new Set(prospectsData.map(r => r.state).filter(Boolean))].sort() as string[]
  // ── Column sort, filters, widths and frozen columns (spreadsheet controls) ─────────
  const layoutKey = `sheet-layout:${mode}`
  const [sort, setSort] = useState<{ field: string; dir: 'asc' | 'desc' } | null>(null)
  const [colFilters, setColFilters] = useState<Record<string, string>>({})
  const [layout, setLayout] = useState<{ widths: Record<string, number>; frozen: number }>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(layoutKey) || '{}')
      return { widths: saved.widths ?? {}, frozen: saved.frozen === undefined ? 2 : Number(saved.frozen) || 0 }
    } catch { return { widths: {}, frozen: 2 } }
  })
  const saveLayout = (next: typeof layout) => {
    setLayout(next)
    try { localStorage.setItem(layoutKey, JSON.stringify(next)) } catch { /* private mode */ }
  }
  const activeColFilters = Object.entries(colFilters).filter(([, term]) => term)

  const baseFiltered = prospectsData.filter(r => {
    const term = search.trim().toLowerCase()
    const matchesSearch = !term || [r.company, r.city, r.contact, r.emailAddr, r.phone]
      .some(value => String(value || '').toLowerCase().includes(term))
    return matchesSearch
      && (!category || r.cat === category)
      && (!country || r.country === country)
      && (!industry || r.industry === industry)
      && (!stateFilter || r.state === stateFilter)
      && (!missingContactOnly || r.contactMissing)
      && matchesColumnFilters(colFilters, field => String(localOverrides[r.id]?.[field] ?? (r as any)[field] ?? ''))
  })
  // 'Date Added' is displayed as text; order it by the real timestamp.
  const sortValue = (row: any, field: string) => field === 'added'
    ? String(row.createdAt ?? row.created_at ?? row.added ?? '')
    : String(localOverrides[row.id]?.[field] ?? row[field] ?? '')
  const filtered = sort
    ? [...baseFiltered].sort((a, b) => {
        const order = compareCells(sortValue(a, sort.field), sortValue(b, sort.field))
        return sort.dir === 'asc' ? order : -order
      })
    : baseFiltered

  const proceed = filtered.filter(r => r.cat === 'Proceed').length
  const callElig = filtered.filter(r => r.cat === 'Proceed' && (r.sms === 'Call/Text' || r.sms === 'Calls Only')).length
  const textElig = filtered.filter(r => r.cat === 'Proceed' && (r.sms === 'Call/Text' || r.sms === 'Text Only')).length
  const emailElig = filtered.filter(r => r.cat === 'Proceed' && r.emailAddr).length
  const missingContact = prospectsData.filter(r => r.contactMissing).length
  const allFilteredSelected = filtered.length > 0 && filtered.every(row => selected.includes(row.id))
  const someFilteredSelected = filtered.some(row => selected.includes(row.id))

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someFilteredSelected && !allFilteredSelected
    }
  }, [allFilteredSelected, someFilteredSelected])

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
  // 4- and 5-digit numbers never run under the first column:
  // 14px inset + 16px checkbox + 8px gap + ~7px per mono digit + 10px clearance.
  const rowNumW = Math.max(52, 48 + String(Math.max(1, filtered.length)).length * 7)
  const widthOf = (col: { field: string; w: number }) => layout.widths[col.field] ?? col.w
  // Frozen columns stay put beside the row-number column while the rest scroll
  // under them. Company and Contact are frozen until someone changes it.
  const frozenCount = Math.min(layout.frozen, visibleCols.length)
  const frozenLeft = visibleCols.reduce<number[]>((lefts, col, i) => {
    lefts.push(i === 0 ? rowNumW : lefts[i - 1] + widthOf(visibleCols[i - 1]))
    return lefts
  }, [])

  // Dragging a header's right edge sets that column's width; the sheet remembers it.
  const startResize = (event: React.MouseEvent, col: { field: string; w: number }) => {
    event.preventDefault()
    event.stopPropagation()
    const startX = event.clientX
    const startWidth = widthOf(col)
    let latest = layout
    const onMove = (e: MouseEvent) => {
      const width = Math.max(50, Math.min(600, Math.round(startWidth + e.clientX - startX)))
      latest = { ...latest, widths: { ...latest.widths, [col.field]: width } }
      setLayout(latest)
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      saveLayout(latest)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const filterColumn = async (field: string, label: string) => {
    const { confirmed, reason } = await askReason({
      title: `Filter ${label}`,
      message: `Show only rows whose ${label} contains this text.`,
      confirmLabel: 'Apply Filter',
      defaultValue: colFilters[field] ?? '',
    })
    if (!confirmed) return
    setColFilters(current => ({ ...current, [field]: reason ?? '' }))
  }
  const colLabel = (field: string) => COLS.find(c => c.field === field)?.label ?? field

  // Row density is a personal preference, so it outlives the component. Shared by
  // the Prospect and Warm Lead views, which are the same sheet in two modes.
  const [density, setDensityState] = useState<DensityOption>(() => readDensity())
  const setDensity = (value: DensityOption) => {
    writeDensity(value)
    setDensityState(value)
  }
  const rowHeight = density === 'Compact' ? 30 : density === 'Comfortable' ? 46 : 38

  // Only the rows in view are in the DOM. A pipeline of 17,000 records is roughly 200,000
  // cells; rendering them all locks the tab for several seconds and scrolls badly ever
  // after. Rows are a fixed height, so the ones on screen can be worked out from the scroll
  // position and the rest replaced by a spacer of exactly the right size -- the scrollbar
  // still reflects the whole list.
  const OVERSCAN = 8
  const scrollRef = useRef<HTMLDivElement>(null)
  const [viewport, setViewport] = useState({ top: 0, height: 900 })
  useEffect(() => {
    const element = scrollRef.current
    if (!element) return
    const measure = () => setViewport({ top: element.scrollTop, height: element.clientHeight })
    measure()
    element.addEventListener('scroll', measure, { passive: true })
    window.addEventListener('resize', measure)
    return () => {
      element.removeEventListener('scroll', measure)
      window.removeEventListener('resize', measure)
    }
  }, [])

  const windowSize = Math.ceil(viewport.height / rowHeight) + OVERSCAN * 2
  // Clamped to the end of the list, so narrowing the filters under a deep scroll position
  // still shows a full screen of rows rather than one or none.
  const windowStart = Math.min(
    Math.max(0, Math.floor(viewport.top / rowHeight) - OVERSCAN),
    Math.max(0, filtered.length - windowSize),
  )
  const windowEnd = Math.min(filtered.length, windowStart + windowSize)
  const windowRows = filtered.slice(windowStart, windowEnd)
  const windowTop = windowStart * rowHeight
  const windowBottom = Math.max(0, (filtered.length - windowEnd) * rowHeight)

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
      } else if (event.key.startsWith('Arrow')) {
        event.preventDefault()
        const lastRow = filtered.length - 1
        const lastCol = visibleCols.length - 1
        const step = { ArrowDown: [1, 0], ArrowUp: [-1, 0], ArrowRight: [0, 1], ArrowLeft: [0, -1] }[event.key]
        if (!step) return
        const [dr, dc] = step

        if (event.shiftKey && anchor && focusCell) {
          // Grow or shrink from the anchor, so the block can reach sideways and
          // diagonally rather than only down a single column.
          setFocusCell({
            r: Math.max(0, Math.min(lastRow, focusCell.r + dr)),
            c: Math.max(0, Math.min(lastCol, focusCell.c + dc)),
          })
          return
        }

        // A plain arrow collapses the block and moves one cell from its edge.
        const fromR = dr > 0 ? bounds.r2 : bounds.r1
        const fromC = dc > 0 ? bounds.c2 : bounds.c1
        const next = {
          r: Math.max(0, Math.min(lastRow, fromR + dr)),
          c: Math.max(0, Math.min(lastCol, fromC + dc)),
        }
        setAnchor(next)
        setFocusCell(next)
      } else if (event.key === 'Tab') {
        // Tab walks one cell at a time and wraps onto the next row, as a spreadsheet does.
        event.preventDefault()
        const lastCol = visibleCols.length - 1
        const from = focusCell ?? { r: bounds.r1, c: bounds.c1 }
        let next = { r: from.r, c: from.c + (event.shiftKey ? -1 : 1) }
        if (next.c > lastCol) next = { r: from.r + 1, c: 0 }
        if (next.c < 0) next = { r: from.r - 1, c: lastCol }
        if (next.r < 0 || next.r > filtered.length - 1) return
        setAnchor(next)
        setFocusCell(next)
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

  // ── Writing many cells at once: paste and clear ───────────────────────────────
  const sheetMode: 'prospect' | 'warm' = mode === 'warm' ? 'warm' : 'prospect'
  const MAX_BULK_CELLS = 500
  const [bulkWriting, setBulkWriting] = useState(false)

  // Each cell goes through the same save as a single edit, a few at a time, then one
  // summary instead of a toast per cell. Values a column cannot take are skipped.
  const writeCells = async (writes: { r: number; c: number; value: string }[], verb: string) => {
    const jobs: { row: any; field: string; value: string; old: string }[] = []
    let refused = 0
    for (const w of writes) {
      const row = filtered[w.r]
      const col = visibleCols[w.c]
      if (!row || !col || !isEditableField(col.field, sheetMode)) { refused++; continue }
      const value = acceptValue(col.field, w.value)
      if (value === null) { refused++; continue }
      jobs.push({ row, field: col.field, value, old: String(getVal(row, col.field) ?? '') })
    }
    if (jobs.length === 0) {
      toast(`Nothing to ${verb}: ${refused} cell${refused === 1 ? '' : 's'} cannot take that value.`, 'error')
      return
    }
    if (jobs.length > MAX_BULK_CELLS) {
      toast(`${verb[0].toUpperCase()}${verb.slice(1)} at most ${MAX_BULK_CELLS} cells at a time.`, 'error')
      return
    }
    if (jobs.length > 20) {
      const { confirmed } = await askConfirm({
        title: `${verb[0].toUpperCase()}${verb.slice(1)} ${jobs.length} cells?`,
        message: `Each cell is saved to the record straight away.${refused ? ` ${refused} cell${refused === 1 ? '' : 's'} will be skipped.` : ''}`,
        confirmLabel: verb[0].toUpperCase() + verb.slice(1),
      })
      if (!confirmed) return
    }
    setBulkWriting(true)
    let saved = 0
    let failed = 0
    try {
      for (let i = 0; i < jobs.length; i += 4) {
        const results = await Promise.all(jobs.slice(i, i + 4).map(job =>
          commitCellEdit(job.row.id, job.field, job.value, job.old, { quiet: true })))
        results.forEach(ok => ok ? saved++ : failed++)
      }
    } finally {
      setBulkWriting(false)
    }
    const skipped = refused + failed
    toast(`${saved} cell${saved === 1 ? '' : 's'} saved${skipped ? `, ${skipped} skipped` : ''}.`, skipped && !saved ? 'error' : 'success')
  }

  // Ctrl/Cmd+V over a selection pastes a copied block; one value fills the selection.
  useEffect(() => {
    if (!bounds || editingCell) return
    const onPaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return
      const text = event.clipboardData?.getData('text/plain') ?? ''
      if (!text) return
      event.preventDefault()
      if (bulkWriting) return
      writeCells(planPaste(parseClipboardGrid(text), bounds, filtered.length, visibleCols.length), 'paste')
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [bounds, editingCell, filtered, visibleCols, localOverrides, bulkWriting])

  // Delete / Backspace empties the selected cells that may be blank; typing a character on
  // a single cell starts editing it with that character, as a spreadsheet does.
  useEffect(() => {
    if (!bounds || editingCell) return
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return
      if (event.ctrlKey || event.metaKey || event.altKey) return

      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault()
        if (bulkWriting) return
        const writes: { r: number; c: number; value: string }[] = []
        for (let r = bounds.r1; r <= bounds.r2; r++) {
          for (let c = bounds.c1; c <= bounds.c2; c++) {
            const col = visibleCols[c]
            if (col && CLEARABLE_FIELDS.has(col.field) && getVal(filtered[r], col.field)) writes.push({ r, c, value: '' })
          }
        }
        if (writes.length === 0) {
          toast('Nothing to clear: these cells are empty or always need a value.', 'error')
          return
        }
        writeCells(writes, 'clear')
        return
      }

      if (event.key.length === 1 && bounds.r1 === bounds.r2 && bounds.c1 === bounds.c2) {
        const row = filtered[bounds.r1]
        const col = visibleCols[bounds.c1]
        if (!row || !col || !isEditableField(col.field, sheetMode) || isPickerField(col.field)) return
        event.preventDefault()
        const original = String(getVal(row, col.field) || '')
        setEditingCell({ r: bounds.r1, c: bounds.c1, rowId: row.id, field: col.field, value: event.key, originalValue: original })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [bounds, editingCell, filtered, visibleCols, localOverrides, bulkWriting])

  // While editing, Enter saves and moves down and Tab saves and moves sideways, so a
  // column or a row can be typed in without reaching for the mouse. The plain text editor
  // does this itself; this covers the dropdown and suggestion editors.
  useEffect(() => {
    if (!editingCell) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' && event.key !== 'Tab') return
      if ((event.target as HTMLElement | null)?.dataset?.sheetEditor === 'plain') return
      const { r, c, rowId, field, value, originalValue } = editingCell
      let next = { r, c }
      if (event.key === 'Enter') {
        // The editor's own Enter handler saves; this only moves the selection.
        next = { r: Math.min(filtered.length - 1, r + (event.shiftKey ? -1 : 1)), c }
        if (next.r < 0) next.r = 0
      } else {
        event.preventDefault()
        commitCellEdit(rowId, field, value, originalValue)
        const lastCol = visibleCols.length - 1
        next = { r, c: c + (event.shiftKey ? -1 : 1) }
        if (next.c > lastCol) next = { r: Math.min(filtered.length - 1, r + 1), c: 0 }
        if (next.c < 0) next = { r: Math.max(0, r - 1), c: lastCol }
      }
      setAnchor(next)
      setFocusCell(next)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [editingCell, filtered, visibleCols])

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
          {mode === 'prospect' && <Btn variant="secondary" sm onClick={() => setShowSheetSync(true)}><Ic n={I.sync} size={13} /> Google Sheet</Btn>}
          {mode === 'prospect' && <Btn variant="primary" sm onClick={() => setShowNewProspect(true)}><Ic n={I.plus} size={13} /> New prospect</Btn>}
          {mode === 'warm' && <Btn variant="primary" sm onClick={() => setShowNewWarmLead(true)}><Ic n={I.plus} size={13} /> New warm lead</Btn>}
        </div>
      </div>

      {/* Stats: counts cover the rows in view (search and filters applied). */}
      <div className="stat-strip in-page" aria-label="Counts for the rows in view">
        {[
          { label: 'Records in view', val: filtered.length, sub: `${proceed.toLocaleString()} marked Proceed`, channel: 'all' as OutreachChannel },
          { label: 'Call eligible', val: callElig, sub: 'have a phone number', channel: 'call' as OutreachChannel },
          { label: 'Text eligible', val: textElig, sub: 'can receive texts', channel: 'text' as OutreachChannel },
          { label: 'Email eligible', val: emailElig, sub: 'have an email address', channel: 'email' as OutreachChannel },
        ].map(s => (
          // Each count opens the outreach sheet holding exactly the contacts it counted.
          <button
            key={s.label}
            type="button"
            className="stat-cell stat-link"
            title={`Open these ${s.label.toLowerCase()} contacts in the outreach sheet`}
            onClick={() => onNav?.('contact-outreach', { channel: s.channel, state: stateFilter || undefined })}
          >
            <div className="stat-label">{s.label}</div>
            <div className="stat-value">{isStale ? <Skeleton width={56} height={20} style={{ display: 'inline-block', verticalAlign: 'middle' }} /> : s.val.toLocaleString()}</div>
            <div className="stat-sub">{isStale ? <Skeleton width={110} height={10} style={{ display: 'inline-block', verticalAlign: 'middle' }} /> : s.sub}</div>
          </button>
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
        <select className="sel" value={stateFilter} onChange={e => setStateFilter(e.target.value)}><option value="">All States</option>{states.map(value => <option key={value}>{value}</option>)}</select>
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

      {(sort || activeColFilters.length > 0) && (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, padding: '6px 20px', borderBottom: '1px solid var(--border-s)', fontSize: 12 }}>
          {sort && (
            <span className="badge b-blue" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              Sorted by {colLabel(sort.field)} {sort.dir === 'asc' ? 'A → Z' : 'Z → A'}
              <button type="button" aria-label="Clear sort" onClick={() => setSort(null)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'inherit', padding: 0 }}>×</button>
            </span>
          )}
          {activeColFilters.map(([field, term]) => (
            <span key={field} className="badge b-blue" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              {colLabel(field)} contains “{term}”
              <button type="button" aria-label={`Clear ${colLabel(field)} filter`} onClick={() => setColFilters(({ [field]: _, ...rest }) => rest)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'inherit', padding: 0 }}>×</button>
            </span>
          ))}
          {activeColFilters.length > 1 && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setColFilters({})}>Clear all filters</button>
          )}
        </div>
      )}

      {/* Spreadsheet table */}
      <div className="table-wrap" ref={scrollRef}>
        {contextMenu && (
          <>
            <div style={{ position: 'fixed', inset: 0, zIndex: 999 }} onClick={() => setContextMenu(null)} onContextMenu={(e) => { e.preventDefault(); setContextMenu(null); }} />
            <div style={{ position: 'fixed', top: contextMenu.y, left: contextMenu.x, zIndex: 1000, background: 'var(--ws)', border: '1px solid var(--border)', borderRadius: 8, padding: '4px', boxShadow: '0 8px 24px rgba(0,0,0,0.15)', minWidth: 160 }}>
              {(() => {
                const field = contextMenu.colField
                const colIndex = visibleCols.findIndex(c => c.field === field)
                const items: { label: string; run: () => void; show?: boolean }[] = [
                  { label: 'Sort A → Z', run: () => setSort({ field, dir: 'asc' }) },
                  { label: 'Sort Z → A', run: () => setSort({ field, dir: 'desc' }) },
                  { label: 'Clear sort', run: () => setSort(null), show: sort?.field === field },
                  { label: colFilters[field] ? 'Change filter…' : 'Filter column…', run: () => filterColumn(field, contextMenu.colLabel) },
                  { label: 'Clear filter', run: () => setColFilters(({ [field]: _, ...rest }) => rest), show: !!colFilters[field] },
                  { label: 'Freeze up to this column', run: () => saveLayout({ ...layout, frozen: colIndex + 1 }), show: colIndex >= 0 && frozenCount !== colIndex + 1 },
                  { label: 'Unfreeze columns', run: () => saveLayout({ ...layout, frozen: 0 }), show: frozenCount > 0 },
                  { label: 'Reset column width', run: () => { const { [field]: _, ...widths } = layout.widths; saveLayout({ ...layout, widths }) }, show: field in layout.widths },
                ]
                return items.filter(item => item.show !== false).map(item => (
                  <div
                    key={item.label}
                    style={{ padding: '7px 12px', cursor: 'pointer', borderRadius: 4, fontSize: 13, color: 'var(--t2)', fontWeight: 500 }}
                    onMouseEnter={e => e.currentTarget.style.background = 'var(--s2)'}
                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                    onClick={() => { setContextMenu(null); item.run() }}
                  >{item.label}</div>
                ))
              })()}
              <div style={{ height: 1, background: 'var(--border-s)', margin: '4px 0' }} />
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
            <div className="grid-rownum" style={{ width: rowNumW, minWidth: rowNumW, position: 'sticky', left: 0, zIndex: 7 }}>
              <input
                ref={selectAllRef}
                type="checkbox"
                className="cb"
                checked={allFilteredSelected}
                disabled={bulkDeleting || filtered.length === 0}
                aria-label="Select all rows in view"
                onChange={e => setSelected(e.target.checked ? filtered.map(r => r.id) : [])}
              />
            </div>
            {visibleCols.map((col, ci) => {
              const isColSelected = !!(bounds && ci >= bounds.c1 && ci <= bounds.c2 && bounds.r1 === 0 && bounds.r2 === filtered.length - 1)
              return (
                <div
                  key={col.key}
                  style={{
                    minWidth: widthOf(col), width: widthOf(col), padding: '0 12px', height: 36,
                    borderRight: ci === frozenCount - 1 ? '1px solid var(--border)' : '1px solid var(--border-s)', cursor: 'pointer', userSelect: 'none',
                    display: 'flex', alignItems: 'center', position: ci < frozenCount ? 'sticky' : 'relative',
                    left: ci < frozenCount ? frozenLeft[ci] : undefined, zIndex: ci < frozenCount ? 6 : undefined,
                    // Highlight the header when its whole column is the active selection.
                    background: isColSelected ? 'var(--brand-bg)' : 'var(--s2)',
                  }}
                  title={`Click or drag to select ${col.label} · Ctrl+C to copy · Right-click to sort, filter or freeze`}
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
                  <div style={{ overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>
                    <span className="col-header-letter">{col.key}</span>
                    <span className="grid-head-label" style={colFilters[col.field] || sort?.field === col.field ? { color: 'var(--brand)' } : undefined}>{col.label}</span>
                    {sort?.field === col.field && <span style={{ marginLeft: 4, color: 'var(--brand)', fontSize: 11 }}>{sort.dir === 'asc' ? '↑' : '↓'}</span>}
                    {colFilters[col.field] && <span title={`Filtered: contains "${colFilters[col.field]}"`} style={{ marginLeft: 4, color: 'var(--brand)', fontSize: 10 }}>●</span>}
                  </div>
                  <div
                    role="separator"
                    aria-label={`Resize ${col.label}`}
                    title="Drag to resize"
                    onMouseDown={event => startResize(event, col)}
                    onDoubleClick={event => { event.stopPropagation(); const { [col.field]: _, ...widths } = layout.widths; saveLayout({ ...layout, widths }) }}
                    style={{ position: 'absolute', top: 0, right: -3, width: 6, height: '100%', cursor: 'col-resize', zIndex: 7 }}
                  />
                </div>
              )
            })}
            <div style={{ minWidth: 200, width: 200, padding: '0 12px', display: 'flex', alignItems: 'center' }}>
              <span className="grid-head-label">Actions</span>
            </div>
          </div>

          {/* Data rows */}
          {(isLoading && filtered.length === 0) || isStale ? (
            <TableSkeleton rows={10} cols={visibleCols.length + 1} asTable={false} columnWidths={[rowNumW, ...visibleCols.map(c => widthOf(c))]} />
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
          {!isStale && windowTop > 0 && <div style={{ height: windowTop }} />}
          {!isStale && windowRows.map((row, windowIndex) => {
            const ri = windowStart + windowIndex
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
                    checked={isSel}
                    disabled={bulkDeleting}
                    aria-label={`Select ${row.company || row.contact || `row ${ri + 1}`}`}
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
                  const isEditable = isEditableField(col.field, sheetMode)
                  const isFrozen = ci < frozenCount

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
                        minWidth: widthOf(col), width: widthOf(col), padding: isEditing ? 0 : '0 12px', height: rowHeight,
                        display: 'flex', alignItems: 'center', overflow: isEditing ? 'visible' : 'hidden',
                        cursor: isEditing ? 'text' : isEditable ? 'cell' : 'default', userSelect: isEditing ? 'auto' : 'none',
                        position: isFrozen ? 'sticky' : 'relative',
                        left: isFrozen ? frozenLeft[ci] : undefined,
                        zIndex: isEditing ? 4 : isFrozen ? 3 : picked ? 2 : undefined,
                        // A frozen cell takes the row's own background, or the scrolled cells show through.
                        background: picked ? 'var(--brand-bg)' : isFrozen ? 'inherit' : undefined,
                        // Outline the block edges so a range reads as one selection.
                        borderRight: picked && bounds && ci === bounds.c2 ? '1px solid var(--brand)' : ci === frozenCount - 1 ? '2px solid var(--border)' : '1px solid var(--border-s)',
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
                              <option value="Warning">Warning</option>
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
                              data-sheet-editor="plain"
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
                                  if (nextCol && isEditableField(nextCol.field, sheetMode)) {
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
          {windowBottom > 0 && <div style={{ height: windowBottom }} />}
        </div>
      </div>

      {/* Footer */}
      <div className="grid-foot">
        <span>
          Showing {isStale ? <Skeleton width={28} height={10} style={{ display: 'inline-block', verticalAlign: 'middle' }} /> : filtered.length.toLocaleString()} of {(listMeta?.scope_total ?? prospectsData.length).toLocaleString()} active records
          {bounds && (
            <span style={{ marginLeft: 10, color: 'var(--t1)', fontWeight: 500 }}>
              · {bounds.r2 - bounds.r1 + 1} × {bounds.c2 - bounds.c1 + 1} selected — Ctrl+C to copy, Ctrl+V to paste, Delete to clear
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
          <button type="button" aria-label="Delete selected" disabled={bulkDeleting} onClick={handleBulkDelete}><Ic n={I.removed} size={14} /><span className="bb-label">{bulkDeleting
            ? (deleteProgress ? `Deleting ${deleteProgress.done.toLocaleString()} of ${deleteProgress.total.toLocaleString()}…` : 'Deleting…')
            : 'Delete'}</span></button>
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
