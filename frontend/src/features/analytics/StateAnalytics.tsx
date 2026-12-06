import React, { useMemo, useState } from 'react'
import { useProspects } from '../../hooks/useProspects'
import { useCustomers } from '../../hooks/useCustomers'
import { formatStateAbbr, STATE_PROVINCE_OPTIONS } from '../../lib/places'
import { TableSkeleton } from '../../components/ui/SkeletonLoader'
import ExportMenu from '../../components/ui/ExportMenu'

type StateRow = {
  code: string
  name: string
  country: string
  proceed: number
  active: number
  floating: number
  units: number
  profit: number
}

type SortKey = 'proceed' | 'active' | 'units' | 'profit'

const placeFor = (value: unknown) => {
  const code = formatStateAbbr(value)
  const option = STATE_PROVINCE_OPTIONS.find(s => s.code === code)
  return option
    ? { code: option.code, name: option.name, country: option.country }
    : { code: code || '—', name: code ? String(value) : 'Not recorded', country: '' }
}

/**
 * Where the opportunity is and where the customers are, by state / province:
 * Proceed prospects still eligible for outreach, next to Active and Floating customer
 * accounts and what they have bought. Admins see the company; everyone else their own PIC.
 */
const StateAnalytics = ({ role }: { role?: string }) => {
  const isAdmin = role === 'admin'
  const [sortKey, setSortKey] = useState<SortKey>('proceed')
  const prospects = useProspects(0, 'active', true, isAdmin ? 'all' : undefined)
  const customers = useCustomers('All')

  const rows = useMemo(() => {
    const byState = new Map<string, StateRow>()
    const rowFor = (value: unknown) => {
      const place = placeFor(value)
      const existing = byState.get(place.code)
      if (existing) return existing
      const created: StateRow = { ...place, proceed: 0, active: 0, floating: 0, units: 0, profit: 0 }
      byState.set(place.code, created)
      return created
    }
    for (const p of prospects) {
      if (p.cat === 'Proceed') rowFor(p.state).proceed++
    }
    for (const c of customers) {
      const row = rowFor(c.state === '-' ? '' : c.state)
      if (c.status === 'Active') row.active++
      else if (c.status === 'Floating') row.floating++
      row.units += Number(c.units) || 0
      row.profit += Number(c.profit) || 0
    }
    return [...byState.values()].sort((a, b) => b[sortKey] - a[sortKey] || a.name.localeCompare(b.name))
  }, [prospects, customers, sortKey])

  const totals = rows.reduce((t, r) => ({
    proceed: t.proceed + r.proceed, active: t.active + r.active, floating: t.floating + r.floating,
    units: t.units + r.units, profit: t.profit + r.profit,
  }), { proceed: 0, active: 0, floating: 0, units: 0, profit: 0 })
  const maxProceed = Math.max(1, ...rows.map(r => r.proceed))
  const loading = prospects.loading || customers.loading

  const sortHeader = (key: SortKey, label: string) => (
    <th className="r" style={{ cursor: 'pointer', color: sortKey === key ? 'var(--brand)' : undefined }} onClick={() => setSortKey(key)} aria-sort={sortKey === key ? 'descending' : 'none'}>
      {label}{sortKey === key ? ' ↓' : ''}
    </th>
  )

  return (
    <div className="page-scroll">
      <div className="page-content">
        <div className="page-header" style={{ padding: 0, border: 'none', marginBottom: 16 }}>
          <div>
            <div className="page-title">State / Province Analytics</div>
            <div className="page-desc">
              {isAdmin ? 'Company-wide.' : 'Your records only.'} Proceed prospects are those still eligible for outreach; Active customers bought in the last 3 months, Floating ones earlier.
            </div>
          </div>
          <ExportMenu filename="state-analytics" data={rows.map(r => ({
            'State / Province': r.name, Country: r.country, 'Proceed prospects': r.proceed,
            'Active customers': r.active, 'Floating customers': r.floating, 'Units bought': r.units, 'Gross profit': r.profit,
          }))} />
        </div>
        <div className="card" style={{ overflow: 'hidden' }}>
          {loading && rows.length === 0 ? <TableSkeleton rows={8} cols={7} /> : (
            <table className="crm" style={{ width: '100%' }}>
              <thead><tr>
                <th>State / Province</th><th>Country</th>
                {sortHeader('proceed', 'Proceed Prospects')}
                {sortHeader('active', 'Active Customers')}
                <th className="r">Floating</th>
                {sortHeader('units', 'Units Bought')}
                {sortHeader('profit', 'Gross Profit')}
              </tr></thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.code}>
                    <td style={{ fontWeight: 600, fontSize: 12.5 }}>{r.name}</td>
                    <td style={{ fontSize: 12, color: 'var(--t3)' }}>{r.country || '—'}</td>
                    <td className="r">
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8 }}>
                        <div style={{ width: 80, height: 6, background: 'var(--s2)', borderRadius: 3, overflow: 'hidden' }}>
                          <div style={{ width: `${(r.proceed / maxProceed) * 100}%`, height: '100%', background: 'var(--brand)' }} />
                        </div>
                        <span className="mono bold">{r.proceed.toLocaleString()}</span>
                      </div>
                    </td>
                    <td className="r mono" style={{ color: r.active ? 'var(--green)' : 'var(--t4)', fontWeight: 700 }}>{r.active}</td>
                    <td className="r mono" style={{ color: 'var(--t3)' }}>{r.floating}</td>
                    <td className="r mono">{r.units.toLocaleString()}</td>
                    <td className="r profit-cell">${r.profit.toLocaleString()}</td>
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr><td colSpan={7} style={{ textAlign: 'center', padding: 30, color: 'var(--t4)', fontSize: 13 }}>No prospects or customers yet.</td></tr>
                )}
              </tbody>
              {rows.length > 0 && (
                <tfoot><tr style={{ fontWeight: 700 }}>
                  <td colSpan={2} style={{ padding: '10px 14px' }}>Total</td>
                  <td className="r mono">{totals.proceed.toLocaleString()}</td>
                  <td className="r mono">{totals.active}</td>
                  <td className="r mono">{totals.floating}</td>
                  <td className="r mono">{totals.units.toLocaleString()}</td>
                  <td className="r profit-cell">${totals.profit.toLocaleString()}</td>
                </tr></tfoot>
              )}
            </table>
          )}
        </div>
      </div>
    </div>
  )
}

export default StateAnalytics
