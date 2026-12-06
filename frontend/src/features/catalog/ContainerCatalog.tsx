import React, { useState, useEffect } from 'react'
import { api } from '../../lib/api'
import { toast, askConfirm, askReason } from '../../lib/notify'
import { Ic, I } from '../../components/ui/icons'
import Btn from '../../components/ui/Button'
import { Badge } from '../../components/ui/primitives'
import ExportMenu from '../../components/ui/ExportMenu'
import type { Screen, BadgeStatus } from '../../app/types'
import { useCatalogList } from '../../hooks/useCatalogList'

const ContainerCatalog = () => {
  const sizes = useCatalogList('/catalog/sizes')
  const conditions = useCatalogList('/catalog/conditions')

  return (
    <div className="page-scroll">
      <div className="page-header">
        <div>
          <h1 className="page-title">Container catalog</h1>
          <div className="page-desc">The sizes and condition grades you can pick on inquiries, quotations and stock. Unit counts live on Stock.</div>
        </div>
      </div>
      <div className="page-content catalog-grid">
        <section className="settings-section" aria-labelledby="cat-sizes">
          <div className="settings-head">
            <h2 id="cat-sizes" className="chart-title">Sizes</h2>
            <span className="count-pill">{sizes.length}</span>
          </div>
          {sizes.map(s => (
            <div key={s.id} className="settings-row"><span className="list-title mono">{s.name}</span></div>
          ))}
          {sizes.length === 0 && <div className="empty-line" style={{ padding: '14px 0' }}>No sizes set up yet.</div>}
        </section>
        <section className="settings-section" aria-labelledby="cat-conds">
          <div className="settings-head">
            <h2 id="cat-conds" className="chart-title">Condition grades</h2>
            <span className="count-pill">{conditions.length}</span>
          </div>
          {conditions.map(c => (
            <div key={c.id} className="settings-row"><span className="list-title">{c.name}</span></div>
          ))}
          {conditions.length === 0 && <div className="empty-line" style={{ padding: '14px 0' }}>No condition grades set up yet.</div>}
        </section>
      </div>
    </div>
  )
}


export default ContainerCatalog
