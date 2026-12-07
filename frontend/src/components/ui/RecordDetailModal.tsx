import React from 'react'
import Btn from './Button'
import { Ic, I } from './icons'
import type { DetailField } from '../../app/types'

/**
 * `extra` renders under the fields, full width -- for anything that is a block rather than
 * a label and a value, such as the customer's earlier inquiries.
 */
const RecordDetailModal = ({ title, fields, onClose, footerExtra, extra, width = 520 }: {
  title: string
  fields: DetailField[]
  onClose: () => void
  footerExtra?: React.ReactNode
  extra?: React.ReactNode
  width?: number
}) => (
  <div className="overlay" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
    <div className="modal" style={{ width }} onClick={e => e.stopPropagation()}>
      <div className="modal-header">
        <h2 className="modal-title">{title}</h2>
        <Btn variant="ghost" sm className="btn-icon" onClick={onClose} ariaLabel="Close"><Ic n={I.x} size={14} /></Btn>
      </div>
      <div className="modal-body" style={{ paddingTop: 4 }}>
        <dl className="detail-grid record-grid">
          {fields.map(f => (
            <div key={f.label} className={f.label.length > 24 ? 'wide' : undefined}>
              <dt>{f.label}</dt>
              <dd>{f.value ?? <span className="nil">—</span>}</dd>
            </div>
          ))}
        </dl>
        {extra && <div style={{ marginTop: 14 }}>{extra}</div>}
      </div>
      <div className="modal-footer">
        <Btn variant="secondary" onClick={onClose}>Close</Btn>
        {footerExtra}
      </div>
    </div>
  </div>
)


export default RecordDetailModal
