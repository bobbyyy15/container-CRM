import React from 'react'
import { Ic, I } from './icons'

export const BADGE_MAP: Record<string, string> = {
  'Proceed': 'b-green', 'Active': 'b-green', 'Completed': 'b-green', 'Accepted': 'b-green',
  'Converted to Sale': 'b-green', 'Converted': 'b-green', 'Picked Up': 'b-green', 'Available': 'b-green',
  'Removed': 'b-red', 'Lost': 'b-red', 'Rejected': 'b-red', 'Overdue': 'b-red', 'Cancelled': 'b-red',
  'Validation Rejected': 'b-red', 'Quotation Rejected': 'b-red', 'Bounced': 'b-red', 'Hard Bounce': 'b-red',
  'Unsubscribed': 'b-red', 'Spam Complaint': 'b-red',
  'Pending': 'b-amber', 'Awaiting Response': 'b-amber', 'Under Review': 'b-amber', 'Pending Validation': 'b-amber',
  'Soft Bounce': 'b-amber',
  'New Inquiry': 'b-blue', 'Draft': 'b-blue', 'Call/Text': 'b-green', 'Quotation Created': 'b-blue',
  'Calls Only': 'b-blue', 'Mail Delivery Report': 'b-blue', 'Scheduled': 'b-blue', 'Confirmed': 'b-blue', 'Sent': 'b-blue',
  'Text Only': 'b-purple', 'Negotiating': 'b-purple', 'Negotiation': 'b-purple',
  'Quotation Required': 'b-amber', 'Quotation Sent': 'b-teal',
  'Unavailable': 'b-gray',
}

// Status reads as a coloured dot plus the word, so it never depends on colour alone.
const STATUS_TONE: Record<string, string> = { 'b-green': 'ok', 'b-red': 'bad', 'b-amber': 'warn', 'b-orange': 'warn', 'b-blue': 'info' }
export const Badge = ({ status }: { status: string }) => (
  <span className={`status ${STATUS_TONE[BADGE_MAP[status]] ?? ''}`}>{status}</span>
)

type SmartChipOption = { value: string; label: string; bg: string; color: string; dot: string }

const DEFAULT_SMART_STATUS_OPTIONS: SmartChipOption[] = [
  { value: 'Pending', label: 'Pending', bg: 'var(--amber-bg, #FEF3C7)', color: 'var(--amber, #92400E)', dot: '#D97706' },
  { value: 'Won', label: 'Won', bg: 'var(--green-bg, #D1FAE5)', color: 'var(--green, #065F46)', dot: '#059669' },
  { value: 'Cancelled', label: 'Cancelled', bg: 'var(--red-bg, #FEE2E2)', color: 'var(--red, #991B1B)', dot: '#DC2626' },
]

export const StatusSmartChip = ({
  status,
  onStatusChange,
  options = DEFAULT_SMART_STATUS_OPTIONS,
  disabled = false,
}: {
  status: string
  onStatusChange: (newStatus: string) => void
  options?: SmartChipOption[]
  disabled?: boolean
}) => {
  const normalized = (status || '').toLowerCase().trim()
  const current = options.find(option =>
    option.value.toLowerCase() === normalized
    || (normalized === 'converted to sale' && option.value === 'Won')
    || (normalized === 'lost' && option.value === 'Cancelled')
  ) || {
    value: status || 'Pending',
    label: status || 'Pending',
    bg: 'var(--s3)',
    color: 'var(--t2)',
    dot: 'var(--t4)',
  }

  // Dot + text like every other status; the select border is the only hint it's editable.
  return (
    <span className="status-select">
      <span className="status-select-dot" style={{ background: current.dot }} aria-hidden="true" />
      <select
        value={current.value}
        disabled={disabled}
        onChange={event => onStatusChange(event.target.value)}
        title={disabled ? undefined : 'Change status'}
        aria-label="Status"
      >
        {options.map(option => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
    </span>
  )
}

export const Trend = ({ val, up, white }: { val: string | number; up?: boolean; white?: boolean }) => {
  const strVal = String(val)
  const isZero = strVal === '0' || strVal === '0%'
  const numericVal = parseFloat(strVal.replace(/[^0-9.-]+/g, "") || "0")
  const isUp = up !== undefined ? up : numericVal > 0
  const isDown = !isUp && numericVal < 0

  if (isZero) {
    return (
      <span className={`trend ${white ? 'trend-up-white' : 'trend-neutral'}`}>
        - {strVal}
      </span>
    )
  }

  return (
    <span className={`trend ${white ? 'trend-up-white' : isUp ? 'trend-up' : 'trend-down'}`}>
      {isUp ? '↑' : '↓'} {strVal}
    </span>
  )
}

export const Prog = ({ pct, color = '#315EF6', tall }: { pct: number; color?: string; tall?: boolean }) => {
  // Callers pass done/target, so an unconfigured target of 0 arrives as Infinity.
  // isNaN() does not catch that, and Math.min then clamps it to a full bar --
  // which read as "complete" on the Outreach Dashboard when nothing was set.
  const safePct = Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : 0
  return (
    <div className={`prog${tall ? ' tall' : ''}`}>
      <div className="prog-fill" style={{ width: `${safePct}%`, background: color }} />
    </div>
  )
}

export const Divider = () => <div className="divider" />

// Filled dot = eligible, hollow ring = not. Labelled for screen readers.
export const EligDot = ({ on, label }: { on: boolean; label?: string }) => (
  <span className={`elig-dot${on ? ' on' : ''}`} role="img" aria-label={`${label ? label + ': ' : ''}${on ? 'yes' : 'no'}`} />
)

// Plain text: blue is reserved for selection and the current item.
export const ChipPIC = ({ label }: { label: string }) => (
  <span className="pic">{label || <span className="nil">—</span>}</span>
)

export const getRankBadgeStyle = (index: number): React.CSSProperties => {
  if (index === 0) {
    // 1st: Gold
    return { background: '#FEF3C7', color: '#D97706' }
  }
  if (index === 1) {
    // 2nd: Silver
    return { background: '#E2E8F0', color: '#475569' }
  }
  if (index === 2) {
    // 3rd: Bronze
    return { background: '#FFEDD5', color: '#9A3412' }
  }
  // 4th+: Default
  return { background: 'var(--s3)', color: 'var(--t4)' }
}

export const RankBadge = ({
  rank,
  index,
  size = 22,
}: {
  rank?: number
  index?: number
  size?: number
}) => {
  const idx = index !== undefined ? index : (rank !== undefined ? rank - 1 : 0)
  const displayRank = rank !== undefined ? rank : (index !== undefined ? index + 1 : 1)
  const style = getRankBadgeStyle(idx)

  return (
    <span
      style={{
        width: size,
        height: size,
        borderRadius: 6,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: 11,
        fontWeight: 700,
        ...style,
      }}
    >
      {displayRank}
    </span>
  )
}

