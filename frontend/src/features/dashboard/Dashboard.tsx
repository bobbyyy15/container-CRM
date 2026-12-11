import { BarChart, Bar, AreaChart, Area, LineChart, Line, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import React, { useState, useEffect } from 'react'
import { api } from '../../lib/api'
import { toast } from '../../lib/notify'
import { Ic, I } from '../../components/ui/icons'
import Btn from '../../components/ui/Button'
import { Badge, Trend, Prog, RankBadge } from '../../components/ui/primitives'
import RollingNumber from '../../components/ui/RollingNumber'
import { Skeleton, StatStripSkeleton, ChartSkeleton, ListSkeleton } from '../../components/ui/SkeletonLoader'
import { useAnalyticsState, type DashboardRange } from '../../hooks/useAnalytics'
import { useContracts } from '../../hooks/useContracts'
import { downloadPdfDocument } from '../../lib/exporters'
import type { Screen, ProfitChartPoint, ChartSlice, PicPerformanceRow, LossReasonRow } from '../../app/types'
import SegmentPill from '../../components/ui/SegmentPill'
import Money, { MoneyAlt } from '../../components/ui/Money'
import RateNote from '../../components/ui/RateNote'
import { useMoney } from '../../lib/money'

// Inquiry statuses use the shared status tones (dot + text elsewhere in the app);
// everything that isn't a warning, a failure or a win stays ink.
const INQUIRY_TONE: Record<string, string> = {
  'Pending Validation': 'var(--amber-dot)',
  'Under Review': 'var(--amber-dot)',
  'Validation Rejected': 'var(--red-dot)',
  'Quotation Rejected': 'var(--red-dot)',
  'Converted to Sale': 'var(--green-dot)',
  'Removed': 'var(--t4)',
  'Lost': 'var(--t4)',
}
const inquiryTone = (name: string) => INQUIRY_TONE[name] ?? 'var(--brand)'

const Dashboard = ({ onNav, session, role }: { onNav: (s: Screen) => void; session?: any; role?: string }) => {
  const money = useMoney()
  const [userRole, setUserRole] = useState<string | undefined>(role)

  useEffect(() => {
    if (role) {
      setUserRole(role)
    } else {
      api.get('/auth/me').then(res => {
        if (res.data?.data?.role) setUserRole(res.data.data.role)
      }).catch(() => {})
    }
  }, [role])

  const isAdmin = userRole === 'admin'

  const [dateRange, setDateRange] = useState('This month')
  const RANGE_PARAM: Record<string, DashboardRange> = {
    'This month': 'month',
    'This quarter': 'quarter',
    'This year': 'year',
    'All time': 'all',
  }
  const range = RANGE_PARAM[dateRange] ?? 'month'

  const { data: analytics, stale } = useAnalyticsState(range);
  // While another period loads, only the figures that depend on it turn into
  // skeletons; titles, labels and charts stay put (charts animate to new data).
  const sk = (node: React.ReactNode, width: number | string = 64, height = 12) =>
    stale ? <Skeleton width={width} height={height} style={{ display: 'inline-block', verticalAlign: 'middle' }} /> : node
  const changes = analytics?.changes ?? null
  const conv = analytics?.conversion ?? {}
  // Same number of days in the previous month/quarter/year; the analytics endpoint names
  // that window ("the same days last month").
  const previousLabel = analytics?.range?.previousLabel || `same days last ${range}`
  const compareLabel = range === 'all' ? 'all recorded sales' : `vs ${previousLabel}`
  // A KPI's change, rendered only when there is a previous period to compare with.
  const changeTrend = (value: number | null | undefined, { white, points }: { white?: boolean; points?: boolean } = {}) => {
    if (value === null || value === undefined) return null
    const rounded = Math.round(value * 10) / 10
    return <Trend val={`${Math.abs(rounded)}${points ? ' pts' : '%'}`} up={rounded > 0 ? true : rounded < 0 ? false : undefined} white={white} />
  }
  const m = analytics?.metrics || {};
  // The monthly target scaled to the period (three months for a quarter, twelve for a
  // year); none for All time. The endpoint works it out.
  const monthlyProfitTarget = Number(analytics?.range?.profitTarget) || 0;
  const profitTargetPct = monthlyProfitTarget > 0 ? Math.round(((m.total_gross_profit || 0) / monthlyProfitTarget) * 100) : 0;
  const funnel = analytics?.funnel || {};
  const c = analytics?.charts || {};
  
  const profitChartData: ProfitChartPoint[] = c.profitChartData || [];
  const categoryData: ChartSlice[] = c.categoryData || [];
  const categoryUnits = categoryData.reduce((n, d) => n + (Number(d.value) || 0), 0);
  const inquiryStatusData: ChartSlice[] = c.inquiryStatusData || [];
  const PIC_DATA: PicPerformanceRow[] = c.PIC_DATA || [];
  const LOSS_REASONS: LossReasonRow[] = c.LOSS_REASONS || [];

  const topCustomers: { id: string; co: string; units: number; profit: number }[] = analytics?.topClients ?? [];
  const overdueContracts = useContracts('All Statuses', 'Overdue', '');
  const OVERDUE_PICKUPS = overdueContracts.map(c => {
    const targetDate = c.pickup === 'Unscheduled' ? new Date() : new Date(c.pickup);
    const diff = Math.floor((new Date().getTime() - targetDate.getTime()) / (1000 * 3600 * 24));
    return { contract: c.ref, co: c.co, days: diff > 0 ? diff : 1, qty: c.qty, size: c.size };
  });
  const [chartMetric, setChartMetric] = useState<'profit' | 'revenue' | 'cost'>('profit')

  const exportPdf = () => void downloadPdfDocument({
            title: isAdmin ? 'EXECUTIVE OVERVIEW REPORT' : 'PERSONAL PERFORMANCE REPORT',
            scope: `Container CRM | ${dateRange}`,
            filename: isAdmin ? 'executive-overview' : 'personal-performance',
            sections: [
              { title: 'Performance Summary', rows: [
                { Metric: `${isAdmin ? '' : 'Your '}Gross Profit`,   Value: `$${(m.total_gross_profit || 0).toLocaleString()}` },
                { Metric: `${isAdmin ? '' : 'Your '}Revenue`,        Value: `$${(m.total_revenue || 0).toLocaleString()}` },
                { Metric: `${isAdmin ? '' : 'Your '}Units Sold`,     Value: m.total_units || 0 },
                { Metric: `${isAdmin ? '' : 'Your '}Active Clients (bought in the last 3 months)`, Value: m.active_clients || 0 },
                { Metric: `${isAdmin ? '' : 'Your '}Profit Margin`,  Value: `${(m.profit_margin || 0).toFixed(1)}%` },
                { Metric: 'Profit Target', Value: monthlyProfitTarget > 0 ? `$${monthlyProfitTarget.toLocaleString()} (${profitTargetPct}% reached)` : 'No target applies to this period' },
              ]},
              { title: 'Sales Pipeline', rows: [
                { Stage: 'Prospects',  Count: funnel.prospects || 0 },
                { Stage: 'Warm Leads', Count: funnel.warm_leads || 0 },
                { Stage: 'Inquiries',  Count: funnel.inquiries || 0 },
                { Stage: 'Quotations', Count: funnel.quotations || 0 },
                { Stage: 'Sales Won',  Count: funnel.sales || 0 },
              ]},
              { title: 'Outreach Activity (This Month)', rows: [
                { Channel: 'Emails', Completed: analytics?.outreach?.emails || 0 },
                { Channel: 'Calls',  Completed: analytics?.outreach?.calls || 0 },
                { Channel: 'Texts',  Completed: analytics?.outreach?.texts || 0 },
              ]},
              ...(isAdmin ? [{
                title: 'Performance by PIC',
                rows: (PIC_DATA || []).map(p => ({
                  PIC: p.name, Sales: p.sales, Units: p.units,
                  Revenue: `$${(p.revenue || 0).toLocaleString()}`,
                  'Gross Profit': `$${(p.profit || 0).toLocaleString()}`,
                  Emails: p.emails, Calls: p.calls, Texts: p.texts,
                }))
              }] : []),
              { title: 'Inquiry Status', rows: inquiryStatusData.map(d => ({ Status: d.name, Count: d.value })) },
            ],
          })

  const scopeWord = isAdmin ? 'Team' : 'Your'
  // Whole units on the overview; record screens keep cents. Currency per user (lib/money).
  const usd = (v: number | null | undefined) => money.primary(v, { round: true })
  const pipeline = [
    { label: 'Prospects', count: funnel.prospects || 0, note: 'open now', rate: undefined as number | null | undefined, from: '', screen: 'prospects' as Screen },
    { label: 'Warm leads', count: funnel.warm_leads || 0, note: 'open now', rate: conv.prospect_to_warm_lead?.rate, from: 'prospects', screen: 'warm-leads' as Screen },
    { label: 'Inquiries', count: funnel.inquiries || 0, note: 'open now', rate: conv.warm_lead_to_inquiry?.rate, from: 'warm leads', screen: 'inquiries' as Screen },
    { label: 'Quotations', count: funnel.quotations || 0, note: 'open now', rate: conv.inquiry_to_quotation?.rate, from: 'inquiries', screen: 'quotations' as Screen },
    { label: 'Sales', count: funnel.sales || 0, note: `won ${dateRange.toLowerCase()}`, rate: conv.quotation_to_sale?.rate, from: 'quotations', screen: 'sales-tracker' as Screen },
  ]
  const outreach = [
    { label: 'Emails', done: analytics?.outreach?.emails || 0, target: (Number(analytics?.targets?.daily_email_target) || 0) * (Number(analytics?.targets?.working_days_per_month) || 22) },
    { label: 'Calls', done: analytics?.outreach?.calls || 0, target: (Number(analytics?.targets?.daily_call_target_preferred) || 0) * (Number(analytics?.targets?.working_days_per_month) || 22) },
    { label: 'Texts / SMS', done: analytics?.outreach?.texts || 0, target: (Number(analytics?.targets?.daily_text_target) || 0) * (Number(analytics?.targets?.working_days_per_month) || 22) },
  ]
  const inquiryTotal = inquiryStatusData.reduce((n, d) => n + (Number(d.value) || 0), 0)
  const picMaxProfit = Math.max(1, ...PIC_DATA.map(p => p.profit || 0))

  return (
    <div className="page-scroll">
      <div className="page-header">
        <div>
          <h1 className="page-title">Overview</h1>
          <div className="page-desc">{scopeWord} pipeline and results, {dateRange.toLowerCase()}.</div>
        </div>
        <div className="page-actions">
          <div className="segmented" role="group" aria-label="Period">
            <SegmentPill />
            {['This month', 'This quarter', 'This year', 'All time'].map(opt => (
              <button key={opt} type="button" aria-pressed={dateRange === opt} onClick={() => setDateRange(opt)}>{opt === 'All time' ? 'All time' : opt.replace('This ', '').replace(/^./, c => c.toUpperCase())}</button>
            ))}
          </div>
          <Btn variant="secondary" sm onClick={exportPdf}><Ic n={I.export} size={13} /> Export PDF</Btn>
        </div>
      </div>

      <div className="page-content dash" aria-busy={stale || undefined}>
        {/* Until the first figures arrive, show the layout instead of a page of zeros. */}
        {!analytics ? (
          <>
            <StatStripSkeleton count={4} />
            <div className="dash-row dash-row-2-1"><ChartSkeleton chart /><ChartSkeleton rows={3} /></div>
            <ListSkeleton rows={5} />
            <div className="dash-row dash-row-3"><ChartSkeleton rows={4} /><ChartSkeleton rows={4} /><ListSkeleton rows={4} /></div>
          </>
        ) : <>
        {/* Results for the period. The target follows the period; All time has none. */}
        <div className="stat-strip" aria-label={`${scopeWord} results, ${dateRange.toLowerCase()}`}>
          <div>
            <div className="stat-label">Gross profit</div>
            <div className="stat-value"><><RollingNumber value={usd(m.total_gross_profit)} /> {changeTrend(changes?.total_gross_profit)}<MoneyAlt value={m.total_gross_profit} round /></></div>
            <div className="stat-sub">
              {monthlyProfitTarget > 0
                ? `${profitTargetPct}% of ${money.text(monthlyProfitTarget)} target`
                : range === 'all' ? compareLabel : 'No profit target set'}
            </div>
            {monthlyProfitTarget > 0 && (
              <div className="prog sm" style={{ marginTop: 8 }} role="progressbar" aria-label="Progress to monthly target" aria-valuenow={profitTargetPct} aria-valuemin={0} aria-valuemax={100}>
                <div className="prog-fill" style={{ width: `${Math.min(100, profitTargetPct)}%`, background: 'var(--brand)' }} />
              </div>
            )}
          </div>
          <div>
            <div className="stat-label">Revenue</div>
            <div className="stat-value"><><RollingNumber value={usd(m.total_revenue)} /> {changeTrend(changes?.total_revenue)}<MoneyAlt value={m.total_revenue} round /></></div>
            <div className="stat-sub">{changes?.total_revenue == null && range !== 'all' ? `no sales in ${previousLabel}` : compareLabel}</div>
          </div>
          <div>
            <div className="stat-label">Units sold</div>
            <div className="stat-value"><><RollingNumber value={(m.total_units || 0).toLocaleString()} /> {changeTrend(changes?.total_units)}</></div>
            <div className="stat-sub">containers {dateRange.toLowerCase()}</div>
          </div>
          <div>
            <div className="stat-label">Active clients</div>
            <div className="stat-value"><><RollingNumber value={(m.active_clients || 0).toLocaleString()} /> {changeTrend(changes?.active_clients)}</></div>
            <div className="stat-sub">customer accounts that bought in the last 3 months</div>
          </div>
          <div>
            <div className="stat-label">Profit margin</div>
            <div className="stat-value"><><RollingNumber value={`${m.profit_margin?.toFixed(1) || 0}%`} /> {changeTrend(changes?.profit_margin, { points: true })}</></div>
            <div className="stat-sub">{range === 'all' ? 'all recorded sales' : changes?.profit_margin == null ? 'needs sales in both periods to compare' : `points ${compareLabel}`}</div>
          </div>
        </div>

        <div className="dash-row dash-row-2-1">
          <section className="chart-card" aria-labelledby="dash-trend">
            <div className="chart-header">
              <div>
                <h2 className="chart-title" id="dash-trend">{chartMetric === 'profit' ? 'Gross profit' : chartMetric === 'revenue' ? 'Revenue' : 'Cost'} by month</h2>
                <div className="chart-sub">{isAdmin ? 'All PICs combined' : 'Your sales'}</div>
              </div>
              <div className="segmented" role="group" aria-label="Chart metric">
                <SegmentPill />
                {(['profit', 'revenue', 'cost'] as const).map(k => (
                  <button key={k} type="button" aria-pressed={chartMetric === k} onClick={() => setChartMetric(k)} style={{ textTransform: 'capitalize' }}>{k}</button>
                ))}
              </div>
            </div>
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={profitChartData} barCategoryGap="32%">
                <CartesianGrid stroke="var(--border-s)" vertical={false} />
                <XAxis dataKey="m" tick={{ fontSize: 12, fill: 'var(--t4)' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 12, fill: 'var(--t4)' }} axisLine={false} tickLine={false} tickFormatter={(v: any) => money.axis(v)} width={44} />
                <Tooltip
                  cursor={{ fill: 'var(--s3)' }}
                  contentStyle={{ background: 'var(--ws)', border: '1px solid var(--border)', borderRadius: 10, fontSize: 13, color: 'var(--t1)' }}
                  formatter={(v: any) => [money.text(Number(v)), chartMetric]}
                />
                <Bar dataKey={chartMetric} fill={chartMetric === 'cost' ? 'var(--t4)' : 'var(--brand)'} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </section>

          <section className="chart-card" aria-labelledby="dash-outreach">
            <div className="chart-header">
              <div>
                <h2 className="chart-title" id="dash-outreach">Outreach this month</h2>
                <div className="chart-sub">Logged in Daily log, against the monthly target</div>
              </div>
              <Btn variant="ghost" sm onClick={() => onNav('daily-tasks')}>Daily log</Btn>
            </div>
            {outreach.map(o => (
              <div key={o.label} className="meter">
                <div className="meter-head">
                  <span>{o.label}</span>
                  <span className="meter-num"><b><RollingNumber value={o.done.toLocaleString()} /></b> / {o.target > 0 ? o.target.toLocaleString() : 'no target'}</span>
                </div>
                <Prog pct={o.target > 0 ? (o.done / o.target) * 100 : 0} color="var(--t1)" />
              </div>
            ))}
          </section>
        </div>

        <section className="chart-card flush" aria-labelledby="dash-pipeline">
          <div className="card-head">
            <div>
              <h2 className="chart-title" id="dash-pipeline">Pipeline</h2>
              <div className="chart-sub">Open records at each stage. Select a stage to open it.</div>
            </div>
          </div>
          <div className="pipe-strip">
            {pipeline.map((s, i) => (
              <button key={s.label} type="button" className="pipe-stage" onClick={() => onNav(s.screen)}>
                <span className="stat-label">{s.label}</span>
                <span className="stat-value"><RollingNumber value={s.count.toLocaleString()} /></span>
                <span className="stat-sub">{s.note}</span>
                {i > 0 && (
                  <span className="pipe-rate">
                    {s.rate === null || s.rate === undefined
                      ? `No new ${s.from} ${dateRange.toLowerCase()}`
                      : `${Math.round(s.rate)}% of new ${s.from} moved on`}
                  </span>
                )}
              </button>
            ))}
          </div>
          <p className="card-foot">
            Conversion counts the records that entered each stage {dateRange.toLowerCase()} and the share that has moved to the next. Sales entered by hand skip the quotation step, so they don't count toward Quotations → Sales.
          </p>
        </section>

        <div className="dash-row dash-row-3">
          <section className="chart-card" aria-labelledby="dash-inq">
            <h2 className="chart-title" id="dash-inq">Inquiries by status</h2>
            <div className="chart-sub">{isAdmin ? 'All inquiries' : 'Your inquiries'} · {inquiryTotal.toLocaleString()} total</div>
            {inquiryStatusData.length === 0 && <div className="empty-line">No inquiries yet</div>}
            {inquiryStatusData.map(d => (
              <div key={d.name} className="bar-row">
                <span className="bar-label"><span className="dot" style={{ background: inquiryTone(d.name) }} />{d.name}</span>
                <span className="bar-num"><RollingNumber value={d.value} /></span>
                <span className="bar-track"><span style={{ width: `${inquiryTotal ? (Number(d.value) / inquiryTotal) * 100 : 0}%`, background: inquiryTone(d.name) }} /></span>
              </div>
            ))}
          </section>

          <section className="chart-card" aria-labelledby="dash-cat">
            <h2 className="chart-title" id="dash-cat">Units sold by category</h2>
            <div className="chart-sub">{dateRange} · {sk(`${categoryUnits.toLocaleString()} units`, 52, 10)}</div>
            {categoryData.length === 0 && <div className="empty-line">{sk(`No sales ${dateRange.toLowerCase()}`, 120)}</div>}
            {categoryData.map(d => {
              const share = categoryUnits > 0 ? Math.round((Number(d.value) / categoryUnits) * 100) : 0
              return (
                <div key={d.name} className="bar-row" title={`${d.value} units`}>
                  <span className="bar-label">{sk(d.name, 80, 11)}</span>
                  <span className="bar-num">{sk(<>{d.value} <span className="muted">· {share}%</span></>, 44, 11)}</span>
                  <span className="bar-track"><span style={{ width: `${share}%`, background: 'var(--brand)' }} /></span>
                </div>
              )
            })}
          </section>

          <section className="chart-card flush" aria-labelledby="dash-overdue">
            <div className="card-head">
              <div>
                <h2 className="chart-title" id="dash-overdue">Overdue pickups</h2>
                <div className="chart-sub">{OVERDUE_PICKUPS.length > 0 ? `${OVERDUE_PICKUPS.length} contracts, ${OVERDUE_PICKUPS.reduce((acc, curr) => acc + curr.qty, 0)} containers waiting` : 'Nothing overdue'}</div>
              </div>
              <Btn variant="ghost" sm onClick={() => onNav('pickups')}>Pickups</Btn>
            </div>
            {OVERDUE_PICKUPS.length === 0 && <div className="empty-line" style={{ padding: '0 18px 18px' }}><span className="status ok">All pickups are on schedule</span></div>}
            {OVERDUE_PICKUPS.map(r => (
              <div key={r.contract} className="list-row">
                <div style={{ minWidth: 0 }}>
                  <div className="list-title truncate">{r.co}</div>
                  <div className="list-sub">{r.contract} · {r.qty}× {r.size}</div>
                </div>
                <span className="status bad">{r.days} {r.days === 1 ? 'day' : 'days'} late</span>
              </div>
            ))}
          </section>
        </div>

        <div className={`dash-row ${isAdmin ? 'dash-row-2-1' : 'dash-row-1'}`}>
          <section className="chart-card flush" aria-labelledby="dash-best">
            <div className="card-head">
              <div>
                <h2 className="chart-title" id="dash-best">{isAdmin ? 'Best clients' : 'Your best clients'}</h2>
                <div className="chart-sub">Top 5 by units, {dateRange.toLowerCase()}</div>
              </div>
              <Btn variant="ghost" sm onClick={() => onNav('best-clients')}>All clients</Btn>
            </div>
            <table className="crm">
              <thead><tr><th style={{ width: 48 }}>Rank</th><th>Company</th><th className="r">Units</th><th className="r">Profit</th></tr></thead>
              <tbody>
                {topCustomers.length === 0 && (
                  <tr><td colSpan={4} className="empty-line" style={{ textAlign: 'center', padding: 18 }}>{sk(`No sales ${dateRange.toLowerCase()}`, 120)}</td></tr>
                )}
                {topCustomers.map((row, idx) => (
                  <tr key={row.id}>
                    <td><RankBadge index={idx} /></td>
                    <td style={{ fontWeight: 500, color: 'var(--t1)' }}>{sk(row.co, '60%')}</td>
                    <td className="r">{sk(row.units.toLocaleString(), 32)}</td>
                    <td className="r profit-cell">{sk(<Money value={row.profit} round />, 56)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {isAdmin && (
            <section className="chart-card flush" aria-labelledby="dash-pic">
              <div className="card-head">
                <div>
                  <h2 className="chart-title" id="dash-pic">PIC performance</h2>
                  <div className="chart-sub">Gross profit {dateRange.toLowerCase()}</div>
                </div>
                <Btn variant="ghost" sm onClick={() => onNav('pic-performance')}>Details</Btn>
              </div>
              {PIC_DATA.length === 0 && <div className="empty-line" style={{ padding: '0 18px 18px' }}>{sk(`No sales ${dateRange.toLowerCase()}`, 120)}</div>}
              {PIC_DATA.map(p => (
                <div key={p.name} className="list-row">
                  <span className="avatar" aria-hidden="true">{p.initials}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="meter-head">
                      <span className="list-title">{sk(p.name.split(' ')[0], 64)}</span>
                      <span className="profit-cell">{sk(<Money value={p.profit} round />, 56)}</span>
                    </div>
                    <Prog pct={((p.profit || 0) / picMaxProfit) * 100} color="var(--t1)" />
                    <div className="list-sub" style={{ marginTop: 4 }}>{sk(`${p.sales} sales · ${p.units} units`, 96, 10)}</div>
                  </div>
                </div>
              ))}
            </section>
          )}
        </div>
        <RateNote />
        </>}
      </div>
    </div>
  )
}

export default Dashboard
