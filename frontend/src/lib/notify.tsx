import { useEffect, useState } from 'react'

// Drop-in replacements for alert()/confirm()/window.prompt() -- those are unstyled, blocking
// OS dialogs that make an otherwise-normal app feel dated. Standalone module (not part of
// App.tsx) so Login.tsx / ResetPassword.tsx / other pre-app-shell screens can use it too
// without creating a circular import (App.tsx already imports those files).

const ICONS = {
  check: 'M20 6L9 17l-5-5',
  x: 'M18 6L6 18M6 6l12 12',
  bell: 'M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0',
}

const NIcon = ({ path, size = 14 }: { path: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
    <path d={path} />
  </svg>
)

type ToastItem = { id: number; message: string; type: 'success' | 'error' | 'info'; leaving?: boolean }
let toastListener: ((t: ToastItem) => void) | null = null
let toastSeq = 0

export const toast = (message: string, type: ToastItem['type'] = 'info') => {
  toastListener?.({ id: ++toastSeq, message, type })
}

export const ToastHost = () => {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  // Leave the way it came in: mark it, let the exit animation run, then drop it.
  const dismiss = (id: number) => {
    setToasts(prev => prev.map(x => x.id === id ? { ...x, leaving: true } : x))
    setTimeout(() => setToasts(prev => prev.filter(x => x.id !== id)), 160)
  }
  useEffect(() => {
    toastListener = (t) => {
      setToasts(prev => [...prev, t])
      setTimeout(() => dismiss(t.id), 4500)
    }
    return () => { toastListener = null }
  }, [])
  const STYLE: Record<ToastItem['type'], { bg: string; color: string; icon: string }> = {
    success: { bg: 'var(--green)', color: 'white', icon: ICONS.check },
    error: { bg: 'var(--red)', color: 'white', icon: ICONS.x },
    info: { bg: 'var(--brand)', color: 'white', icon: ICONS.bell },
  }
  if (toasts.length === 0) return null
  return (
    <div className="toast-stack">
      {toasts.map(t => {
        const s = STYLE[t.type]
        return (
          <div key={t.id} className={`toast-item${t.leaving ? ' leaving' : ''}`} style={{ background: s.bg, color: s.color }}>
            <NIcon path={s.icon} size={15} />
            <span style={{ flex: 1, lineHeight: 1.4 }}>{t.message}</span>
            <button aria-label="Dismiss notification" onClick={() => dismiss(t.id)} style={{ background: 'none', border: 'none', color: 'inherit', opacity: 0.7, cursor: 'pointer', padding: 0, lineHeight: 1 }}>
              <NIcon path={ICONS.x} size={13} />
            </button>
            <span className="toast-timer" />
          </div>
        )
      })}
    </div>
  )
}

type ConfirmRequest = {
  id: number
  title: string
  message: string
  danger?: boolean
  needsReason?: boolean
  confirmLabel?: string
  /** Label for the dismiss button, when "Cancel" would be confusing. */
  cancelLabel?: string
  defaultValue?: string
  checkboxLabel?: string
  defaultChecked?: boolean
  /** A second action next to the main one; picking it resolves with `alt: true`. */
  altLabel?: string
  /** Reason prompts only: common reasons (System settings) offered as one-click picks. */
  suggestions?: string[]
  /** Reason prompts only: a one-line box (Enter saves) for short values like a username. */
  singleLine?: boolean
  placeholder?: string
  resolve: (result: { confirmed: boolean; reason?: string; checked?: boolean; alt?: boolean }) => void
}
let confirmListener: ((r: ConfirmRequest) => void) | null = null
let confirmSeq = 0

// Drop-in async replacement for confirm('...') -- await it, check .confirmed.
export const askConfirm = (opts: { title: string; message: string; danger?: boolean; confirmLabel?: string; cancelLabel?: string }) =>
  new Promise<{ confirmed: boolean; reason?: string; checked?: boolean }>(resolve => {
    confirmListener?.({ id: ++confirmSeq, resolve, ...opts })
  })

// Drop-in async replacement for window.prompt('...') -- await it, check .confirmed, read .reason and .checked.
export const askReason = (opts: { title: string; message: string; confirmLabel?: string; defaultValue?: string; checkboxLabel?: string; defaultChecked?: boolean; danger?: boolean; suggestions?: string[]; singleLine?: boolean; placeholder?: string }) =>
  new Promise<{ confirmed: boolean; reason?: string; checked?: boolean }>(resolve => {
    confirmListener?.({ id: ++confirmSeq, resolve, needsReason: true, ...opts })
  })

// Two ways forward plus Cancel: resolves 'confirm', 'alt' or 'cancel'.
export const askChoice = (opts: { title: string; message: string; confirmLabel: string; altLabel: string }) =>
  new Promise<'confirm' | 'alt' | 'cancel'>(resolve => {
    confirmListener?.({
      id: ++confirmSeq,
      ...opts,
      resolve: r => resolve(r.alt ? 'alt' : r.confirmed ? 'confirm' : 'cancel'),
    })
  })

export const ConfirmHost = () => {
  const [request, setRequest] = useState<ConfirmRequest | null>(null)
  const [reasonText, setReasonText] = useState('')
  const [checked, setChecked] = useState(false)
  useEffect(() => {
    confirmListener = (r) => {
      setReasonText(r.defaultValue ?? '')
      setChecked(r.defaultChecked ?? false)
      setRequest(r)
    }
    return () => { confirmListener = null }
  }, [])
  if (!request) return null
  const settle = (confirmed: boolean) => {
    request.resolve({ confirmed, reason: confirmed ? reasonText.trim() : undefined, checked: confirmed ? checked : false })
    setRequest(null)
  }
  return (
    <div className="overlay" role="alertdialog" aria-modal="true" aria-label={request.title} onClick={() => settle(false)}>
      <div className="modal" style={{ width: 440 }} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">{request.title}</h2>
          <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label="Cancel" onClick={() => settle(false)}><NIcon path={ICONS.x} size={14} /></button>
        </div>
        <div className="modal-body">
          <p style={{ fontSize: 14, color: 'var(--t2)', lineHeight: 1.5, margin: request.needsReason ? '0 0 12px' : 0 }}>{request.message}</p>
          {request.needsReason && request.singleLine && (
            <input
              className="inp" autoFocus spellCheck={false} autoCapitalize="none" autoComplete="off"
              aria-label={request.title}
              value={reasonText}
              onChange={e => setReasonText(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && reasonText.trim()) { e.preventDefault(); settle(true) } }}
              placeholder={request.placeholder}
            />
          )}
          {request.needsReason && !request.singleLine && (
            <textarea
              className="inp" rows={3} autoFocus
              style={{ height: 'auto', padding: '8px 12px' }}
              value={reasonText}
              onChange={e => setReasonText(e.target.value)}
              placeholder={request.suggestions?.length ? 'Pick a reason below or type your own…' : 'Reason…'}
            />
          )}
          {request.needsReason && !!request.suggestions?.length && (
            <div role="group" aria-label="Common reasons" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
              {request.suggestions.map(option => (
                <button
                  key={option}
                  type="button"
                  className={`filter-chip${reasonText.trim() === option ? ' on' : ''}`}
                  aria-pressed={reasonText.trim() === option}
                  onClick={() => setReasonText(option)}
                >
                  {option}
                </button>
              ))}
            </div>
          )}
          {request.checkboxLabel && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 9, marginTop: 12, cursor: 'pointer', fontSize: 13, color: 'var(--t1)', fontWeight: 500, background: 'var(--s2)', padding: '9px 12px', borderRadius: 8, border: '1px solid var(--border-s)' }}>
              <input
                type="checkbox"
                checked={checked}
                onChange={e => setChecked(e.target.checked)}
                style={{ cursor: 'pointer' }}
              />
              <span>{request.checkboxLabel}</span>
            </label>
          )}
        </div>
        <div className="modal-footer">
          <button className="btn btn-ghost" onClick={() => settle(false)}>{request.cancelLabel ?? 'Cancel'}</button>
          {request.altLabel && (
            <button
              className="btn btn-secondary"
              onClick={() => { request.resolve({ confirmed: false, alt: true }); setRequest(null) }}
            >
              {request.altLabel}
            </button>
          )}
          <button
            className={request.danger ? 'btn btn-danger' : 'btn btn-primary'}
            disabled={request.needsReason && !reasonText.trim()}
            onClick={() => settle(true)}
          >
            {request.confirmLabel ?? 'Confirm'}
          </button>
        </div>
      </div>
    </div>
  )
}
