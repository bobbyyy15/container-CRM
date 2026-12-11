import { BarChart, Bar, AreaChart, Area, LineChart, Line, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import RollingNumber from '../../components/ui/RollingNumber'
import React, { useState, useEffect } from 'react'
import { api } from '../../lib/api'
import { toast } from '../../lib/notify'
import { Ic, I } from '../../components/ui/icons'
import Btn from '../../components/ui/Button'
import { Trend, Prog } from '../../components/ui/primitives'
import { useAnalytics } from '../../hooks/useAnalytics'
import { useProspects } from '../../hooks/useProspects'
import { downloadPdfDocument } from '../../lib/exporters'
import { isAdminRole, scopedLabel } from '../../lib/scope'
import { StatStripSkeleton, ChartSkeleton } from '../../components/ui/SkeletonLoader'
import { MoneyAlt } from '../../components/ui/Money'
import { useMoney } from '../../lib/money'

const OutreachDashboard = ({ role }: { role?: string }) => {
  const money = useMoney()
  const analytics = useAnalytics()
  // The API scopes these to the caller's PIC unless they are an admin, so the labels say
  // whose numbers they are rather than implying the whole company's.
  const isAdmin = isAdminRole(role)
  const mine = (label: string) => scopedLabel(label, role)
  const m = analytics?.metrics || {}
  const prospects = useProspects() || []
  
  const eligibleContacts = prospects.filter((p: any) => p.status !== 'Removed').length
  const excludedContacts = prospects.length - eligibleContacts

  const outreach = analytics?.outreach || {}
  const targets = analytics?.targets || {}

  const profitDone = m.total_gross_profit || 0
  const profitTarget = Number(targets.monthly_gross_profit_target) || 0

  // Straight-line run rate for the rest of the month: what this month lands at if
  // the current daily pace holds. Replaces a flat 1.15x multiplier that was invented.
  const now = new Date()
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
  const dayOfMonth = now.getDate()
  const projectedProfit = Math.round(profitDone / dayOfMonth * daysInMonth)
  const projectedPct = profitTarget > 0 ? Math.round((projectedProfit / profitTarget) * 100) : 0

  // Daily targets scaled to the configured number of working days, since this view
  // reports month-to-date completion.
  const workingDays = Number(targets.working_days_per_month) || 22
  const emailDone = outreach.emails || 0, emailTarget = (Number(targets.daily_email_target) || 0) * workingDays
  const callsDone = outreach.calls || 0,  callsPref   = (Number(targets.daily_call_target_preferred) || 0) * workingDays
  const callsMin = (Number(targets.daily_call_target_min) || 0) * workingDays
  const textsDone = outreach.texts || 0,  textsTarget = (Number(targets.daily_text_target) || 0) * workingDays

  const safePct = (done: number, tgt: number) => tgt > 0 ? Math.round((done / tgt) * 100) : 0

  // A target of 0 means nobody has filled in Configuration -> Daily Targets, not
  // that the goal has been met. Saying "On Track" against a goal that does not
  // exist -- with a full progress bar, because done/0 is Infinity -- claimed
  // progress that had never been measured, so every card checks for it.
  const noTarget = (tgt: number) => !(tgt > 0)

  // Status badge for a channel: unset target first, then met, then in progress.
  const targetStatus = (done: number, tgt: number, met: string, going: string) =>
    noTarget(tgt) ? { badgeLabel: 'No target set', badgeCls: 'b-gray' }
      : safePct(done, tgt) >= 100 ? { badgeLabel: met, badgeCls: null }
      : { badgeLabel: going, badgeCls: null }

  // Remaining is only meaningful against a real target. Without one it went
  // negative (-1500 against a target of 0), which read as a deficit.
  const remaining = (done: number, tgt: number) => noTarget(tgt) ? '—' : Math.max(0, tgt - done)

  const pctLabel = (done: number, tgt: number) => noTarget(tgt) ? '—' : `${safePct(done, tgt)}%`

  // Every figure here is month-to-date (outreach counts, run rate, targets scaled by
  // working days). A range picker used to relabel these as quarterly or annual
  // without changing the data, so the page states its one real period instead.
  const dateRange = 'This month'
  const toneFor = (label: string) => label === 'No target set' ? 'off'
    : label === 'Below Target' ? 'warn'
    : label === 'Completed' || label === 'Target Achieved' ? 'ok'
    : 'info'

  const dateOptions: Intl.DateTimeFormatOptions = { weekday: 'long', month: 'short', day: 'numeric' };
  const todayStr = new Date().toLocaleDateString('en-US', dateOptions);

  return (
    <div className="page-scroll">
      <div className="page-header">
        <div>
          <h1 className="page-title">{mine('Outreach progress')}</h1>
          <div className="page-desc">Month-to-date outreach and profit against your targets · {todayStr}</div>
        </div>
        <div className="page-actions">
          <Btn variant="secondary" sm onClick={() => void downloadPdfDocument({
            title: isAdmin ? 'OUTREACH PERFORMANCE REPORT' : 'MY OUTREACH PERFORMANCE REPORT',
            scope: `Container CRM | ${dateRange}`,
            filename: 'outreach-performance',
            sections: [
              { title: 'Profit Progress', rows: [
                { Metric: 'Gross Profit Achieved', Value: `$${profitDone.toLocaleString()}` },
                { Metric: 'Profit Target', Value: profitTarget > 0 ? `$${profitTarget.toLocaleString()}` : 'Not configured' },
                { Metric: 'Completion', Value: `${safePct(profitDone, profitTarget)}%` },
                { Metric: 'Projected (run rate)', Value: `$${projectedProfit.toLocaleString()}` },
              ]},
              { title: 'Outreach vs Target (This Month)', rows: [
                { Channel: 'Emails', Completed: emailDone, Target: emailTarget || '—', Completion: `${safePct(emailDone, emailTarget)}%`, Replies: outreach.email_replies || 0 },
                { Channel: 'Calls', Completed: callsDone, Target: callsPref || '—', Completion: `${safePct(callsDone, callsPref)}%`, Replies: outreach.calls_answered || 0 },
                { Channel: 'Texts', Completed: textsDone, Target: textsTarget || '—', Completion: `${safePct(textsDone, textsTarget)}%`, Replies: outreach.text_replies || 0 },
              ]},
              { title: 'Contact Eligibility', rows: [
                { Metric: 'Eligible Contacts', Value: eligibleContacts },
                { Metric: 'Excluded (Removed)', Value: excludedContacts },
              ]},
            ],
          })}><Ic n={I.export} size={13} /> Export PDF</Btn>
        </div>
      </div>
      <div className="page-content dash" style={{ paddingTop: 0 }}>
        {!analytics ? (
          <>
            <StatStripSkeleton count={4} />
            <div className="dash-row dash-row-3"><ChartSkeleton rows={3} /><ChartSkeleton rows={3} /><ChartSkeleton rows={3} /></div>
          </>
        ) : <>
        <div className="stat-strip" aria-label="Profit this month">
          <div className="stat-cell">
            <div className="stat-label">{mine('Gross profit this month')}</div>
            <div className="stat-value"><RollingNumber value={money.primary(profitDone, { round: true })} /><MoneyAlt value={profitDone} round /></div>
            {profitTarget > 0
              ? <><div className="stat-sub">{safePct(profitDone, profitTarget)}% of {money.text(profitTarget)} target</div><div style={{ marginTop: 8 }}><Prog pct={safePct(profitDone, profitTarget)} color="var(--t1)" /></div></>
              : <div className="stat-sub">No profit target set</div>}
          </div>
          <div className="stat-cell">
            <div className="stat-label">{mine('Projected by month end')}</div>
            <div className="stat-value"><RollingNumber value={money.primary(projectedProfit)} /><MoneyAlt value={projectedProfit} /></div>
            <div className="stat-sub">{profitTarget > 0 ? <span className={`status ${projectedPct >= 100 ? 'ok' : 'warn'}`}>{projectedPct}% of target at this pace</span> : 'At the current daily pace'}</div>
          </div>
          <div className="stat-cell">
            <div className="stat-label">Still needed</div>
            <div className="stat-value"><RollingNumber value={profitTarget > 0 ? money.primary(Math.max(0, profitTarget - profitDone)) : '—'} />{profitTarget > 0 && <MoneyAlt value={Math.max(0, profitTarget - profitDone)} />}</div>
            <div className="stat-sub">to reach the profit target</div>
          </div>
          <div className="stat-cell">
            <div className="stat-label">Units sold</div>
            <div className="stat-value"><RollingNumber value={(m.total_units || 0).toLocaleString()} /></div>
            <div className="stat-sub">this month</div>
          </div>
        </div>

        <div className="dash-row dash-row-3">
          {[
            {
              label: 'Email', done: emailDone, target: emailTarget,
              details: [
                { k: 'Remaining', v: remaining(emailDone, emailTarget) },
                { k: 'Replies', v: outreach.email_replies || 0 },
                { k: 'Eligible contacts', v: eligibleContacts },
                { k: 'Opted out', v: excludedContacts },
              ],
              ...targetStatus(emailDone, emailTarget, 'Completed', 'On Track'),
            },
            {
              label: 'Calls', done: callsDone, target: callsPref,
              details: [
                { k: 'Answered', v: outreach.calls_answered || 0 },
                { k: 'No answer', v: outreach.calls_unanswered || 0 },
                { k: 'Remaining', v: remaining(callsDone, callsPref) },
                { k: 'Minimum', v: callsMin > 0 ? callsMin.toLocaleString() : '—' },
              ],
              // Compared against the configured minimum, with preferred as the target.
              ...(noTarget(callsPref)
                ? { badgeLabel: 'No target set' }
                : safePct(callsDone, callsPref) >= 100 ? { badgeLabel: 'Target Achieved' }
                : callsMin > 0 && callsDone >= callsMin ? { badgeLabel: 'Min Achieved' }
                : { badgeLabel: 'Below Target' }),
            },
            {
              label: 'Texts', done: textsDone, target: textsTarget,
              details: [
                { k: 'Remaining', v: remaining(textsDone, textsTarget) },
                { k: 'Replies', v: outreach.text_replies || 0 },
                { k: 'Eligible contacts', v: eligibleContacts },
                { k: 'Opted out', v: excludedContacts },
              ],
              ...targetStatus(textsDone, textsTarget, 'Completed', 'On Track'),
            },
          ].map(t => (
            <section key={t.label} className="chart-card">
              <div className="chart-header" style={{ marginBottom: 10 }}>
                <h2 className="chart-title">{t.label}</h2>
                <span className={`status ${toneFor(t.badgeLabel)}`}>{t.badgeLabel === 'Min Achieved' ? 'Minimum reached' : t.badgeLabel === 'Target Achieved' ? 'Target reached' : t.badgeLabel === 'On Track' ? 'In progress' : t.badgeLabel === 'Below Target' ? 'Below target' : t.badgeLabel}</span>
              </div>
              {/* The big number is the month-to-date count, not the target. */}
              <div className="meter-figure">
                <span className="stat-value" style={{ margin: 0 }}><RollingNumber value={t.done.toLocaleString()} /></span>
                <span className="muted">{noTarget(t.target) ? 'logged this month' : `of ${t.target.toLocaleString()} · ${safePct(t.done, t.target)}%`}</span>
              </div>
              <Prog pct={noTarget(t.target) ? 0 : (t.done / t.target) * 100} color="var(--t1)" />
              {noTarget(t.target) && <div className="empty-line" style={{ marginTop: 8, fontSize: 12.5 }}>No target set. Add one on Daily targets.</div>}
              <dl className="detail-grid">
                {t.details.map(d => (
                  <div key={d.k}><dt>{d.k}</dt><dd>{d.v}</dd></div>
                ))}
              </dl>
            </section>
          ))}
        </div>
        </>}
      </div>
    </div>
  )
}


export default OutreachDashboard
