import React, { useState, useEffect } from 'react'
import { api } from '../../lib/api'
import { toast, askConfirm, askReason } from '../../lib/notify'
import { Ic, I } from '../../components/ui/icons'
import Btn from '../../components/ui/Button'
import { Badge } from '../../components/ui/primitives'
import ExportMenu from '../../components/ui/ExportMenu'
import { exportColumns } from '../../lib/exporters'
import type { Screen, BadgeStatus } from '../../app/types'
import { useAnalytics } from '../../hooks/useAnalytics'
import type { PicPerformanceRow } from '../../app/types'
import { ChartSkeleton, ListSkeleton } from '../../components/ui/SkeletonLoader'
import Money from '../../components/ui/Money'

const PICPerformance = () => {
  const analytics = useAnalytics();
  const PIC_DATA: PicPerformanceRow[] = analytics?.charts?.PIC_DATA || [];
  const maxProfit = Math.max(1, ...PIC_DATA.map(p => p.profit))
  return (
  <div className="page-scroll">
    <div className="page-header">
      <div>
        <h1 className="page-title">PIC performance</h1>
        {/* PIC_DATA is computed server-side for the current calendar month only. */}
        <div className="page-desc">Each PIC's activity and results for this calendar month, ranked by gross profit.</div>
      </div>
      <div className="page-actions">
        <ExportMenu filename="pic_performance" data={exportColumns(PIC_DATA, [
          ['Rank', (p: any) => PIC_DATA.indexOf(p) + 1], ['PIC', p => p.name], ['Calls', p => p.calls], ['Emails', p => p.emails],
          ['Texts', p => p.texts], ['Warm leads', p => p.leads], ['Inquiries', p => p.inquiries], ['Quotes', p => p.quotes],
          ['Sales', p => p.sales], ['Units', p => p.units], ['Revenue (USD)', p => p.revenue], ['Gross profit (USD)', p => p.profit],
        ])} />
      </div>
    </div>
    <div className="page-content dash" style={{ paddingTop: 0 }}>
        {!analytics ? (
          <>
            <ChartSkeleton rows={4} />
            <ListSkeleton rows={5} />
          </>
        ) : <>
      <section className="chart-card">
        <div className="chart-header">
          <div>
            <h2 className="chart-title">Gross profit this month</h2>
            <div className="chart-sub" style={{ margin: 0 }}>Bars are relative to the top PIC.</div>
          </div>
        </div>
        {PIC_DATA.map(p => (
          <div key={p.name} className="bar-row">
            <span className="bar-label">{p.name}</span>
            <span className="bar-num"><Money value={p.profit} round /> <span className="muted">· {p.sales} sales · {p.units} units</span></span>
            <span className="bar-track"><span style={{ width: `${(p.profit / maxProfit) * 100}%`, background: 'var(--brand)' }} /></span>
          </div>
        ))}
        {PIC_DATA.length === 0 && <div className="empty-line">No sales recorded yet this month.</div>}
      </section>

      <section className="chart-card flush">
        <div className="card-head"><h2 className="chart-title">Activity and pipeline</h2></div>
        <div style={{ overflowX: 'auto' }}>
          <table className="crm list">
            <thead><tr>
              <th style={{ width: 52 }}>Rank</th><th>PIC</th><th className="r">Calls</th><th className="r">Emails</th>
              <th className="r">Texts</th><th className="r">Warm leads</th><th className="r">Inquiries</th>
              <th className="r">Quotes</th><th className="r">Sales</th><th className="r">Units</th>
              <th className="r">Revenue</th><th className="r">Gross profit</th>
            </tr></thead>
            <tbody>
              {PIC_DATA.map((p, i) => (
                <tr key={p.name}>
                  <td className="muted">{i + 1}</td>
                  <td style={{ fontWeight: 500 }}>{p.name}</td>
                  <td className="r">{p.calls}</td>
                  <td className="r">{p.emails.toLocaleString()}</td>
                  <td className="r">{p.texts}</td>
                  <td className="r">{p.leads}</td>
                  <td className="r">{p.inquiries}</td>
                  <td className="r">{p.quotes}</td>
                  <td className="r">{p.sales}</td>
                  <td className="r">{p.units}</td>
                  <td className="r"><Money value={p.revenue} /></td>
                  <td className="r" style={{ fontWeight: 500 }}><Money value={p.profit} /></td>
                </tr>
              ))}
              {PIC_DATA.length === 0 && <tr><td colSpan={12} style={{ textAlign: 'center', padding: 28, color: 'var(--t4)' }}>No activity recorded yet this month.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
        </>}
    </div>
  </div>
  );
}


export default PICPerformance
