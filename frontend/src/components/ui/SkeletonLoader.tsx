import React from 'react'

/**
 * Loading placeholders. Each one is built from the same classes as the real
 * component it stands in for (40px table rows, stat-strip cells, chart cards,
 * list rows), so nothing shifts when the data arrives.
 *
 * `.skeleton` fades in after a short delay, so loads that finish quickly never
 * flash a placeholder, and its shimmer moves a transform-only highlight.
 */

// Fixed, varied bar widths so placeholder rows look like text, not a grid of
// identical blocks, and stay stable across re-renders.
const WIDTHS = [62, 44, 78, 53, 70, 38, 84, 57, 66, 48]
const widthAt = (row: number, col: number) => `${WIDTHS[(row * 3 + col) % WIDTHS.length]}%`

export interface SkeletonProps {
  width?: string | number
  height?: string | number
  borderRadius?: string | number
  className?: string
  style?: React.CSSProperties
}

export const Skeleton: React.FC<SkeletonProps> = ({ width = '100%', height = 12, borderRadius, className = '', style = {} }) => (
  <span
    className={`skeleton ${className}`}
    aria-hidden="true"
    style={{ width, height, borderRadius, ...style }}
  />
)

export interface TableSkeletonProps {
  rows?: number
  cols?: number
  asTable?: boolean
  columnWidths?: (string | number)[]
  rowHeight?: number
}

/** Rows for a `table.crm`. Rendered as a <tbody>, or as div rows for the prospect grid. */
export const TableSkeleton: React.FC<TableSkeletonProps> = ({ rows = 8, cols = 6, asTable = true, columnWidths = [] }) => {
  const rowList = Array.from({ length: rows })
  const colList = Array.from({ length: cols })

  if (asTable) {
    return (
      <tbody className="skeleton-body" aria-busy="true" aria-label="Loading" data-testid="table-skeleton">
        {rowList.map((_, ri) => (
          <tr key={ri}>
            {colList.map((_, ci) => (
              <td key={ci} style={{ width: columnWidths[ci] || undefined }}>
                <Skeleton width={widthAt(ri, ci)} />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    )
  }

  // Div rows for the ProspectSheet spreadsheet grid.
  return (
    <div className="skeleton-grid" aria-busy="true" aria-label="Loading" data-testid="grid-skeleton">
      {rowList.map((_, ri) => (
        // With real column widths, cells line up with the header (12px inset like a grid cell).
        <div key={ri} className="skeleton-grid-row" style={columnWidths.length ? { gap: 0, padding: 0 } : undefined}>
          {colList.map((_, ci) => (
            <div key={ci} style={{ width: columnWidths[ci] || 150, minWidth: columnWidths[ci] || 150, flexShrink: 0, boxSizing: 'border-box', padding: columnWidths.length ? '0 12px' : undefined }}>
              <Skeleton width={widthAt(ri, ci)} />
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

/** A stat strip with `count` cells. Pass `inPage` for the full-width list-page variant. */
export const StatStripSkeleton: React.FC<{ count?: number; inPage?: boolean; sub?: boolean }> = ({ count = 4, inPage, sub = true }) => (
  <div className={`stat-strip${inPage ? ' in-page' : ''}`} aria-busy="true" aria-label="Loading">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="stat-cell">
        <div className="stat-label"><Skeleton width={`${40 + (i * 13) % 30}%`} height={11} /></div>
        <div className="stat-value"><Skeleton width={`${34 + (i * 17) % 26}%`} height={20} /></div>
        {sub && <div className="stat-sub"><Skeleton width={`${46 + (i * 11) % 28}%`} height={10} /></div>}
      </div>
    ))}
  </div>
)

/** A chart card: title, sub-line and either bar rows or a plain chart area. */
export const ChartSkeleton: React.FC<{ rows?: number; chart?: boolean; height?: number }> = ({ rows = 5, chart, height = 220 }) => (
  <section className="chart-card" aria-busy="true" aria-label="Loading">
    <Skeleton width="38%" height={13} />
    <Skeleton width="56%" height={10} style={{ marginTop: 8, marginBottom: 18 }} />
    {chart
      ? <Skeleton width="100%" height={height} borderRadius={8} />
      : Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="skeleton-bar-row">
          <Skeleton width={`${26 + (i * 9) % 20}%`} height={11} />
          <Skeleton width={`${88 - (i * 13) % 50}%`} height={8} />
        </div>
      ))}
  </section>
)

/** A flush card of list rows (title + right-hand figure). */
export const ListSkeleton: React.FC<{ rows?: number; title?: boolean }> = ({ rows = 5, title = true }) => (
  <section className="chart-card flush" aria-busy="true" aria-label="Loading">
    {title && <div className="card-head"><Skeleton width="42%" height={13} /></div>}
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="list-row">
        <Skeleton width={widthAt(i, 0)} height={11} style={{ maxWidth: '60%' }} />
        <Skeleton width={36} height={11} />
      </div>
    ))}
  </section>
)

/** Header placeholder plus a dashboard-style body, for screens that load before they can draw their header. */
export const DashPageSkeleton: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="page-scroll" aria-busy="true" aria-label="Loading">
    <div className="page-header">
      <div style={{ width: '100%' }}>
        <Skeleton width={180} height={20} />
        <Skeleton width={300} height={11} style={{ marginTop: 10 }} />
      </div>
    </div>
    <div className="page-content dash" style={{ paddingTop: 0 }}>{children}</div>
  </div>
)

/** Kept for older call sites: a row of small stat cards. */
export const CardSkeleton: React.FC<{ count?: number }> = ({ count = 4 }) => <StatStripSkeleton count={count} />

/**
 * Whole-page placeholder: header, stat strip and table. Used while a screen's
 * code is still loading, so the shell never shows a bare spinner.
 */
export const PageSkeleton: React.FC = () => (
  <div className="page-skeleton" aria-busy="true" aria-label="Loading">
    <div className="page-header">
      <div style={{ width: '100%' }}>
        <Skeleton width={180} height={20} />
        <Skeleton width={300} height={11} style={{ marginTop: 10 }} />
      </div>
    </div>
    <StatStripSkeleton count={4} inPage />
    <div className="table-wrap">
      <table className="crm list">
        <thead><tr>{Array.from({ length: 6 }).map((_, i) => <th key={i}><Skeleton width={`${30 + (i * 11) % 30}%`} height={10} /></th>)}</tr></thead>
        <TableSkeleton rows={10} cols={6} />
      </table>
    </div>
  </div>
)

export default Skeleton
