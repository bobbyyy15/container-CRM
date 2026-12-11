import { BarChart, Bar, AreaChart, Area, LineChart, Line, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import RollingNumber from '../../components/ui/RollingNumber'
import React, { useState, useEffect } from 'react'
import { api } from '../../lib/api'
import { toast, askConfirm, askReason } from '../../lib/notify'
import { Ic, I } from '../../components/ui/icons'
import Btn from '../../components/ui/Button'
import { Badge } from '../../components/ui/primitives'
import ExportMenu from '../../components/ui/ExportMenu'
import type { Screen, BadgeStatus } from '../../app/types'
import { useAnalytics } from '../../hooks/useAnalytics'
import type { ProfitChartPoint } from '../../app/types'
import { StatStripSkeleton, ChartSkeleton } from '../../components/ui/SkeletonLoader'
import RateNote from '../../components/ui/RateNote';
import { useMoney } from '../../lib/money';

const ProfitAnalytics = () => {
  const analytics = useAnalytics('all');
  const profitChartData: ProfitChartPoint[] = analytics?.charts?.profitChartData || [];
  const revenue = analytics?.metrics?.total_revenue ?? 0;
  const grossProfit = analytics?.metrics?.total_gross_profit ?? 0;
  // Buying cost isn't returned separately -- it's the difference by definition, since
  // gross_profit is computed as revenue - buying_cost when a sale is recorded.
  const buyingCost = revenue - grossProfit;
  const margin = analytics?.metrics?.profit_margin ?? 0;
  const money = useMoney();
  return (
  <div className="page-scroll">
    <div className="page-header">
      <div>
        <h1 className="page-title">Profit</h1>
        {/* All-time totals, not year-scoped. */}
        <div className="page-desc">All-time revenue, cost and gross profit across every recorded sale.</div>
      </div>
    </div>
    <div className="page-content dash" style={{ paddingTop: 0 }}>
        {!analytics ? (
          <>
            <StatStripSkeleton count={4} sub={false} />
            <ChartSkeleton chart height={240} />
          </>
        ) : <>
      <div className="stat-strip" aria-label="All-time totals">
        {[
          { label: 'Gross profit', val: money.primary(grossProfit, { round: true }), alt: money.secondary(grossProfit, { round: true }) },
          { label: 'Revenue', val: money.primary(revenue, { round: true }), alt: money.secondary(revenue, { round: true }) },
          { label: 'Buying cost', val: money.primary(buyingCost, { round: true }), alt: money.secondary(buyingCost, { round: true }) },
          { label: 'Profit margin', val: `${margin.toFixed(1)}%` },
        ].map(k => (
          <div key={k.label} className="stat-cell">
            <div className="stat-label">{k.label}</div>
            <div className="stat-value"><RollingNumber value={k.val} />{k.alt && <span className="stat-alt">{k.alt}</span>}</div>
          </div>
        ))}
      </div>
      <section className="chart-card">
        <div className="chart-header">
          <div>
            <h2 className="chart-title">Revenue and gross profit by month</h2>
            <div className="chart-sub" style={{ margin: 0 }}>
              <span className="status" style={{ marginRight: 14 }}><span className="sr-only">Line: </span>Revenue</span>
              <span className="status info">Gross profit</span>
            </div>
          </div>
        </div>
        <ResponsiveContainer width="100%" height={240}>
          <AreaChart data={profitChartData} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="var(--border-s)" vertical={false} />
            <XAxis dataKey="m" tick={{ fontSize: 12, fill: 'var(--t4)' }} axisLine={false} tickLine={false} />
            <YAxis tick={{ fontSize: 12, fill: 'var(--t4)' }} axisLine={false} tickLine={false} tickFormatter={(v: any) => money.axis(v)} width={44} />
            <Tooltip contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 13 }} formatter={(v: any, name: any) => [money.text(Number(v), { round: true }), name]} />
            <Area type="monotone" dataKey="revenue" stroke="var(--t4)" fill="transparent" strokeWidth={1.5} name="Revenue" />
            <Area type="monotone" dataKey="profit" stroke="var(--brand)" fill="var(--brand-bg)" strokeWidth={2} name="Gross profit" />
          </AreaChart>
        </ResponsiveContainer>
      </section>
      <RateNote />
        </>}
    </div>
  </div>
  );
}


export default ProfitAnalytics
