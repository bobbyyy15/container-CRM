import React, { useState, useEffect } from 'react'
import { api } from '../../lib/api'
import { toast, askConfirm, askReason } from '../../lib/notify'
import { Ic, I } from '../../components/ui/icons'
import Btn from '../../components/ui/Button'
import { Badge, ChipPIC, RankBadge } from '../../components/ui/primitives'
import ExportMenu from '../../components/ui/ExportMenu'
import { exportColumns } from '../../lib/exporters'
import type { Screen, BadgeStatus } from '../../app/types'
import { useCustomers } from '../../hooks/useCustomers'
import { TableSkeleton } from '../../components/ui/SkeletonLoader'
import Money from '../../components/ui/Money'

const BestClients = () => {
  const [search, setSearch] = useState('')
  const customers = useCustomers('All', search)
  const ranked = [...customers].sort((a, b) => b.profit - a.profit)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Best clients</h1>
          <div className="page-desc">Every customer, ranked by the gross profit they've brought in.</div>
        </div>
        <div className="page-actions">
          <ExportMenu filename="best-clients" data={exportColumns(ranked, [
            ['Rank', (_c: any) => ranked.indexOf(_c) + 1], ['Company', c => c.co], ['Contact', c => c.contact], ['PIC', c => c.pic],
            ['Sales', c => c.sales], ['Units', c => c.units], ['Revenue (USD)', c => c.revenue],
            ['Gross profit (USD)', c => c.profit], ['Last purchase', c => c.last], ['Status', c => c.status],
          ])} />
        </div>
      </div>
      <div className="toolbar">
        <div className="search-field"><Ic n={I.search} size={13} /><input placeholder="Search clients…" aria-label="Search clients" value={search} onChange={e => setSearch(e.target.value)} /></div>
        <div className="toolbar-right">
          <span className="count-label">{ranked.length.toLocaleString()} clients</span>
        </div>
      </div>
      <div className="table-wrap">
        <table className="crm list">
          <thead><tr>
            <th style={{ width: 60 }}>Rank</th><th>Company</th><th>Contact</th><th>PIC</th>
            <th className="r">Sales</th><th className="r">Units</th><th className="r">Revenue</th>
            <th className="r">Gross profit</th><th>Last purchase</th><th>Status</th>
          </tr></thead>
          {customers.loading && ranked.length === 0 ? <TableSkeleton rows={10} cols={10} /> : (
          <tbody>
            {ranked.map((c, i) => (
              <tr key={c.id}>
                <td><RankBadge index={i} /></td>
                <td className="trunc" title={c.co} style={{ fontWeight: 500, maxWidth: 260 }}>{c.co}</td>
                <td>{c.contact}</td>
                <td><ChipPIC label={c.pic} /></td>
                <td className="r">{c.sales}</td>
                <td className="r">{c.units}</td>
                <td className="r"><Money value={c.revenue} /></td>
                <td className="r" style={{ fontWeight: 500 }}><Money value={c.profit} /></td>
                <td className="muted">{c.last}</td>
                <td><Badge status={c.status as BadgeStatus} /></td>
              </tr>
            ))}
            {ranked.length === 0 && (
              <tr><td colSpan={10} style={{ textAlign: 'center', padding: 30, color: 'var(--t4)' }}>No customers with a purchase history yet.</td></tr>
            )}
          </tbody>
          )}
        </table>
      </div>
    </div>
  )
}

// ─── Inquiry Funnel ───────────────────────────────────────────────────────────


export default BestClients
