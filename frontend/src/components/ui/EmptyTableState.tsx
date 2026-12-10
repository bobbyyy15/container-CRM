import React, { useEffect, useRef, useState } from 'react'
import { Ic, I } from './icons'
import Btn from './Button'

/**
 * The placeholder every grid shows when it has no rows.
 *
 * `colSpan` renders it as a full-width table row; leaving it off returns the bare
 * block, for the grids built out of divs rather than a <table> (ProspectSheet).
 *
 * Wide grids scroll sideways inside `.table-wrap`, so a message centred across every
 * column lands off-screen. The block is pinned to the left edge of that scroll area
 * and sized to its visible width, which keeps it centred on what the user can see.
 */
const EmptyTableState = ({
  icon,
  title = 'No records found',
  subtitle = 'There are no items matching your current filters or search criteria.',
  actionLabel,
  onAction,
  colSpan,
}: {
  icon?: string
  title?: string
  subtitle?: string
  actionLabel?: string
  onAction?: () => void
  colSpan?: number
}) => {
  const ref = useRef<HTMLDivElement>(null)
  const [visibleWidth, setVisibleWidth] = useState(0)
  useEffect(() => {
    const wrap = ref.current?.closest<HTMLElement>('.table-wrap')
    if (!wrap) return
    const ro = new ResizeObserver(() => setVisibleWidth(wrap.clientWidth))
    ro.observe(wrap)
    return () => ro.disconnect()
  }, [])

  const content = (
    <div ref={ref} style={{
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      padding: '48px 24px', textAlign: 'center', color: 'var(--t3)',
      position: 'sticky', left: 0, width: visibleWidth || '100%', boxSizing: 'border-box',
      // Table cells don't wrap; without this a long subtitle runs off to the right.
      whiteSpace: 'normal',
    }}>
      <div style={{
        width: 48, height: 48, borderRadius: '50%', background: 'var(--s2)',
        border: '1px solid var(--border-s)', display: 'flex', alignItems: 'center',
        justifyContent: 'center', color: 'var(--t4)', marginBottom: 14,
      }}>
        <Ic n={icon || I.inbox} size={22} />
      </div>
      <div style={{ fontSize: 14.5, fontWeight: 600, color: 'var(--t1)', marginBottom: 6 }}>{title}</div>
      {subtitle && (
        <div style={{
          fontSize: 12.5, color: 'var(--t3)', maxWidth: 420, lineHeight: 1.5,
          marginBottom: actionLabel && onAction ? 16 : 0,
        }}>
          {subtitle}
        </div>
      )}
      {actionLabel && onAction && <Btn variant="secondary" sm onClick={onAction}>{actionLabel}</Btn>}
    </div>
  )

  if (colSpan !== undefined) {
    return (
      <tr>
        <td colSpan={colSpan} style={{ padding: 0, border: 'none', background: 'transparent' }}>
          {content}
        </td>
      </tr>
    )
  }
  return content
}

export default EmptyTableState
