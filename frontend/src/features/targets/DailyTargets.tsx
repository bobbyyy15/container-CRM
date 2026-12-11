import React, { useState, useEffect } from 'react'
import { api } from '../../lib/api'
import { toast, askConfirm, askReason } from '../../lib/notify'
import { Ic, I } from '../../components/ui/icons'
import Btn from '../../components/ui/Button'
import { Badge } from '../../components/ui/primitives'
import ExportMenu from '../../components/ui/ExportMenu'
import type { Screen, BadgeStatus } from '../../app/types'
import { DashPageSkeleton, ListSkeleton } from '../../components/ui/SkeletonLoader'
import { MoneyHint } from '../../components/ui/Money'

const TARGET_FIELDS: { key: string; label: string; section: string }[] = [
  { key: 'monthly_gross_profit_target', label: 'Monthly Gross Profit Target (USD)', section: 'Monthly Targets' },
  { key: 'working_days_per_month',      label: 'Working Days per Month',          section: 'Monthly Targets' },
  { key: 'daily_email_target',          label: 'Daily Email Target',              section: 'Daily Outreach Targets' },
  { key: 'daily_call_target_min',       label: 'Daily Call Target (Minimum)',     section: 'Daily Outreach Targets' },
  { key: 'daily_call_target_preferred', label: 'Daily Call Target (Preferred)',   section: 'Daily Outreach Targets' },
  { key: 'daily_text_target',           label: 'Daily Text Target',               section: 'Daily Outreach Targets' },
]

const DailyTargets = () => {
  const [form, setForm] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    api.get('/settings/targets')
      .then(res => { if (res.data.success) setForm(res.data.data || {}) })
      .catch(() => toast('Could not load targets.', 'error'))
      .finally(() => setLoading(false))
  }, [])

  const save = async () => {
    setSaving(true)
    try {
      const payload = Object.fromEntries(TARGET_FIELDS.map(f => [f.key, Number(form[f.key]) || 0]))
      const res = await api.patch('/settings/targets', payload)
      setForm(res.data.data || form)
      toast('Targets saved. Dashboards will use these going forward.', 'success')
    } catch (e: any) {
      toast(e.response?.data?.error?.message ?? 'Could not save targets.', 'error')
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <DashPageSkeleton><ListSkeleton rows={7} /></DashPageSkeleton>

  let lastSection = ''
  return (
    <div className="page-scroll">
      <div className="page-header">
        <div>
          <h1 className="page-title">Daily targets</h1>
          <div className="page-desc">The outreach and profit targets used on Overview, Outreach progress and the reports.</div>
        </div>
      </div>
      <div className="page-content settings-page">
        <section className="settings-section" style={{ padding: '6px 20px 20px' }}>
          {TARGET_FIELDS.map(f => {
            const header = f.section !== lastSection ? (lastSection = f.section) : null
            return (
              <div key={f.key}>
                {header && <h2 className="chart-title" style={{ margin: '16px 0 10px' }}>{header}</h2>}
                <div className="target-field">
                  <label className="form-label" htmlFor={`target-${f.key}`} style={{ margin: 0 }}>{f.label}</label>
                  <input
                    id={`target-${f.key}`}
                    className="inp" type="number" min="0" inputMode="numeric"
                    value={form[f.key] ?? 0}
                    onChange={e => setForm({ ...form, [f.key]: Number(e.target.value) })}
                  />
                  {f.key === 'monthly_gross_profit_target' && <MoneyHint value={form[f.key]} />}
                </div>
              </div>
            )
          })}
          <div style={{ marginTop: 18 }}>
            <Btn variant="primary" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save targets'}</Btn>
          </div>
        </section>
      </div>
    </div>
  )
}

export default DailyTargets
