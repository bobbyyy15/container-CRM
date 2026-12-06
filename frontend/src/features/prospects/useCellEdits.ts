import { useState } from 'react'
import { api } from '../../lib/api'
import { toast } from '../../lib/notify'
import { formatPhoneNumber, hasAtSymbol } from '../../lib/formatters'
import {
  formatCountryAbbr,
  formatStateAbbr,
  formatCityTitleCase,
  getCountryForState,
  lookupCity,
} from '../../lib/places'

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
 */
export const useCellEdits = ({ mode, rows, onReload }: {
  mode: 'prospect' | 'warm'
  rows: any[]
  /** Called after a failed save so the list refetches the server's values. */
  onReload: () => void
}) => {
  const [localOverrides, setLocalOverrides] = useState<Record<string, Record<string, any>>>({})
  const [editingCell, setEditingCell] = useState<EditingCell | null>(null)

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
      onReload();
    }
  };

  return { localOverrides, editingCell, setEditingCell, getVal, commitCellEdit }
}
