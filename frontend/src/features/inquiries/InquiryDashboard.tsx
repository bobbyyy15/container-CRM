import { BarChart, Bar, AreaChart, Area, LineChart, Line, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import RollingNumber from '../../components/ui/RollingNumber'
import React, { useState, useEffect } from 'react'
import { Ic, I } from '../../components/ui/icons'
import { Prog } from '../../components/ui/primitives'
import { useAnalytics } from '../../hooks/useAnalytics'
import { useInquiries } from '../../hooks/useInquiries'
import type { LossReasonRow } from '../../app/types'
import { scopedLabel } from '../../lib/scope'
import { StatStripSkeleton, ChartSkeleton, ListSkeleton } from '../../components/ui/SkeletonLoader'

const InquiryDashboard = ({ role }: { role?: string }) => {
  const analytics = useAnalytics();
  // Inquiry counts come back scoped to this person's PIC unless they are an admin.
  const mine = (label: string) => scopedLabel(label, role)
  const LOSS_REASONS: LossReasonRow[] = analytics?.charts?.LOSS_REASONS || [];
  const inquiries = useInquiries(0, 'all')
  const total = inquiries.length
  const pendingValidation = inquiries.filter(r => r.status === 'Pending Validation').length
  const validationRejected = inquiries.filter(r => r.status === 'Validation Rejected').length
  const underReview = inquiries.filter(r => r.status === 'Under Review').length
  const quotationCreated = inquiries.filter(r => r.status === 'Quotation Created').length
  const convertedToSale = inquiries.filter(r => r.status === 'Converted to Sale').length
  const funnelTotal = underReview + quotationCreated + convertedToSale
  const pct = (v: number) => funnelTotal > 0 ? Math.round((v / funnelTotal) * 100) : 0
  return (
  <div className="page-scroll">
    <div className="page-header">
      <div>
        <h1 className="page-title">{mine('Inquiry board')}</h1>
        <div className="page-desc">Every inquiry by status, how far approved ones get, and why the rest were lost.</div>
      </div>
    </div>
    <div className="page-content dash" style={{ paddingTop: 0 }}>
        {!analytics ? (
          <>
            <StatStripSkeleton count={5} sub={false} />
            <div className="dash-row dash-row-2"><ChartSkeleton rows={3} /><ListSkeleton rows={5} /></div>
          </>
        ) : <>
      <div className="stat-strip" aria-label="Inquiry counts">
        {[
          { label: mine('Total inquiries'), val: total, tone: '' },
          { label: 'Pending validation', val: pendingValidation, tone: 'warn' },
          { label: 'Approved', val: underReview, tone: 'info' },
          { label: 'Converted to sale', val: convertedToSale, tone: 'ok' },
          { label: 'Validation rejected', val: validationRejected, tone: 'bad' },
        ].map(k => (
          <div key={k.label} className="stat-cell">
            <div className="stat-label">{k.tone ? <span className={`status ${k.tone}`}>{k.label}</span> : k.label}</div>
            <div className="stat-value"><RollingNumber value={k.val.toLocaleString()} /></div>
          </div>
        ))}
      </div>
      <div className="dash-row dash-row-2">
        <section className="chart-card">
          <h2 className="chart-title">Approved inquiries by stage</h2>
          <div className="chart-sub">Share of approved tickets that reached each stage.</div>
          {[
            { label: 'Approved', v: underReview, pct: pct(underReview) },
            { label: 'Quotation created', v: quotationCreated, pct: pct(quotationCreated) },
            { label: 'Converted to sale', v: convertedToSale, pct: pct(convertedToSale) },
          ].map(r => (
            <div key={r.label} className="bar-row">
              <span className="bar-label">{r.label}</span>
              <span className="bar-num"><RollingNumber value={r.v} /> <span className="muted">· {r.pct}%</span></span>
              <span className="bar-track"><span style={{ width: `${r.pct}%`, background: 'var(--brand)' }} /></span>
            </div>
          ))}
        </section>
        <section className="chart-card flush">
          <div className="card-head">
            <div>
              <h2 className="chart-title">Why inquiries were lost</h2>
              <div className="chart-sub" style={{ margin: 0 }}>Reasons given when an inquiry was closed.</div>
            </div>
          </div>
          {LOSS_REASONS.map(r => (
            <div key={r.reason} className="list-row">
              <span className="list-title" style={{ fontWeight: 400 }}>{r.reason}</span>
              <span className="bar-num">{r.count}</span>
            </div>
          ))}
          {LOSS_REASONS.length === 0 && <div className="list-row"><span className="empty-line">No lost inquiries yet.</span></div>}
        </section>
      </div>
        </>}
    </div>
  </div>
  );
}


export default InquiryDashboard
