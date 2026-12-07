/**
 * Helpers shared by the pipeline dialogs: catalog and PIC lookups, option types,
 * the dialog shell, and the field label / error primitives.
 */
import { useEffect, useState, type ReactNode } from 'react'
import { api } from '../../lib/api'
import { fetchCached, getFromCache } from '../../lib/dataCache'
import { Ic, I } from '../../components/ui/icons'

export type CatalogOption = { id: string; name: string }

export const useCatalog = (path: string) => {
  const [options, setOptions] = useState<CatalogOption[]>(() => getFromCache(`catalog:${path}`) ?? [])
  useEffect(() => {
    let cancelled = false
    fetchCached(`catalog:${path}`, () => api.get(path).then(res => res.data.data ?? []), 300_000)
      .then(data => { if (!cancelled) setOptions(data) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [path])
  return options
}

export type PicOption = { id: string; name: string }

export const usePics = () => {
  const [options, setOptions] = useState<PicOption[]>(() => getFromCache('pics:all') ?? [])
  useEffect(() => {
    let cancelled = false
    fetchCached('pics:all', () => api.get('/pics').then(res => res.data.data ?? []), 300_000)
      .then(data => { if (!cancelled) setOptions(data) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])
  return options
}

export type WarmLeadOption = { id: string; company: string; contact: string }
export type InquiryOption = { id: string; ref: string; company: string; contact: string }
export type QuotationOption = {
  id: string; ref: string; co: string; status: string; qty: number; sellTotal: number
  /** The customer account the quotation's inquiry is tied to, when it is. */
  inquiryAccountId?: string | null
  inquiryClientCode?: string
}

export const Modal = ({ title, description, onClose, children }: {
  title: string
  description: string
  onClose: () => void
  children: ReactNode
}) => (
  <div className="overlay" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
    <div className="modal" style={{ width: 520 }} onClick={event => event.stopPropagation()}>
      <div className="modal-header">
        <div>
          <h2 className="modal-title">{title}</h2>
          <div className="modal-desc">{description}</div>
        </div>
        <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label="Close" onClick={onClose}><Ic n={I.x} size={14} /></button>
      </div>
      {children}
    </div>
  </div>
)

export const ErrorMessage = ({ message }: { message: string }) => message
  ? <div className="inline-error" role="alert" style={{ margin: 0 }}>{message}</div>
  : null

export const apiError = (error: any) => error.response?.data?.error?.message ?? error.message ?? 'The operation failed.'

export const FieldLabel = ({ label, required, style }: { label: string; required?: boolean; optional?: boolean; style?: React.CSSProperties }) => (
  <label className="form-label" style={style}>
    {label}
    {required && <span className="req" aria-hidden="true">*</span>}
  </label>
)
