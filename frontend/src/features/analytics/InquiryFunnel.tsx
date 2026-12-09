import React, { useState, useEffect } from 'react'
import RollingNumber from '../../components/ui/RollingNumber'
import { api } from '../../lib/api'
import { toast, askConfirm, askReason } from '../../lib/notify'
import { Ic, I } from '../../components/ui/icons'
import Btn from '../../components/ui/Button'
import { Badge } from '../../components/ui/primitives'
import ExportMenu from '../../components/ui/ExportMenu'
import type { Screen, BadgeStatus } from '../../app/types'
import { useInquiries } from '../../hooks/useInquiries'
import { StatStripSkeleton, ChartSkeleton } from '../../components/ui/SkeletonLoader'

const INQUIRY_FUNNEL_STAGES = [
  { statuses: ['Under Review'], label: 'Under Review', color: '#315EF6' },
  { statuses: ['Quotation Created'], label: 'Quotation Created', color: '#7C3AED' },
  { statuses: ['Converted to Sale'], label: 'Converted to Sale', color: '#059669' },
]

const InquiryFunnel = () => {
  const inquiries = useInquiries(0, 'all')
  const stageCounts = INQUIRY_FUNNEL_STAGES.map(stage => ({
    ...stage,
    count: inquiries.filter(r => stage.statuses.includes(r.status)).length,
  }))
  const total = stageCounts.reduce((sum, s) => sum + s.count, 0)
  const lostCount = inquiries.filter(r => ['Lost', 'Removed'].includes(r.status)).length
  const maxCount = Math.max(1, ...stageCounts.map(s => s.count))

  return (
    <div className="page-scroll">
      <div className="page-header">
        <div>
          <h1 className="page-title">Inquiry funnel</h1>
          <div className="page-desc">Where {total} tracked inquiries stand today, stage by stage.</div>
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
          <div className="stat-cell"><div className="stat-label">Tracked inquiries</div><div className="stat-value"><RollingNumber value={total.toLocaleString()} /></div></div>
          <div className="stat-cell"><div className="stat-label"><span className="status ok">Converted to sale</span></div><div className="stat-value"><RollingNumber value={stageCounts[stageCounts.length - 1].count.toLocaleString()} /></div></div>
          <div className="stat-cell"><div className="stat-label"><span className="status bad">Lost or removed</span></div><div className="stat-value"><RollingNumber value={lostCount.toLocaleString()} /></div></div>
        </div>
        <section className="chart-card">
          <div className="chart-header">
            <div>
              <h2 className="chart-title">By stage</h2>
              <div className="chart-sub" style={{ margin: 0 }}>Share of all tracked inquiries at each stage.</div>
            </div>
          </div>
          {stageCounts.map((s, i) => {
            const pctOfMax = (s.count / maxCount) * 100
            const pctOfTotal = total > 0 ? (s.count / total) * 100 : 0
            return (
              <div key={s.label} className="bar-row funnel-row">
                <span className="bar-label"><span className="muted" style={{ width: 16 }}>{i + 1}</span>{s.label}</span>
                <span className="bar-num"><RollingNumber value={s.count} /> <span className="muted">· {pctOfTotal.toFixed(0)}%</span></span>
                <span className="bar-track"><span style={{ width: `${pctOfMax}%`, minWidth: s.count > 0 ? 4 : 0, background: 'var(--brand)' }} /></span>
              </div>
            )
          })}
        </section>
        </>}
      </div>
    </div>
  )
}


export default InquiryFunnel
