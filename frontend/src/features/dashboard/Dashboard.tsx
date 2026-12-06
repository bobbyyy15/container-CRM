import { BarChart, Bar, AreaChart, Area, LineChart, Line, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import React, { useState, useEffect } from 'react'
import { api } from '../../lib/api'
import { toast } from '../../lib/notify'
import { Ic, I } from '../../components/ui/icons'
import Btn from '../../components/ui/Button'
import { Badge, Trend, Prog, RankBadge } from '../../components/ui/primitives'
import { useAnalytics } from '../../hooks/useAnalytics'
import { useContracts } from '../../hooks/useContracts'
import { downloadPdfDocument } from '../../lib/exporters'
import { isAdminRole, scopedLabel } from '../../lib/scope'
import type { Screen, ProfitChartPoint, ChartSlice, PicPerformanceRow, LossReasonRow } from '../../app/types'

// The only period-shaped numbers here are the sales figures. The funnel counts what is
// open right now and outreach is always month to date, so those carry their own wording
// rather than following this selection.
const RANGES = [
  { key: 'month', label: 'This month' },
  { key: 'quarter', label: 'This quarter' },
  { key: 'year', label: 'This year' },
  { key: 'all', label: 'All time' },
] as const
type RangeKey = typeof RANGES[number]['key']

/** Percent change against the previous window, or null when there is nothing to compare. */
const delta = (current: number, previous: number | undefined | null): string | null => {
  if (previous === undefined || previous === null) return null
  if (previous === 0) return current === 0 ? '0%' : null
  return `${Math.round(((current - previous) / Math.abs(previous)) * 100)}%`
}

const Dashboard = ({ onNav, session, role }: { onNav: (s: Screen) => void; session?: any; role?: string }) => {
  const [range, setRange] = useState<RangeKey>('month')
  const analytics = useAnalytics(range);
  const m = analytics?.metrics || {};
  const previous = analytics?.previous ?? null;
  const rangeLabel = RANGES.find(r => r.key === range)?.label ?? 'This month';
  const previousLabel = analytics?.range?.previousLabel || '';
  // The configured target is monthly; the API multiplies it out for longer windows and
  // sends 0 for All time, where a target means nothing.
  const profitTarget = Number(analytics?.range?.profitTarget) || 0;
  const profitTargetPct = profitTarget > 0 ? Math.round(((m.total_gross_profit || 0) / profitTarget) * 100) : 0;
  const funnel = analytics?.funnel || {};
  const c = analytics?.charts || {};
  
  const profitChartData: ProfitChartPoint[] = c.profitChartData || [];
  const categoryData: ChartSlice[] = c.categoryData || [];
  const categoryUnits = categoryData.reduce((n, d) => n + (Number(d.value) || 0), 0);
  const inquiryStatusData: ChartSlice[] = c.inquiryStatusData || [];
  const PIC_DATA: PicPerformanceRow[] = c.PIC_DATA || [];
  const LOSS_REASONS: LossReasonRow[] = c.LOSS_REASONS || [];

  // Ranked by units sold inside the selected range, so the table moves with the picker.
  const topCustomers: { id: string; co: string; units: number; profit: number }[] = analytics?.topClients ?? [];
  const conv = analytics?.conversion ?? {};
  const overdueContracts = useContracts('All Statuses', 'Overdue', '');
  const OVERDUE_PICKUPS = overdueContracts.map(c => {
    const targetDate = c.pickup === 'Unscheduled' ? new Date() : new Date(c.pickup);
    const diff = Math.floor((new Date().getTime() - targetDate.getTime()) / (1000 * 3600 * 24));
    return { contract: c.ref, co: c.co, days: diff > 0 ? diff : 1, qty: c.qty, size: c.size };
  });
  const [chartMetric, setChartMetric] = useState<'profit' | 'revenue' | 'cost'>('profit')
  const chartColor = chartMetric === 'profit' ? '#315EF6' : chartMetric === 'revenue' ? '#059669' : '#6B7280'

  const hour = new Date().getHours()
  const timeGreeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  const userName = session?.user?.user_metadata?.full_name?.split(' ')[0] || session?.user?.email?.split('@')[0] || 'User'

  const [showDateMenu, setShowDateMenu] = useState(false)

  // Real movement against the window before this one. All time has no previous window, so
  // these come back null and the chips are left off rather than showing a flat zero.
  const loaded = Boolean(analytics)
  const profitDelta = delta(m.total_gross_profit || 0, previous?.total_gross_profit)
  const revenueDelta = delta(m.total_revenue || 0, previous?.total_revenue)
  const unitsDelta = delta(m.total_units || 0, previous?.total_units)
  // Margin is already a percentage, so the honest comparison is in points, not percent.
  const marginDelta = previous ? (m.profit_margin || 0) - (previous.profit_margin || 0) : null
  /**
   * Says why a comparison is missing rather than leaving a caption that implies one.
   * Three cases: there is a delta; the range is All time and has no earlier window; or the
   * earlier window exists but sold nothing, which makes a percentage meaningless.
   */
  const caption = (hasDelta: boolean) => {
    if (!loaded) return 'loading…'
    if (hasDelta) return `vs ${previousLabel}`
    if (range === 'all') return 'every won sale on record'
    return `nothing sold in ${previousLabel}`
  }
  const money = (value: number | undefined) => loaded ? `$${(value || 0).toLocaleString()}` : '—'
  const count = (value: number | undefined) => loaded ? String(value || 0) : '—'
  const isAdmin = isAdminRole(role)
  // Every figure below is already scoped by the backend to this person's PIC unless they
  // are an admin. Say so in the label, so "Revenue" is never read as the company's.
  const mine = (label: string) => scopedLabel(label, role)

  return (
    <div className="page-scroll">
      {/* Greeting */}
      <div className="greeting-bar">
        <div>
          <p className="greeting-title">{timeGreeting}, {userName}!</p>
          <p className="greeting-sub">
            {isAdmin ? 'Company-wide figures.' : 'Your figures only.'} Sales cover {rangeLabel.toLowerCase()}; pipeline and outreach always show where things stand now.
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, position: 'relative' }}>
          <div className="date-range" onClick={() => setShowDateMenu(!showDateMenu)}>
            <Ic n={I.calendar} size={13} />
            <span>{rangeLabel}</span>
            <Ic n={I.chevDown} size={12} />
          </div>
          {showDateMenu && (
            <>
              <div style={{ position: 'fixed', inset: 0, zIndex: 99 }} onClick={() => setShowDateMenu(false)} />
              <div style={{ position: 'absolute', top: '100%', left: 0, marginTop: 4, width: 160, background: 'var(--ws)', border: '1px solid var(--border)', borderRadius: 8, padding: 4, zIndex: 100, boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}>
                {RANGES.map(opt => (
                  <div key={opt.key} onClick={() => { setRange(opt.key); setShowDateMenu(false); }} style={{ padding: '8px 12px', borderRadius: 4, cursor: 'pointer', background: range === opt.key ? 'var(--s2)' : 'transparent', color: range === opt.key ? 'var(--brand)' : 'var(--t2)', fontSize: 13, fontWeight: 500 }} onMouseEnter={e => e.currentTarget.style.background = 'var(--s2)'} onMouseLeave={e => e.currentTarget.style.background = range === opt.key ? 'var(--s2)' : 'transparent'}>
                    {opt.label}
                  </div>
                ))}
              </div>
            </>
          )}
          <Btn variant="ghost" sm onClick={() => void downloadPdfDocument({
            title: 'EXECUTIVE OVERVIEW REPORT',
            scope: `Container CRM | Sales figures: ${rangeLabel}`,
            filename: 'executive-overview',
            sections: [
              { title: `Won sales - ${rangeLabel}`, rows: [
                { Metric: 'Gross Profit',   Value: `$${(m.total_gross_profit || 0).toLocaleString()}` },
                { Metric: 'Revenue',        Value: `$${(m.total_revenue || 0).toLocaleString()}` },
                { Metric: 'Units Sold',     Value: m.total_units || 0 },
                { Metric: 'Profit Margin',  Value: `${(m.profit_margin || 0).toFixed(1)}%` },
                { Metric: 'Profit Target',  Value: profitTarget > 0 ? `$${profitTarget.toLocaleString()} (${profitTargetPct}% reached)` : 'No target applies to this range' },
                { Metric: 'Active clients (bought in the last 3 months)', Value: m.active_clients || 0 },
              ]},
              { title: 'Pipeline open now', rows: [
                { Stage: 'Prospects',  Count: funnel.prospects || 0 },
                { Stage: 'Warm Leads', Count: funnel.warm_leads || 0 },
                { Stage: 'Inquiries',  Count: funnel.inquiries || 0 },
                { Stage: 'Quotations', Count: funnel.quotations || 0 },
                { Stage: `Sales won (${rangeLabel.toLowerCase()})`, Count: funnel.sales || 0 },
              ]},
              { title: 'Outreach Activity (This Month)', rows: [
                { Channel: 'Emails', Completed: analytics?.outreach?.emails || 0 },
                { Channel: 'Calls',  Completed: analytics?.outreach?.calls || 0 },
                { Channel: 'Texts',  Completed: analytics?.outreach?.texts || 0 },
              ]},
              // Admins only, exactly as on screen: the report should not hand a
              // salesperson the leaderboard the dashboard withholds.
              ...(isAdmin ? [{ title: 'Performance by PIC - this month', rows: (PIC_DATA || []).map(p => ({
                PIC: p.name, Sales: p.sales, Units: p.units,
                Revenue: `$${(p.revenue || 0).toLocaleString()}`,
                'Gross Profit': `$${(p.profit || 0).toLocaleString()}`,
                Emails: p.emails, Calls: p.calls, Texts: p.texts,
              })) }] : []),
              { title: 'Inquiries on record, by status', rows: inquiryStatusData.map(d => ({ Status: d.name, Count: d.value })) },
            ],
          })}><Ic n={I.export} size={13} /> Export PDF</Btn>
        </div>
      </div>

      <div className="page-content" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

        {/* ── Row 1: KPIs + Chart ── */}
        <div style={{ display: 'grid', gridTemplateColumns: '200px 1fr 1fr 2fr', gap: 12, alignItems: 'stretch' }}>
          {/* Featured KPI */}
          <div className="kpi-featured" style={{ background: 'linear-gradient(145deg, #2D4FE0 0%, #4C6FFF 100%)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <span style={{ fontSize: 12, opacity: 0.8, fontWeight: 500 }}>{mine('Gross profit')} · {rangeLabel.toLowerCase()}</span>
            </div>
            <div>
              <div style={{ fontSize: 30, fontWeight: 800, lineHeight: 1.1, marginBottom: 6 }}>{money(m.total_gross_profit)}</div>
              {profitDelta ? <Trend val={profitDelta} white /> : null}
              <div style={{ fontSize: 11, opacity: 0.65, marginTop: 6 }}>
                {caption(Boolean(profitDelta))}
              </div>
              <div style={{ fontSize: 11, opacity: 0.65, marginTop: 4 }}>
                {!loaded
                  ? ''
                  : profitTarget > 0
                    ? `Target: $${profitTarget.toLocaleString()} · ${profitTargetPct}% reached`
                    : (range === 'all' ? 'Targets are set per month, so none applies here' : 'No monthly target configured')}
              </div>
              {profitTarget > 0 && (
                <div style={{ marginTop: 10, height: 5, background: 'rgba(255,255,255,0.2)', borderRadius: 99, overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: `${Math.min(100, profitTargetPct)}%`, background: 'rgba(255,255,255,0.8)', borderRadius: 99 }} />
                </div>
              )}
            </div>
          </div>

          {/* Secondary KPIs stacked */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="kpi-card" style={{ flex: 1 }}>
              <div className="kpi-label">{mine('Revenue')} · {rangeLabel.toLowerCase()}</div>
              <div className="kpi-value" style={{ fontSize: 22 }}>{money(m.total_revenue)}</div>
              {revenueDelta ? <Trend val={revenueDelta}/> : null}
              <div className="kpi-sub">{caption(Boolean(revenueDelta))}</div>
            </div>
            <div className="kpi-card" style={{ flex: 1 }}>
              <div className="kpi-label">{mine('Units sold')} · {rangeLabel.toLowerCase()}</div>
              <div className="kpi-value" style={{ fontSize: 22 }}>{count(m.total_units)}</div>
              {unitsDelta ? <Trend val={unitsDelta}/> : null}
              <div className="kpi-sub">containers · {caption(Boolean(unitsDelta))}</div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {/* Deliberately not tied to the range picker: this is the Existing Accounts
                definition -- a company counts as active while its last won sale is inside
                three months -- and it has to agree with the Active Clients screen. */}
            <div className="kpi-card" style={{ flex: 1 }}>
              <div className="kpi-label">{mine('Active clients')}</div>
              <div className="kpi-value" style={{ fontSize: 22 }}>{count(m.active_clients)}</div>
              <div className="kpi-sub" style={{ marginTop: 6 }}>{loaded ? 'bought in the last 3 months' : 'loading…'}</div>
            </div>
            <div className="kpi-card" style={{ flex: 1 }}>
              <div className="kpi-label">{mine('Profit margin')} · {rangeLabel.toLowerCase()}</div>
              <div className="kpi-value" style={{ fontSize: 22 }}>{loaded ? `${(m.profit_margin || 0).toFixed(1)}%` : '—'}</div>
              {marginDelta !== null ? <Trend val={`${marginDelta > 0 ? '+' : ''}${marginDelta.toFixed(1)}pts`}/> : null}
              <div className="kpi-sub">{!loaded ? 'loading…' : marginDelta !== null ? `vs ${previousLabel}` : 'gross profit as a share of revenue'}</div>
            </div>
          </div>

          {/* Main chart */}
          <div className="chart-card">
            <div className="chart-header">
              <div>
                <div className="chart-title">{mine('Gross profit')} by month</div>
                <div className="chart-sub">Last 6 months · won sales{isAdmin ? ', all PICs' : ', your sales'} · not affected by the range above</div>
              </div>
              <div style={{ display: 'flex', gap: 4 }}>
                {(['profit', 'revenue', 'cost'] as const).map(m => (
                  <button
                    key={m}
                    onClick={() => setChartMetric(m)}
                    className={`btn btn-xs${chartMetric === m ? ' btn-primary' : ' btn-ghost'}`}
                    style={{ textTransform: 'capitalize' }}
                  >{m}</button>
                ))}
              </div>
            </div>
            <ResponsiveContainer width="100%" height={160}>
              <BarChart data={profitChartData} barCategoryGap="28%">
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-s)" vertical={false} />
                <XAxis dataKey="m" tick={{ fontSize: 11, fill: 'var(--t4)' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10, fill: 'var(--t4)' }} axisLine={false} tickLine={false} tickFormatter={(v: any) => `$${(v/1000).toFixed(0)}K`} width={40} />
                <Tooltip
                  contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, fontSize: 12 }}
                  formatter={(v: any) => [`$${Number(v).toLocaleString()}`, chartMetric]}
                />
                <Bar dataKey={chartMetric} fill={chartColor} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* ── Row 2: Pipeline ── */}
        <div className="card" style={{ overflow: 'hidden' }}>
          <div style={{ padding: '14px 20px 10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--t1)' }}>{mine('Pipeline')} open now</span>
              <span style={{ fontSize: 11.5, color: 'var(--t3)', marginLeft: 8 }}>
                Records still open at each stage · Sales counts what was won {range === 'all' ? 'at any time' : rangeLabel.toLowerCase()}
              </span>
            </div>
            <span style={{ fontSize: 11.5, color: 'var(--t3)' }}>Click a stage to open it</span>
          </div>
          <div className="pipeline-row">
            {[
              { label: 'Prospects', count: funnel.prospects || 0, rate: undefined, from: '', screen: 'prospects' as Screen, color: '#315EF6' },
              { label: 'Warm Leads', count: funnel.warm_leads || 0, rate: conv.prospect_to_warm_lead?.rate, from: 'prospects', screen: 'warm-leads' as Screen, color: '#7C3AED' },
              { label: 'Inquiries', count: funnel.inquiries || 0, rate: conv.warm_lead_to_inquiry?.rate, from: 'warm leads', screen: 'inquiries' as Screen, color: '#D97706' },
              { label: 'Quotations', count: funnel.quotations || 0, rate: conv.inquiry_to_quotation?.rate, from: 'inquiries', screen: 'quotations' as Screen, color: '#EA580C' },
              { label: 'Sales won', count: funnel.sales || 0, rate: conv.quotation_to_sale?.rate, from: 'quotations', screen: 'sales-tracker' as Screen, color: '#059669' },
            ].map((s, i) => (
              <div key={s.label} className="pipeline-stage" onClick={() => onNav(s.screen)}>
                {i > 0 && (
                  <div className="ps-arrow" style={{ color: 'var(--border)' }}>›</div>
                )}
                <div style={{ minWidth: 36, height: 36, padding: '0 8px', borderRadius: 10, background: `${s.color}18`, color: s.color, display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 8, fontSize: 15, fontWeight: 800 }}>{s.count.toLocaleString()}</div>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--t1)', marginBottom: 4 }}>{s.label}</div>
                {/* Cohort conversion: of the records that entered the previous stage in the
                    range, the share that has moved on. It cannot exceed 100%. */}
                <div style={{ fontSize: 11, color: 'var(--t3)', marginBottom: 4 }}>
                  {i === 0
                    ? 'start of pipeline'
                    : s.rate === null || s.rate === undefined
                      ? `No new ${s.from} ${range === 'all' ? 'on record' : rangeLabel.toLowerCase()}`
                      : `${Math.round(s.rate)}% of new ${s.from} advanced`}
                </div>
              </div>
            ))}
          </div>
          <div style={{ padding: '8px 20px 12px', fontSize: 11, color: 'var(--t4)', borderTop: '1px solid var(--border-s)' }}>
            Conversion: of the records that entered each stage {range === 'all' ? 'at any time' : rangeLabel.toLowerCase()}, the share that has moved on to the next. Manually recorded sales skip the quotation step, so they don't count toward Quotations → Sales.
          </div>
        </div>

        {/* ── Row 3: Outreach + Donut charts ── */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
          {/* Outreach progress */}
          <div className="chart-card">
            <div className="chart-title">{mine('Outreach')} · month to date</div>
            <div className="chart-sub">Logged on Daily Tasks, against the daily target × working days</div>
            {[
              { label: 'Emails', done: analytics?.outreach?.emails || 0, target: (Number(analytics?.targets?.daily_email_target) || 0) * (Number(analytics?.targets?.working_days_per_month) || 22), color: '#315EF6' },
              { label: 'Calls', done: analytics?.outreach?.calls || 0, target: (Number(analytics?.targets?.daily_call_target_preferred) || 0) * (Number(analytics?.targets?.working_days_per_month) || 22), color: '#0D9488' },
              { label: 'Texts / SMS', done: analytics?.outreach?.texts || 0, target: (Number(analytics?.targets?.daily_text_target) || 0) * (Number(analytics?.targets?.working_days_per_month) || 22), color: '#7C3AED' },
            ].map(o => (
              <div key={o.label} style={{ marginBottom: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
                  <span style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--t2)' }}>{o.label}</span>
                  <span style={{ fontSize: 12, color: 'var(--t3)', fontFamily: 'var(--mono)' }}>
                    <span style={{ fontWeight: 700, color: 'var(--t1)' }}>{o.done}</span> / {o.target > 0 ? o.target : '—'}
                  </span>
                </div>
                <Prog pct={o.target > 0 ? (o.done / o.target) * 100 : 0} color={o.color} tall />
              </div>
            ))}
          </div>

          {/* Inquiry status donut */}
          <div className="chart-card">
            <div className="chart-title">{mine('Inquiries')} by status</div>
            <div className="chart-sub">{isAdmin ? 'Every inquiry on record' : 'Every inquiry of yours'}, open or closed</div>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              <ResponsiveContainer width={110} height={110}>
                <PieChart>
                  <Pie data={inquiryStatusData} cx="50%" cy="50%" innerRadius={30} outerRadius={52} dataKey="value" paddingAngle={2}>
                    {inquiryStatusData.map((e, i) => <Cell key={i} fill={e.color} />)}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div style={{ flex: 1 }}>
                {inquiryStatusData.map(d => (
                  <div key={d.name} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 5 }}>
                    <div style={{ width: 7, height: 7, borderRadius: 2, background: d.color, flexShrink: 0 }} />
                    <span style={{ fontSize: 11.5, flex: 1, color: 'var(--t2)' }}>{d.name}</span>
                    <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--t1)' }}>{d.value}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Category donut */}
          <div className="chart-card">
            <div className="chart-title">{isAdmin ? 'Container sizes sold' : 'Container sizes you sold'}</div>
            <div className="chart-sub">Units on won sales · all time · size comes from the inquiry</div>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              <ResponsiveContainer width={110} height={110}>
                <PieChart>
                  <Pie data={categoryData} cx="50%" cy="50%" innerRadius={30} outerRadius={52} dataKey="value" paddingAngle={2}>
                    {categoryData.map((e, i) => <Cell key={i} fill={e.color} />)}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div style={{ flex: 1 }}>
                {categoryData.length === 0 && (
                  <div style={{ fontSize: 11.5, color: 'var(--t3)' }}>No won sales yet</div>
                )}
                {categoryData.map(d => {
                  const share = categoryUnits > 0 ? Math.round((Number(d.value) / categoryUnits) * 100) : 0
                  return (
                    <div key={d.name} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 5 }} title={`${d.value} units`}>
                      <div style={{ width: 7, height: 7, borderRadius: 2, background: d.color, flexShrink: 0 }} />
                      <span style={{ fontSize: 11.5, flex: 1, color: 'var(--t2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.name}</span>
                      <span style={{ fontSize: 11.5, color: 'var(--t3)' }}>{d.value}</span>
                      <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--t1)', minWidth: 32, textAlign: 'right' }}>{share}%</span>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </div>

        {/* ── Row 4: Best Clients + PIC + Overdue ── */}
        <div style={{ display: 'grid', gridTemplateColumns: isAdmin ? '1.6fr 1fr 1fr' : '1.6fr 1fr', gap: 12 }}>
          {/* Best Clients */}
          <div className="chart-card" style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border-s)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div className="chart-title">{isAdmin ? 'Best clients by units' : 'Your best clients by units'}</div>
                <div className="chart-sub" style={{ marginBottom: 0 }}>Top 5 {range === 'all' ? 'across all time' : rangeLabel.toLowerCase()} · units</div>
              </div>
              <Btn variant="ghost" sm onClick={() => onNav('best-clients')}>View All →</Btn>
            </div>
            <table className="crm" style={{ width: '100%' }}>
              <thead><tr><th>#</th><th>Company</th><th className="r">Units</th><th className="r">Profit</th></tr></thead>
              <tbody>
                {topCustomers.length === 0 && (
                  <tr><td colSpan={4} style={{ textAlign: 'center', color: 'var(--t4)', fontSize: 12, padding: 18 }}>No sales {range === 'all' ? 'on record' : rangeLabel.toLowerCase()}</td></tr>
                )}
                {topCustomers.map((row, idx) => (
                  <tr key={row.id}>
                    <td style={{ width: 36 }}>
                      <RankBadge index={idx} />
                    </td>
                    <td style={{ fontWeight: 600, fontSize: 12.5 }}>{row.co}</td>
                    <td className="r mono" style={{ fontWeight: 700 }}>{row.units}</td>
                    <td className="r profit-cell">${row.profit.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* PIC Performance -- a leaderboard of other salespeople is management's
              view, not a salesperson's, so it is admin-only. */}
          {isAdmin && (
            <div className="chart-card" style={{ padding: 0, overflow: 'hidden' }}>
              <div style={{ padding: '14px 18px 10px', borderBottom: '1px solid var(--border-s)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div className="chart-title">PIC performance</div>
                  <div className="chart-sub" style={{ marginBottom: 0 }}>Won sales this month</div>
                </div>
                <Btn variant="ghost" sm onClick={() => onNav('pic-performance')}>View All →</Btn>
              </div>
              <div style={{ padding: '10px 18px 14px' }}>
                {PIC_DATA.map((p, i) => (
                  <div key={p.name} style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: i < PIC_DATA.length - 1 ? 12 : 0 }}>
                    <div className="avatar" style={{ width: 30, height: 30, borderRadius: 8, fontSize: 10, background: ['#315EF620','#7C3AED20','#0D948820','#D9770620'][i], color: ['#315EF6','#7C3AED','#0D9488','#D97706'][i] }}>{p.initials}</div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                        <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--t1)' }}>{p.name.split(' ')[0]}</span>
                        <span className="profit-cell" style={{ fontSize: 12 }}>${p.profit.toLocaleString()}</span>
                      </div>
                      <Prog pct={(p.sales / 10) * 100} color={['#315EF6','#7C3AED','#0D9488','#D97706'][i]} />
                      <div style={{ fontSize: 10.5, color: 'var(--t4)', marginTop: 3 }}>{p.sales} sales · {p.units} units</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Overdue Pickups */}
          <div className="chart-card" style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ padding: '14px 18px 10px', borderBottom: '1px solid var(--border-s)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div className="chart-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Ic n={I.warning} size={13} style={{ color: OVERDUE_PICKUPS.length > 0 ? 'var(--red)' : 'var(--t4)' }} />
                  {mine('Overdue pickups')}
                </div>
                <div className="chart-sub" style={{ marginBottom: 0 }}>{OVERDUE_PICKUPS.length > 0 ? 'Past their scheduled pickup date' : 'Nothing past its pickup date'}</div>
              </div>
              <Btn variant="ghost" sm onClick={() => onNav('pickups')}>View All →</Btn>
            </div>
            <div style={{ padding: '12px 18px' }}>
              {OVERDUE_PICKUPS.map(r => (
                <div key={r.contract} style={{ padding: '10px 0', borderBottom: '1px solid var(--border-s)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                    <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--t1)' }}>{r.co}</span>
                    <span className="badge b-red" style={{ fontSize: 10.5 }}>{r.days} days overdue</span>
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--t3)' }}>{r.contract} · {r.qty}× {r.size}</div>
                </div>
              ))}
              <div style={{ marginTop: 10, padding: '8px 12px', background: OVERDUE_PICKUPS.length > 0 ? 'var(--red-bg)' : 'var(--s2)', borderRadius: 8, fontSize: 12, color: OVERDUE_PICKUPS.length > 0 ? 'var(--red)' : 'var(--t3)', fontWeight: 500 }}>
                {OVERDUE_PICKUPS.length > 0
                  ? `${OVERDUE_PICKUPS.length} overdue, covering ${OVERDUE_PICKUPS.reduce((acc, curr) => acc + curr.qty, 0)} containers`
                  : 'No overdue pickups'}
              </div>
            </div>
          </div>
        </div>

      </div>
    </div>
  )
}


export default Dashboard
