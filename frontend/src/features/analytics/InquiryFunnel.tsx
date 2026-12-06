import React, { useMemo } from 'react'
import { useInquiries } from '../../hooks/useInquiries'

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
      <div className="page-content">
        <div className="page-header" style={{ padding: 0, border: 'none', marginBottom: 16 }}>
          <div>
            <div className="page-title">Inquiry Funnel</div>
            <div className="page-desc">{scopeNote}: where {total.toLocaleString()} inquiries stand today, stage by stage, and why the rest closed.</div>
          </div>
        </div>
        <div className="card" style={{ padding: 24, marginBottom: 16 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {stageCounts.map((s, i) => {
              const pctOfMax = (s.count / maxCount) * 100
              return (
                <div key={s.label}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
                    <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--t2)' }}>{i + 1}. {s.label}</span>
                    <span style={{ fontSize: 12.5, fontWeight: 700, fontFamily: 'var(--mono)', color: 'var(--t1)' }}>{s.count} <span style={{ color: 'var(--t4)', fontWeight: 500 }}>({pct(s.count, total)}%)</span></span>
                  </div>
                  <div style={{ height: 22, borderRadius: 6, background: 'var(--s2)', overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${pctOfMax}%`, background: s.color, borderRadius: 6, transition: 'width 0.3s ease', minWidth: s.count > 0 ? 4 : 0 }} />
                  </div>
                </div>
              )
            })}
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 16 }}>
          <div className="card" style={{ padding: 18, textAlign: 'center' }}>
            <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--t4)', textTransform: 'uppercase', letterSpacing: 0.3, marginBottom: 6 }}>All Inquiries</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--t1)', fontFamily: 'var(--mono)' }}>{total}</div>
          </div>
          <div className="card" style={{ padding: 18, textAlign: 'center' }}>
            <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--t4)', textTransform: 'uppercase', letterSpacing: 0.3, marginBottom: 6 }}>Converted to Sale</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--green)', fontFamily: 'var(--mono)' }}>{converted} <span style={{ fontSize: 13, color: 'var(--t4)' }}>{pct(converted, total)}%</span></div>
          </div>
          <div className="card" style={{ padding: 18, textAlign: 'center' }}>
            <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--t4)', textTransform: 'uppercase', letterSpacing: 0.3, marginBottom: 6 }}>Lost / Rejected / Removed</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--red)', fontFamily: 'var(--mono)' }}>{closedCount} <span style={{ fontSize: 13, color: 'var(--t4)' }}>{pct(closedCount, total)}%</span></div>
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div className="card" style={{ overflow: 'hidden' }}>
            <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border-s)' }}>
              <div className="chart-title">Loss Reasons</div>
              <div className="chart-sub" style={{ marginBottom: 0 }}>Lost, validation-rejected and quote-rejected inquiries, by the reason given</div>
            </div>
            <table className="crm" style={{ width: '100%' }}>
              <thead><tr><th>Reason</th><th className="r">Inquiries</th></tr></thead>
              <tbody>
                {lossReasons.map(([reason, count]) => (
                  <tr key={reason}><td style={{ fontSize: 12.5 }}>{reason}</td><td className="r mono bold">{count}</td></tr>
                ))}
                {lossReasons.length === 0 && (
                  <tr><td colSpan={2} style={{ textAlign: 'center', padding: 18, color: 'var(--t4)', fontSize: 12 }}>No reasons recorded yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="card" style={{ overflow: 'hidden' }}>
            <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border-s)' }}>
              <div className="chart-title">Special Arrangements</div>
              <div className="chart-sub" style={{ marginBottom: 0 }}>Inquiries with special requirements, against the rest</div>
            </div>
            <table className="crm" style={{ width: '100%' }}>
              <thead><tr><th></th><th className="r">Inquiries</th><th className="r">Converted</th><th className="r">Closed</th></tr></thead>
              <tbody>
                {([['With special requirements', special.mine], ['Without', special.rest]] as const).map(([label, o]) => (
                  <tr key={label}>
                    <td style={{ fontSize: 12.5, fontWeight: 600 }}>{label}</td>
                    <td className="r mono">{o.total}</td>
                    <td className="r mono" style={{ color: 'var(--green)' }}>{o.converted} <span style={{ color: 'var(--t4)' }}>({pct(o.converted, o.total)}%)</span></td>
                    <td className="r mono" style={{ color: 'var(--red)' }}>{o.closed} <span style={{ color: 'var(--t4)' }}>({pct(o.closed, o.total)}%)</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {special.recent.length > 0 && (
              <div style={{ padding: '10px 18px 14px', borderTop: '1px solid var(--border-s)' }}>
                <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--t4)', textTransform: 'uppercase', marginBottom: 6 }}>Most recent</div>
                {special.recent.map(r => (
                  <div key={r.id} style={{ fontSize: 12, color: 'var(--t2)', padding: '3px 0', display: 'flex', gap: 8 }}>
                    <span className="mono" style={{ color: 'var(--t4)' }}>{r.ref}</span>
                    <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.specialRequirements}>{r.specialRequirements}</span>
                    <span style={{ color: 'var(--t3)' }}>{r.status}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export default InquiryFunnel
