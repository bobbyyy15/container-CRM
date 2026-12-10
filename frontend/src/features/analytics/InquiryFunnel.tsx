import React, { useMemo } from 'react'
import RollingNumber from '../../components/ui/RollingNumber'
import { useInquiries } from '../../hooks/useInquiries'
import { StatStripSkeleton, ChartSkeleton } from '../../components/ui/SkeletonLoader'

/** Open stages, in the order an inquiry moves through them. */
const INQUIRY_FUNNEL_STAGES = [
  { statuses: ['Pending Validation'], label: 'Pending Validation', color: '#D97706' },
  { statuses: ['Under Review'], label: 'Under Review', color: '#315EF6' },
  { statuses: ['Quotation Created', 'Quotation Rejected'], label: 'Quoted', color: '#7C3AED' },
  { statuses: ['Converted to Sale'], label: 'Converted to Sale', color: '#059669' },
]

/** How an inquiry can end without a sale. */
const CLOSED_STATUSES = ['Validation Rejected', 'Lost', 'Removed']

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0)

const InquiryFunnel = ({ role }: { role?: string }) => {
  const isAdmin = role === 'admin'
  // Every inquiry, closed ones included -- for an admin, every PIC's.
  const inquiries = useInquiries(0, 'all', isAdmin ? 'all' : undefined)

  const stageCounts = INQUIRY_FUNNEL_STAGES.map(stage => ({
    ...stage,
    count: inquiries.filter(r => stage.statuses.includes(r.status)).length,
  }))
  const converted = stageCounts[stageCounts.length - 1].count
  const closedCount = inquiries.filter(r => CLOSED_STATUSES.includes(r.status)).length
  const total = inquiries.length
  const maxCount = Math.max(1, ...stageCounts.map(s => s.count))

  // Why inquiries were lost or turned down, most frequent first.
  const lossReasons = useMemo(() => {
    const counts = new Map<string, number>()
    for (const r of inquiries) {
      if (!['Lost', 'Validation Rejected', 'Quotation Rejected'].includes(r.status) || !r.rejectionReason) continue
      const reason = r.rejectionReason.trim()
      counts.set(reason, (counts.get(reason) ?? 0) + 1)
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10)
  }, [inquiries])

  // Inquiries that asked for something out of the ordinary, and how they turned out
  // compared with the rest.
  const special = useMemo(() => {
    const withSpecial = inquiries.filter(r => r.specialRequirements)
    const others = inquiries.filter(r => !r.specialRequirements)
    const outcome = (rows: any[]) => ({
      total: rows.length,
      converted: rows.filter(r => r.status === 'Converted to Sale').length,
      closed: rows.filter(r => CLOSED_STATUSES.includes(r.status)).length,
    })
    return { mine: outcome(withSpecial), rest: outcome(others), recent: withSpecial.slice(0, 6) }
  }, [inquiries])

  const scopeNote = isAdmin ? 'Every PIC' : 'Your inquiries'

  return (
    <div className="page-scroll">
      <div className="page-header">
        <div>
          <h1 className="page-title">Inquiry funnel</h1>
          <div className="page-desc">{scopeNote}: where {total.toLocaleString()} inquiries stand today, stage by stage, and why the rest closed.</div>
        </div>
      </div>
      <div className="page-content dash" style={{ paddingTop: 0 }}>
        {inquiries.loading && inquiries.length === 0 ? (
          <>
            <StatStripSkeleton count={3} sub={false} />
            <ChartSkeleton rows={6} />
          </>
        ) : <>
        <div className="stat-strip" aria-label="Funnel totals">
          <div className="stat-cell"><div className="stat-label">All inquiries</div><div className="stat-value"><RollingNumber value={total.toLocaleString()} /></div></div>
          <div className="stat-cell"><div className="stat-label"><span className="status ok">Converted to sale</span></div><div className="stat-value"><RollingNumber value={converted.toLocaleString()} /> <span className="muted" style={{ fontSize: 13 }}>{pct(converted, total)}%</span></div></div>
          <div className="stat-cell"><div className="stat-label"><span className="status bad">Lost, rejected or removed</span></div><div className="stat-value"><RollingNumber value={closedCount.toLocaleString()} /> <span className="muted" style={{ fontSize: 13 }}>{pct(closedCount, total)}%</span></div></div>
        </div>
        <section className="chart-card">
          <div className="chart-header">
            <div>
              <h2 className="chart-title">By stage</h2>
              <div className="chart-sub" style={{ margin: 0 }}>Share of all inquiries at each open stage.</div>
            </div>
          </div>
          {stageCounts.map((s, i) => {
            const pctOfMax = (s.count / maxCount) * 100
            return (
              <div key={s.label} className="bar-row funnel-row">
                <span className="bar-label"><span className="muted" style={{ width: 16 }}>{i + 1}</span>{s.label}</span>
                <span className="bar-num"><RollingNumber value={s.count} /> <span className="muted">· {pct(s.count, total)}%</span></span>
                <span className="bar-track"><span style={{ width: `${pctOfMax}%`, minWidth: s.count > 0 ? 4 : 0, background: s.color }} /></span>
              </div>
            )
          })}
        </section>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
          <section className="chart-card" style={{ padding: 0, overflow: 'hidden' }}>
            <div className="chart-header" style={{ padding: '16px 20px 8px' }}>
              <div>
                <h2 className="chart-title">Loss reasons</h2>
                <div className="chart-sub" style={{ margin: 0 }}>Lost, validation-rejected and quote-rejected inquiries, by the reason given.</div>
              </div>
            </div>
            <table className="crm list">
              <thead><tr><th>Reason</th><th className="r">Inquiries</th></tr></thead>
              <tbody>
                {lossReasons.map(([reason, count]) => (
                  <tr key={reason}><td className="trunc" title={reason}>{reason}</td><td className="r mono">{count}</td></tr>
                ))}
                {lossReasons.length === 0 && (
                  <tr><td colSpan={2} className="empty-line" style={{ textAlign: 'center', padding: 18 }}>No reasons recorded yet.</td></tr>
                )}
              </tbody>
            </table>
          </section>
          <section className="chart-card" style={{ padding: 0, overflow: 'hidden' }}>
            <div className="chart-header" style={{ padding: '16px 20px 8px' }}>
              <div>
                <h2 className="chart-title">Special arrangements</h2>
                <div className="chart-sub" style={{ margin: 0 }}>Inquiries with special requirements, against the rest.</div>
              </div>
            </div>
            <table className="crm list">
              <thead><tr><th><span className="sr-only">Group</span></th><th className="r">Inquiries</th><th className="r">Converted</th><th className="r">Closed</th></tr></thead>
              <tbody>
                {([['With special requirements', special.mine], ['Without', special.rest]] as const).map(([label, o]) => (
                  <tr key={label}>
                    <td>{label}</td>
                    <td className="r mono">{o.total}</td>
                    <td className="r mono">{o.converted} <span className="muted">({pct(o.converted, o.total)}%)</span></td>
                    <td className="r mono">{o.closed} <span className="muted">({pct(o.closed, o.total)}%)</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {special.recent.length > 0 && (
              <div style={{ padding: '10px 20px 14px', borderTop: '1px solid var(--border-s)' }}>
                <div className="stat-label" style={{ marginBottom: 6 }}>Most recent</div>
                {special.recent.map(r => (
                  <div key={r.id} style={{ fontSize: 13, color: 'var(--t2)', padding: '3px 0', display: 'flex', gap: 8 }}>
                    <span className="mono muted">{r.ref}</span>
                    <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.specialRequirements}>{r.specialRequirements}</span>
                    <span className="muted">{r.status}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
        </>}
      </div>
    </div>
  )
}

export default InquiryFunnel
