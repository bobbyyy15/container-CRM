import { useEffect, useRef, useState } from 'react'
import { api } from '../../lib/api'
import { toast, askChoice, askConfirm } from '../../lib/notify'
import { formatPhoneNumber, hasAtSymbol } from '../../lib/formatters'
import {
  formatCountryAbbr,
  formatStateAbbr,
  formatCityTitleCase,
  getCountryForState,
  lookupCity,
} from '../../lib/places'

const CANCELLED = Symbol('edit cancelled')

/**
 * Save one cell. When the contact or company is shared with other records the server
 * refuses (409 SHARED_RECORD); ask whether to change it everywhere or, for a contact,
 * give only this row its own copy, then save again with that answer.
 * Returns the scope used, if one was needed.
 */
const saveCell = async (url: string, field: string, value: string, noun: string): Promise<'everywhere' | 'this' | undefined> => {
  try {
    await api.patch(url, { field, value })
    return undefined
  } catch (err: any) {
    const e = err.response?.data?.error
    if (err.response?.status !== 409 || e?.code !== 'SHARED_RECORD') throw err
    const others = `${e.others} other record${e.others === 1 ? '' : 's'}`
    let scope: 'everywhere' | 'this'
    if (e.kind === 'contact') {
      const choice = await askChoice({
        title: 'This contact is shared',
        message: `${e.name} is also on ${others} (prospects, warm leads, inquiries, quotations or accounts). Change the contact everywhere, or give only this ${noun} its own copy?`,
        confirmLabel: 'Update everywhere',
        altLabel: `Only this ${noun}`,
      })
      if (choice === 'cancel') throw CANCELLED
      scope = choice === 'alt' ? 'this' : 'everywhere'
    } else {
      const { confirmed } = await askConfirm({
        title: 'This company is shared',
        message: `${e.name} is also on ${others}. The change will show on all of them.`,
        confirmLabel: 'Update everywhere',
      })
      if (!confirmed) throw CANCELLED
      scope = 'everywhere'
    }
    await api.patch(url, { field, value, scope })
    return scope
  }
}

export type EditingCell = {
  r: number
  c: number
  rowId: string
  field: string
  value: string
  originalValue: string
  isCustom?: boolean
}

/**
 * In-cell editing for the Prospect / Warm Lead sheet.
 *
 * Edits show at once through `localOverrides`, then save one field per request.
 * Typing a city fills in its state and country, and a state fills in its country;
 * those are saved too. A failed save rolls the overrides back and refetches.
 * When fresh rows arrive (Refresh, realtime, a reload) the server's values win
 * again: overrides are dropped except for saves still on their way.
 */
export const useCellEdits = ({ mode, rows, onReload }: {
  mode: 'prospect' | 'warm'
  rows: any[]
  /** Called after a failed save so the list refetches the server's values. */
  onReload: () => void
}) => {
  const [localOverrides, setLocalOverrides] = useState<Record<string, Record<string, any>>>({})
  const [editingCell, setEditingCell] = useState<EditingCell | null>(null)
  // Saves in flight, by row id, so a refetch landing mid-save doesn't flash the old value.
  const pending = useRef(new Map<string, number>())

  // A refetch maps every row anew; "load more" keeps the earlier row objects. So a
  // row whose object changed came back from the server and its override can go.
  const seenRows = useRef(new Map<string, any>())
  useEffect(() => {
    const refreshed = new Set<string>()
    const next = new Map<string, any>()
    for (const row of rows) {
      const before = seenRows.current.get(row.id)
      if (before && before !== row) refreshed.add(row.id)
      next.set(row.id, row)
    }
    seenRows.current = next
    if (!refreshed.size) return
    setLocalOverrides(prev => {
      const drop = Object.keys(prev).filter(id => refreshed.has(id) && !pending.current.get(id))
      if (!drop.length) return prev
      const keep = { ...prev }
      for (const id of drop) delete keep[id]
      return keep
    })
  }, [rows])

  const getVal = (row: any, field: string): string => {
    if (localOverrides[row.id]?.[field] !== undefined) return localOverrides[row.id][field]
    return row[field] || ''
  }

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
      const currentRow = rows.find(r => r.id === rowId);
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
      const currentRow = rows.find(r => r.id === rowId);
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
    pending.current.set(rowId, (pending.current.get(rowId) ?? 0) + 1);
    const url = `/leads/${stage}/${rowId}/cell`;
    try {
      const scope = await saveCell(url, field, finalValue, mode === 'prospect' ? 'prospect' : 'warm lead');
      // Same company as the edit just made (and already confirmed if it was shared).
      if (autoFilledState) {
        await api.patch(url, { field: 'state', value: autoFilledState, scope: 'everywhere' }).catch(() => {});
      }
      if (autoFilledCountry) {
        await api.patch(url, { field: 'country', value: autoFilledCountry, scope: 'everywhere' }).catch(() => {});
      }
      toast(scope === 'this' ? 'Saved as a new contact for this record' : 'Saved', 'success');
      // Other rows on screen show the shared record (or this row now has its own): reload them.
      if (scope) onReload();
    } catch (err: any) {
      if (err !== CANCELLED) toast(err.response?.data?.error?.message ?? 'Failed to update cell', 'error');
      setLocalOverrides(prev => {
        const next = { ...prev };
        if (next[rowId]) {
          delete next[rowId][field];
          if (autoFilledState) delete next[rowId]['state'];
          if (autoFilledCountry) delete next[rowId]['country'];
        }
        return next;
      });
      if (err !== CANCELLED) onReload();
    } finally {
      const left = (pending.current.get(rowId) ?? 1) - 1;
      if (left > 0) pending.current.set(rowId, left); else pending.current.delete(rowId);
    }
  };

  return { localOverrides, editingCell, setEditingCell, getVal, commitCellEdit }
}
