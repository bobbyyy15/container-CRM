import React, { useState } from 'react'
import Btn from './Button'
import { Ic, I } from './icons'
import { usePics } from '../../features/pipeline/PipelineDialogs'

const AssignPicModal = ({ count, onClose, onAssign }: { count: number; onClose: () => void; onAssign: (picId: string) => void }) => {
  const pics = usePics()
  const [picId, setPicId] = useState('')
  const [submitting, setSubmitting] = useState(false)
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Assign PIC" onClick={onClose}>
      <div className="modal" style={{ width: 400 }} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">Assign PIC</h2>
          <Btn variant="ghost" sm className="btn-icon" onClick={onClose} ariaLabel="Close"><Ic n={I.x} size={14} /></Btn>
        </div>
        <div className="modal-body">
          <p className="muted" style={{ fontSize: 13, margin: '0 0 10px' }}>Reassign {count} selected record{count === 1 ? '' : 's'} to:</p>
          <select className="inp" aria-label="PIC" value={picId} onChange={e => setPicId(e.target.value)}>
            <option value="">Select a PIC…</option>
            {pics.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div className="modal-footer">
          <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>Cancel</button>
          <button className="btn btn-primary" disabled={!picId || submitting} onClick={async () => { setSubmitting(true); await onAssign(picId) }}>
            {submitting ? 'Assigning…' : 'Assign'}
          </button>
        </div>
      </div>
    </div>
  )
}


export default AssignPicModal
