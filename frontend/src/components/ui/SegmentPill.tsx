import { useLayoutEffect, useRef } from 'react'

/**
 * Sliding selection pill for a `.segmented` control. Drop it in as the first
 * child; it follows whichever sibling button has aria-pressed="true".
 *
 * It moves with a CSS transition on transform and width, so a quick second
 * click retargets from wherever the pill is, instead of restarting. The first
 * placement is instant (no slide in from the left edge on mount).
 */
export default function SegmentPill() {
  const ref = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    const pill = ref.current
    const group = pill?.parentElement
    if (!pill || !group) return

    const place = () => {
      const on = group.querySelector<HTMLElement>('button[aria-pressed="true"]')
      if (!on) { pill.style.opacity = '0'; return }
      pill.style.opacity = '1'
      pill.style.width = `${on.offsetWidth}px`
      pill.style.transform = `translateX(${on.offsetLeft}px)`
    }

    place()
    // Turn the transition on only after the first position is painted.
    const raf = requestAnimationFrame(() => pill.classList.add('ready'))

    const mo = new MutationObserver(place)
    mo.observe(group, { subtree: true, attributes: true, attributeFilter: ['aria-pressed'], childList: true, characterData: true })
    const ro = new ResizeObserver(place)
    ro.observe(group)

    return () => { cancelAnimationFrame(raf); mo.disconnect(); ro.disconnect() }
  }, [])

  return <span ref={ref} className="seg-pill" aria-hidden="true" />
}
