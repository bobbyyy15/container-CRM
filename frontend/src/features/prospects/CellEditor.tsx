import type React from 'react'
import { useEffect, useRef } from 'react'
import SuggestInput from '../../components/ui/SuggestInput'
import { formatPhoneAsYouType } from '../../lib/formatters'
import { getCountrySuggestOptions, getStateSuggestOptions, getCitySuggestOptions } from '../../lib/places'
import type { PicOption } from '../pipeline/PipelineDialogs'

type Option = { value: string; label: string }
const opts = (...values: string[]): Option[] => values.map(v => ({ value: v, label: v }))

/** Fields edited with a fixed list instead of free text. */
const SELECT_OPTIONS: Record<string, Option[]> = {
  cat: opts('Proceed', 'Removed'),
  sms: [{ value: '', label: '—' }, ...opts('Call/Text', 'Calls Only', 'Text Only')],
  email: opts('Available', 'Unavailable', 'Mail Delivery Report', 'Bounced', 'Hard Bounce', 'Soft Bounce', 'Unsubscribed', 'Spam Complaint'),
}

const SELECT_STYLE: React.CSSProperties = { width: '100%', height: '100%', border: 'none', borderRadius: 0, padding: '0 6px', fontSize: 12, background: 'transparent' }
const INPUT_STYLE: React.CSSProperties = { width: '100%', height: '100%', border: 'none', borderRadius: 0, padding: '0 8px', fontSize: 12.5, background: 'transparent' }

/**
 * The editor drawn over a cell while it is being edited: a select for list
 * fields, a suggest box for country / state / city, and a text input for the
 * rest. Picking from a list saves at once; for typed values, clicking anywhere
 * outside the cell, Enter or Tab saves. Escape cancels. In the text input, Enter
 * also moves down a row and Tab moves sideways (handled by the sheet).
 */
const CellEditor = ({ field, value, onChange, commit: commitProp, cancel: cancelProp, pics, country, state, onEnter, onTab }: {
  field: string
  value: string
  onChange: (value: string) => void
  /** Save this value (defaults to the current one). */
  commit: (value?: string) => void
  cancel: () => void
  pics: PicOption[]
  /** Current country / state of the row, to narrow the suggestions. */
  country: string
  state: string
  /** Text input only: after Enter saves. */
  onEnter: () => void
  /** Text input only: after Tab saves. */
  onTab: (backwards: boolean) => void
}) => {
  // Save (or cancel) once: a click outside, the blur that may follow it, and a
  // picked suggestion can all fire for the same edit.
  const done = useRef(false)
  const commit = (next?: string) => {
    if (done.current) return
    done.current = true
    commitProp(next)
  }
  const cancel = () => {
    if (done.current) return
    done.current = true
    cancelProp()
  }

  // The sheet's cells call preventDefault on mousedown (for drag-selection), so
  // clicking another cell never moves focus and the editor never blurs. Save on
  // any press outside the editor instead of waiting for Enter.
  const box = useRef<HTMLDivElement>(null)
  const commitRef = useRef(commit)
  commitRef.current = commit
  useEffect(() => {
    const onPress = (event: MouseEvent) => {
      if (box.current && !box.current.contains(event.target as Node)) commitRef.current()
    }
    document.addEventListener('mousedown', onPress, true)
    return () => document.removeEventListener('mousedown', onPress, true)
  }, [])

  const selectOptions = field === 'pic'
    ? [{ value: '', label: 'Unassigned' }, ...pics.map(p => ({ value: p.name, label: p.name }))]
    : SELECT_OPTIONS[field]

  const suggest = field === 'country'
    ? { options: getCountrySuggestOptions(), placeholder: 'US or CA...' }
    : field === 'state'
      ? { options: getStateSuggestOptions(country), placeholder: 'e.g. TX, CA...' }
      : field === 'city'
        ? { options: getCitySuggestOptions(state, country), placeholder: 'Type city...' }
        : null

  return (
    <div
      ref={box}
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 20,
        background: 'var(--ws, #ffffff)',
        display: 'flex',
        alignItems: 'center',
        boxShadow: '0 0 0 2px var(--brand, #315EF6)',
      }}
      onClick={e => e.stopPropagation()}
      onMouseDown={e => e.stopPropagation()}
    >
      {selectOptions ? (
        <select
          autoFocus
          className="inp"
          style={SELECT_STYLE}
          value={value}
          onChange={e => {
            onChange(e.target.value)
            commit(e.target.value)
          }}
          onBlur={() => commit()}
          onKeyDown={e => {
            if (e.key === 'Enter') commit()
            if (e.key === 'Escape') cancel()
          }}
        >
          {selectOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      ) : suggest ? (
        <SuggestInput
          autoFocus
          className="inp"
          inputStyle={INPUT_STYLE}
          value={value}
          onChange={onChange}
          onSelect={item => commit(item.value)}
          onBlur={() => commit()}
          options={suggest.options}
          placeholder={suggest.placeholder}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault()
              commit()
            } else if (e.key === 'Escape') {
              cancel()
            }
          }}
        />
      ) : (
        <input
          autoFocus
          className="inp"
          style={INPUT_STYLE}
          value={value}
          onChange={e => {
            const isPhone = ['phone', 'phone2'].includes(field)
            onChange(isPhone ? formatPhoneAsYouType(e.target.value) : e.target.value)
          }}
          onFocus={e => e.target.select()}
          onBlur={() => commit()}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault()
              commit()
              onEnter()
            } else if (e.key === 'Tab') {
              e.preventDefault()
              commit()
              onTab(e.shiftKey)
            } else if (e.key === 'Escape') {
              cancel()
            }
          }}
        />
      )}
    </div>
  )
}

export default CellEditor
