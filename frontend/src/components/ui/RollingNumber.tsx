import { useEffect, useRef, useState } from 'react'

/**
 * A formatted number whose digits roll like an odometer when the value changes
 * (e.g. "$12,480" → "$9,310" after a period filter). Each digit is a 0–9 strip
 * clipped to one line and moved with a transform, so it stays on the compositor.
 *
 * - First render shows the value as is; only later changes roll.
 * - Characters are matched from the right, so units, tens and hundreds stay in
 *   their columns when the number of digits changes. New columns fade in.
 * - Non-digits ($ , . % -) are plain text.
 * - Needs tabular figures (Geist has them; .stat-value turns them on) so every
 *   column is the same width and nothing shifts while rolling.
 * - Screen readers get the final value once, not ten digits per column.
 * - Reduced motion: the global rule makes the transition instant.
 */
export default function RollingNumber({ value }: { value: string | number }) {
  const text = String(value)
  // Transitions are enabled only after the first paint, so the initial value
  // doesn't roll up from zero.
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const raf = requestAnimationFrame(() => setReady(true))
    return () => cancelAnimationFrame(raf)
  }, [])

  const chars = text.split('')
  // Columns beyond the previous value's length are new: those fade in.
  const prevLen = useRef(chars.length)
  const grewFrom = ready ? prevLen.current : chars.length
  useEffect(() => { prevLen.current = chars.length })
  const fresh = (fromRight: number) => (fromRight >= grewFrom ? ' roll-new' : '')
  return (
    <span className={`roll${ready ? ' ready' : ''}`} aria-label={text} role="text">
      {chars.map((ch, i) => {
        const fromRight = chars.length - 1 - i
        const digit = ch >= '0' && ch <= '9' ? Number(ch) : null
        // Keyed by column from the right: the same column keeps its element and
        // rolls; a column that didn't exist before mounts fresh (and fades in).
        if (digit === null) return <span key={`c${fromRight}`} className={`roll-char${fresh(fromRight)}`} aria-hidden="true">{ch}</span>
        return (
          <span key={`d${fromRight}`} className={`roll-digit${fresh(fromRight)}`} aria-hidden="true">
            <span
              className="roll-strip"
              style={{ transform: `translateY(${-digit * 10}%)`, transitionDelay: `${Math.min(fromRight, 6) * 18}ms` }}
            >
              0<br />1<br />2<br />3<br />4<br />5<br />6<br />7<br />8<br />9
            </span>
          </span>
        )
      })}
    </span>
  )
}
