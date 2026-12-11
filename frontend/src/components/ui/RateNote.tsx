import { formatRate, formatRateDate, useMoney } from '../../lib/money'

/**
 * Says which rate converted the pesos on this screen ("Converted at ₱64.06 per $1,
 * European Central Bank, Dec 10, 2026"), or that pesos are unavailable and amounts
 * are in dollars. Renders nothing for users who see dollars only.
 */
export default function RateNote({ className }: { className?: string }) {
  const { pref, rate } = useMoney()
  if (pref === 'usd') return null
  return (
    <p className={`rate-note${className ? ` ${className}` : ''}`}>
      {rate
        ? <>Pesos converted at {formatRate(rate)} · {rate.source}, {formatRateDate(rate)}. Exports stay in US dollars.</>
        : <>The peso rate isn’t available right now, so amounts are shown in US dollars.</>}
    </p>
  )
}
