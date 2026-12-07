import React, { useState, useEffect } from 'react'
import { invalidateTerritories } from '../../lib/territories'
import { api } from '../../lib/api'
import { toast, askConfirm, askReason } from '../../lib/notify'
import { Ic, I } from '../../components/ui/icons'
import Btn from '../../components/ui/Button'
import { Badge } from '../../components/ui/primitives'
import ExportMenu from '../../components/ui/ExportMenu'
import type { Screen, BadgeStatus } from '../../app/types'
import type { Territory } from '../../app/types'
import { DashPageSkeleton, ListSkeleton } from '../../components/ui/SkeletonLoader'

const ServiceTerritories = () => {
  const [rows, setRows] = useState<Territory[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    api.get('/settings/territories')
      .then(res => { if (res.data.success) setRows(res.data.data || []) })
      .catch(() => toast('Could not load territories.', 'error'))
      .finally(() => setLoading(false))
  }, [])

  const toggle = (id: string) =>
    setRows(prev => prev.map(r => (r.id === id ? { ...r, enabled: !r.enabled } : r)))

  const save = async () => {
    setSaving(true)
    try {
      const res = await api.patch('/settings/territories', {
        territories: rows.map(r => ({ id: r.id, enabled: r.enabled })),
      })
      setRows(res.data.data || rows)
      invalidateTerritories()
      toast('Service territories updated.', 'success')
    } catch (e: any) {
      toast(e.response?.data?.error?.message ?? 'Could not save territories.', 'error')
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <DashPageSkeleton><div className="catalog-grid" style={{ padding: 0 }}><ListSkeleton rows={4} /><ListSkeleton rows={4} /></div></DashPageSkeleton>

  const regions = [...new Set(rows.map(r => r.region))]

  return (
    <div className="page-scroll">
      <div className="page-header">
        <div>
          <h1 className="page-title">Territories</h1>
          <div className="page-desc">The states and provinces you serve. Click one to turn it on or off, then save.</div>
        </div>
        <div className="page-actions">
          <Btn variant="primary" sm onClick={save} disabled={saving}>
            {saving ? 'Saving…' : 'Save changes'}
          </Btn>
        </div>
      </div>
      <div className="page-content catalog-grid" style={{ maxWidth: 'none' }}>
        {regions.map(region => {
          const inRegion = rows.filter(r => r.region === region)
          return (
            <section key={region} className="settings-section" aria-label={region}>
              <div className="settings-head">
                <h2 className="chart-title">{region}</h2>
                <span className="muted" style={{ fontSize: 12.5 }}>{inRegion.filter(r => r.enabled).length} of {inRegion.length} on</span>
              </div>
              <div className="territory-chips">
                {inRegion.map(t => (
                  <button
                    key={t.id}
                    type="button"
                    className={`territory-chip${t.enabled ? ' on' : ''}`}
                    aria-pressed={t.enabled}
                    onClick={() => toggle(t.id)}
                  >
                    {t.name}
                  </button>
                ))}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}

export default ServiceTerritories
