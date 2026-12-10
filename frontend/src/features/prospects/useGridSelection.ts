import { useEffect, useRef, useState } from 'react'
import { toast } from '../../lib/notify'
import { isEditableField, type GridColumn } from './prospectColumns'
import type { EditingCell } from './useCellEdits'

export type CellRef = { r: number; c: number }

/**
 * Spreadsheet-style cell selection for the Prospect / Warm Lead sheet:
 * click or drag to select a block, Shift extends it, arrow keys and Tab move,
 * Enter/F2 edits the selected cell, Escape clears, and Ctrl/Cmd+C copies the
 * block as tab-separated text.
 */
export const useGridSelection = ({ rows, cols, getVal, editingCell, setEditingCell }: {
  rows: any[]
  cols: GridColumn[]
  getVal: (row: any, field: string) => string
  editingCell: EditingCell | null
  setEditingCell: (cell: EditingCell | null) => void
}) => {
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

  /** Move the selection to a single cell. */
  const selectCell = (r: number, c: number) => {
    setAnchor({ r, c })
    setFocusCell({ r, c })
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
          const row = rows[bounds.r1]
          const col = cols[bounds.c1]
          if (row && col && isEditableField(col.field)) {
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
          const nextR = Math.min(rows.length - 1, currR + 1)
          setFocusCell(prev => prev ? { ...prev, r: nextR } : { r: nextR, c: bounds.c1 })
        } else {
          const currR = focusCell?.r ?? bounds.r2
          const currC = focusCell?.c ?? bounds.c1
          const nextR = Math.min(rows.length - 1, currR + 1)
          selectCell(nextR, currC)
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
          selectCell(nextR, currC)
        }
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        if (event.shiftKey) {
          const currC = focusCell?.c ?? bounds.c2
          const nextC = Math.min(cols.length - 1, currC + 1)
          setFocusCell(prev => prev ? { ...prev, c: nextC } : { r: bounds.r1, c: nextC })
        } else {
          const currR = focusCell?.r ?? bounds.r1
          const currC = focusCell?.c ?? bounds.c2
          const nextC = Math.min(cols.length - 1, currC + 1)
          selectCell(currR, nextC)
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
          selectCell(currR, nextC)
        }
      } else if (event.key === 'Tab') {
        event.preventDefault()
        const currR = focusCell?.r ?? bounds.r1
        const currC = focusCell?.c ?? bounds.c1
        if (event.shiftKey) {
          if (currC > 0) selectCell(currR, currC - 1)
          else if (currR > 0) selectCell(currR - 1, cols.length - 1)
        } else {
          if (currC < cols.length - 1) selectCell(currR, currC + 1)
          else if (currR < rows.length - 1) selectCell(currR + 1, 0)
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [bounds, anchor, focusCell, editingCell, rows, cols, getVal])

  // Ctrl/Cmd+C over the grid copies the selected block, not the whole page.
  useEffect(() => {
    if (!bounds) return
    const onCopy = (event: KeyboardEvent) => {
      if (!(event.key === 'c' && (event.ctrlKey || event.metaKey))) return
      const target = event.target as HTMLElement | null
      // Don't hijack copying out of an input the user is editing.
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return

      const picked = rows.slice(bounds.r1, bounds.r2 + 1)
      const pickedCols = cols.slice(bounds.c1, bounds.c2 + 1)
      const tsv = picked.map(row => pickedCols.map(col => getVal(row, col.field)).join('\t')).join('\n')
      if (!tsv) return
      event.preventDefault()
      navigator.clipboard.writeText(tsv).then(() => {
        const cellCount = picked.length * pickedCols.length
        toast(`Copied ${cellCount} cell${cellCount === 1 ? '' : 's'}.`, 'success')
      }).catch(() => toast('Could not copy to the clipboard.', 'error'))
    }
    window.addEventListener('keydown', onCopy)
    return () => window.removeEventListener('keydown', onCopy)
  }, [bounds, rows, cols, getVal])

  return { anchor, setAnchor, focusCell, setFocusCell, draggingRef, bounds, inSelection, beginSelect, selectCell }
}
