import React, { useState, useEffect } from 'react'
import RollingNumber from '../../components/ui/RollingNumber'
import { api } from '../../lib/api'
import { toast, askConfirm, askReason } from '../../lib/notify'
import { Ic, I } from '../../components/ui/icons'
import Btn from '../../components/ui/Button'
import RefreshButton from '../../components/ui/RefreshButton'
import { Badge } from '../../components/ui/primitives'
import ExportMenu from '../../components/ui/ExportMenu'
import type { Screen, BadgeStatus } from '../../app/types'
import { downloadPdfDocument } from '../../lib/exporters'
import { Skeleton, DashPageSkeleton, StatStripSkeleton, ChartSkeleton } from '../../components/ui/SkeletonLoader'
import Money from '../../components/ui/Money'
import RateNote from '../../components/ui/RateNote'
import { useMoney } from '../../lib/money'

const num = (n: any) => (Number(n) || 0).toLocaleString()


const reportTabs = (r: any) => {
  const s = r.summary || {}, p = r.pipeline || {}, o = r.outreach || {}, t = r.targets || {}
  return [
    {
      name: 'Summary',
      rows: [
        { Metric: 'Revenue',              Value: Number(s.revenue) || 0 },
        { Metric: 'Buying cost',          Value: Number(s.buying_cost) || 0 },
        { Metric: 'Gross profit',         Value: Number(s.gross_profit) || 0 },
        { Metric: 'Profit margin %',      Value: Number(s.margin) || 0 },
        { Metric: 'Units sold',           Value: Number(s.units) || 0 },
        { Metric: 'Deals won',            Value: Number(s.deals_won) || 0 },
        { Metric: 'Average deal size',    Value: Number(s.avg_deal) || 0 },
        { Metric: 'Previous month profit', Value: Number(s.prev_gross_profit) || 0 },
        { Metric: 'Profit change %',      Value: s.profit_change_pct ?? 'n/a' },
        { Metric: 'Gross profit target',  Value: Number(t.monthly_gross_profit_target) || 0 },
      ],
    },
    {
      name: 'Pipeline',
      rows: [
        { Stage: 'New prospects',  Count: Number(p.prospects) || 0 },
        { Stage: 'Warm leads',     Count: Number(p.warm_leads) || 0 },
        { Stage: 'Inquiries',      Count: Number(p.inquiries) || 0 },
        { Stage: 'Quotations',     Count: Number(p.quotations) || 0 },
        { Stage: 'Sales won',      Count: Number(p.sales) || 0 },
      ],
    },
    {
      name: 'Outreach',
      rows: [
        { Channel: 'Emails sent',    Completed: Number(o.emails) || 0, Target: Number(t.monthly_email_target) || 0, Replies: Number(o.email_replies) || 0 },
        { Channel: 'Calls made',     Completed: Number(o.calls) || 0,  Target: Number(t.monthly_call_target) || 0,  Replies: Number(o.calls_answered) || 0 },
        { Channel: 'Texts sent',     Completed: Number(o.texts) || 0,  Target: Number(t.monthly_text_target) || 0,  Replies: Number(o.text_replies) || 0 },
        { Channel: 'Days logged',    Completed: Number(o.days_logged) || 0, Target: Number(t.working_days_per_month) || 0, Replies: '' },
      ],
    },
    {
      name: 'PIC Breakdown',
      rows: (r.pic_breakdown || []).map((x: any) => ({
        PIC: x.name, Deals: x.deals, Units: x.units,
        Revenue: Number(x.revenue) || 0, 'Gross profit': Number(x.gross_profit) || 0,
        Emails: x.emails, Calls: x.calls, Texts: x.texts,
      })),
    },
    {
      name: 'Top Customers',
      rows: (r.top_customers || []).map((x: any) => ({
        Company: x.company, Deals: x.deals, Units: x.units,
        Revenue: Number(x.revenue) || 0, 'Gross profit': Number(x.gross_profit) || 0,
      })),
    },
    {
      name: 'Loss Reasons',
      rows: (r.loss_reasons || []).map((x: any) => ({ Reason: x.reason, Count: x.count })),
    },
  ]
}

// Module level on purpose: defined inside the component it would be a new type on
// every render, remounting its contents (and resetting the rolling figures).
const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="chart-card report-block" style={{ marginBottom: 16 }}>
    <h2 className="chart-title" style={{ marginBottom: 12 }}>{title}</h2>
    {children}
  </section>
)

const MonthlyReport = () => {
  const money = useMoney()
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7))
  const [report, setReport] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    // Ignore a slower response for a month the user has already moved past.
    let cancelled = false
    setLoading(true)
    api.get('/reports/monthly', { params: { month } })
      .then(res => { if (!cancelled && res.data.success) setReport(res.data.data) })
      .catch(e => { if (!cancelled) toast(e.response?.data?.error?.message ?? 'Could not load the report.', 'error') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [month, revision])

  const filename = report ? `Monthly Report ${report.month_label}` : 'Monthly Report'

  const exportExcel = async () => {
    if (!report) return
    setExporting(true)
    try {
      const XLSX = await import('xlsx')
      const wb = XLSX.utils.book_new()
      for (const tab of reportTabs(report)) {
        if (!tab.rows.length) continue
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(tab.rows), tab.name)
      }
      XLSX.writeFile(wb, `${filename}.xlsx`)
    } catch {
      toast('Could not build the Excel file.', 'error')
    } finally {
      setExporting(false)
    }
  }

  const exportSheet = async () => {
    if (!report) return
    setExporting(true)
    toast('Creating your Google Sheet…', 'info')
    try {
      const res = await api.post('/export/google-workbook', { title: filename, tabs: reportTabs(report) })
      const url = res.data.data?.url
      if (url) {
        window.open(url, '_blank', 'noopener')
        toast(`Sheet created with ${res.data.data.tabs} tabs.`, 'success')
      }
    } catch (e: any) {
      toast(e.response?.data?.error?.message ?? 'Google Sheets export failed.', 'error')
    } finally {
      setExporting(false)
    }
  }

  // Same tabular document as every other PDF export, driven by the exact sections
  // the Excel and Google Sheets exports use -- so all three stay identical.
  const exportPDF = () => void downloadPdfDocument({
    title: 'MONTHLY PERFORMANCE REPORT',
    filename,
    scope: `Container CRM | ${report.month_label} | ${report.scope === 'personal' ? 'Personal' : 'Organization-wide'}`,
    sections: reportTabs(report).map(t => ({ title: t.name, rows: t.rows })),
  })

  // Full-page skeleton only on the first load. Switching month or refreshing keeps
  // the page and turns just the figures into skeletons until the new ones land.
  if (loading && !report) return <DashPageSkeleton><StatStripSkeleton count={4} sub={false} /><ChartSkeleton rows={4} /><ChartSkeleton rows={3} /></DashPageSkeleton>
  if (!report) return <div className="empty"><div className="empty-title">No report available</div></div>

  const stale = loading
  const sk = (node: React.ReactNode, width: number | string = 48, height = 12) =>
    stale ? <Skeleton width={width} height={height} style={{ display: 'inline-block', verticalAlign: 'middle' }} /> : node
  // The heading follows the picker at once, so it never shows the previous month.
  const monthLabel = stale
    ? new Date(`${month}-01T00:00:00`).toLocaleString('en-US', { month: 'long', year: 'numeric' })
    : report.month_label
  const s = report.summary || {}, p = report.pipeline || {}, o = report.outreach || {}, t = report.targets || {}
  const profitTarget = Number(t.monthly_gross_profit_target) || 0
  const profitPct = profitTarget > 0 ? Math.round((Number(s.gross_profit) / profitTarget) * 100) : null
  const change = s.profit_change_pct

  const exportOptions = [
    { label: 'PDF',           run: exportPDF },
    { label: 'Excel (.xlsx)', run: exportExcel },
    { label: 'Google Sheet',  run: exportSheet },
  ]

  return (
    <div className="page-scroll">
      <div className="page-header no-print">
        <div>
          <h1 className="page-title">Monthly report</h1>
          <div className="page-desc">
            {report.scope === 'personal' ? 'Your own figures' : 'Whole team'} · {sk(`generated ${new Date(report.generated_at).toLocaleString()}`, 150, 11)}
          </div>
        </div>
        <div className="page-actions">
          <RefreshButton label="Monthly report" onRefresh={() => setRevision(r => r + 1)} />
          <input
            className="inp sm" type="month" value={month} aria-label="Month"
            onChange={e => setMonth(e.target.value)}
            style={{ width: 160 }}
          />
          <div style={{ position: 'relative' }}>
            <Btn variant="primary" sm onClick={() => setMenuOpen(o => !o)} disabled={exporting}>
              <Ic n={I.export} size={13} /> {exporting ? 'Exporting…' : 'Export'} <Ic n={I.chevDown} size={11} />
            </Btn>
            {menuOpen && (
              <>
                <div style={{ position: 'fixed', inset: 0, zIndex: 99 }} onClick={() => setMenuOpen(false)} />
                <div className="menu" role="menu" style={{ position: 'absolute', top: '100%', right: 0, marginTop: 4, width: 180, zIndex: 100, padding: 4 }}>
                  {exportOptions.map(opt => (
                    <button key={opt.label} type="button" role="menuitem" className="menu-row" onClick={() => { setMenuOpen(false); opt.run() }}>
                      {opt.label}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="page-content report-sheet">
        {/* Print-only masthead -- the app chrome is hidden on paper, so the document
            needs to identify itself. */}
        <div className="print-only report-masthead">
          <div style={{ fontSize: 20, fontWeight: 800 }}>Container CRM — Monthly Report</div>
          <div style={{ fontSize: 13, color: '#555' }}>
            {report.month_label} · {report.scope === 'personal' ? 'Personal figures' : 'Whole team'} · generated {new Date(report.generated_at).toLocaleDateString()}
          </div>
        </div>

        <h2 className="report-month">{monthLabel}</h2>

        {/* Headline numbers */}
        <div className="stat-strip report-kpis report-block" style={{ marginBottom: 16 }}>
          {[
            { label: 'Gross profit', val: money.primary(s.gross_profit, { round: true }), alt: money.secondary(s.gross_profit, { round: true }) },
            { label: 'Revenue',      val: money.primary(s.revenue, { round: true }), alt: money.secondary(s.revenue, { round: true }) },
            { label: 'Buying cost',  val: money.primary(s.buying_cost, { round: true }), alt: money.secondary(s.buying_cost, { round: true }) },
            { label: 'Margin',       val: `${Number(s.margin) || 0}%` },
          ].map(k => (
            <div key={k.label} className="stat-cell">
              <div className="stat-label">{k.label}</div>
              <div className="stat-value"><RollingNumber value={k.val} />{k.alt && <span className="stat-alt">{k.alt}</span>}</div>
            </div>
          ))}
        </div>
        <RateNote />

        <Section title="Performance against target">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 14 }}>
            {[
              { k: 'Deals won', v: num(s.deals_won) },
              { k: 'Units sold', v: num(s.units) },
              { k: 'Average deal', v: money.primary(s.avg_deal, { round: true }), alt: money.secondary(s.avg_deal, { round: true }) },
              {
                k: 'vs last month',
                v: change === null || change === undefined ? '—' : `${change > 0 ? '+' : ''}${change}%`,
                color: change > 0 ? 'var(--green-text)' : change < 0 ? 'var(--red-text)' : undefined,
              },
            ].map(x => (
              <div key={x.k}>
                <div className="stat-label">{x.k}</div>
                <div className="stat-value" style={{ fontSize: 18, color: (x as any).color || 'var(--t1)' }}><RollingNumber value={x.v} />{(x as any).alt && <span className="stat-alt">{(x as any).alt}</span>}</div>
              </div>
            ))}
          </div>
          {profitTarget > 0 ? (
            <div style={{ marginTop: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--t3)', marginBottom: 6 }}>
                <span>Gross profit target</span>
                <span>{`${money.text(s.gross_profit, { round: true })} of ${money.text(profitTarget, { round: true })} · ${profitPct}%`}</span>
              </div>
              <div className="prog"><div className="prog-fill" style={{ width: `${Math.min(100, profitPct ?? 0)}%`, background: (profitPct ?? 0) >= 100 ? 'var(--green-dot)' : 'var(--t1)' }} /></div>
            </div>
          ) : (
            <div className="empty-line" style={{ marginTop: 14 }}>
              No profit target set. Add one on Daily targets to track progress here.
            </div>
          )}
        </Section>

        <Section title="Pipeline created this month">
          <div className="stat-strip">
            {[
              { k: 'Prospects', v: p.prospects }, { k: 'Warm leads', v: p.warm_leads },
              { k: 'Inquiries', v: p.inquiries }, { k: 'Quotations', v: p.quotations },
              { k: 'Sales won', v: p.sales },
            ].map(x => (
              <div key={x.k} className="stat-cell">
                <div className="stat-label">{x.k}</div>
                <div className="stat-value" style={{ fontSize: 18 }}><RollingNumber value={num(x.v)} /></div>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Outreach activity">
          {Number(o.days_logged) === 0 ? (
            <div className="empty-line">
              {sk('No outreach was logged this month. Activity is recorded on the Daily log.', 280)}
            </div>
          ) : (
            <table className="crm">
              <thead><tr><th>Channel</th><th className="r">Completed</th><th className="r">Target</th><th className="r">Replies / Answered</th><th className="r">Completion</th></tr></thead>
              <tbody>
                {[
                  { c: 'Emails', done: o.emails, tgt: t.monthly_email_target, rep: o.email_replies },
                  { c: 'Calls',  done: o.calls,  tgt: t.monthly_call_target,  rep: o.calls_answered },
                  { c: 'Texts',  done: o.texts,  tgt: t.monthly_text_target,  rep: o.text_replies },
                ].map(r => {
                  const pct = Number(r.tgt) > 0 ? Math.round((Number(r.done) / Number(r.tgt)) * 100) : null
                  return (
                    <tr key={r.c}>
                      <td style={{ fontWeight: 500 }}>{r.c}</td>
                      <td className="r">{sk(num(r.done), 32)}</td>
                      <td className="r">{sk(Number(r.tgt) > 0 ? num(r.tgt) : '—', 32)}</td>
                      <td className="r">{sk(num(r.rep), 32)}</td>
                      <td className="r" style={{ color: pct === null ? 'var(--t4)' : 'var(--t1)' }}>
                        {sk(pct === null ? '—' : `${pct}%`, 32)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </Section>

        {(report.pic_breakdown || []).length > 0 && (
          <Section title="Performance by PIC">
            <table className="crm">
              <thead><tr>
                <th>PIC</th><th className="r">Deals</th><th className="r">Units</th>
                <th className="r">Revenue</th><th className="r">Gross profit</th>
                <th className="r">Emails</th><th className="r">Calls</th><th className="r">Texts</th>
              </tr></thead>
              <tbody>
                {report.pic_breakdown.map((x: any) => (
                  <tr key={x.name}>
                    <td style={{ fontWeight: 500 }}>{sk(x.name, 90)}</td>
                    <td className="r">{sk(num(x.deals), 28)}</td>
                    <td className="r">{sk(num(x.units), 28)}</td>
                    <td className="r">{sk(<Money value={x.revenue} round />, 60)}</td>
                    <td className="r" style={{ fontWeight: 500 }}>{sk(<Money value={x.gross_profit} round />, 60)}</td>
                    <td className="r">{sk(num(x.emails), 28)}</td>
                    <td className="r">{sk(num(x.calls), 28)}</td>
                    <td className="r">{sk(num(x.texts), 28)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>
        )}

        {(report.top_customers || []).length > 0 && (
          <Section title="Top customers by gross profit">
            <table className="crm">
              <thead><tr><th>Company</th><th className="r">Deals</th><th className="r">Units</th><th className="r">Revenue</th><th className="r">Gross profit</th></tr></thead>
              <tbody>
                {report.top_customers.map((x: any) => (
                  <tr key={x.company}>
                    <td style={{ fontWeight: 500 }}>{sk(x.company, 140)}</td>
                    <td className="r">{sk(num(x.deals), 28)}</td>
                    <td className="r">{sk(num(x.units), 28)}</td>
                    <td className="r">{sk(<Money value={x.revenue} round />, 60)}</td>
                    <td className="r" style={{ fontWeight: 500 }}>{sk(<Money value={x.gross_profit} round />, 60)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>
        )}

        {(report.loss_reasons || []).length > 0 && (
          <Section title="Why inquiries were lost">
            <table className="crm">
              <thead><tr><th>Reason</th><th className="r">Count</th></tr></thead>
              <tbody>
                {report.loss_reasons.map((x: any) => (
                  <tr key={x.reason}>
                    <td>{sk(x.reason, 140)}</td>
                    <td className="r">{sk(num(x.count), 28)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>
        )}
      </div>
    </div>
  )
}


export default MonthlyReport
