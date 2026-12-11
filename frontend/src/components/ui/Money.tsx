import { formatUsd, useMoney, type MoneyOpts } from '../../lib/money'

/**
 * An amount stored in USD, shown the way the user chose (lib/money.ts).
 * In "both", the peso figure sits under the dollars in a smaller, quieter line,
 * so table columns stay narrow and the dollar figures still line up.
 */
export default function Money({ value, round, className }: { value: unknown; className?: string } & MoneyOpts) {
  const money = useMoney()
  const alt = money.secondary(value, { round })
  if (!alt) return <span className={className}>{money.primary(value, { round })}</span>
  return (
    <span className={`money-both${className ? ` ${className}` : ''}`}>
      <span>{money.primary(value, { round })}</span>
      <span className="money-alt">{alt}</span>
    </span>
  )
}

/** The peso line under a headline figure in "both" (nothing otherwise). */
export function MoneyAlt({ value, round }: { value: unknown } & MoneyOpts) {
  const alt = useMoney().secondary(value, { round })
  return alt ? <span className="stat-alt">{alt}</span> : null
}

/**
 * Under a USD price input: "≈ ₱76,866" for users who view pesos. Prices are always
 * entered in dollars, so this only helps people who think in pesos check the figure.
 */
export function MoneyHint({ value }: { value: unknown }) {
  const hint = useMoney().hint(value)
  return hint ? <span className="money-hint" aria-live="polite">{hint}</span> : null
}

/** A total inside a USD entry form: always dollars, with the peso hint beside it. */
export function UsdAmount({ value }: { value: unknown }) {
  const hint = useMoney().hint(value)
  return <>{formatUsd(value)}{hint && <span className="money-hint inline">{hint}</span>}</>
}
