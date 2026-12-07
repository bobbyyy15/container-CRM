import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type React from 'react'

/**
 * Sign-in transition: the logo's blue floods the screen from the logo itself,
 * the logo turns white as the flood passes under it, the workspace loads behind
 * the blue, and the flood drains back into the sidebar logo.
 *
 *   cover    circle grows from the login logo's symbol to the farthest corner
 *   hold     App swaps the login for the workspace underneath (onCovered)
 *   reveal   once the profile is ready, the circle shrinks into the sidebar
 *            logo while the white logo glides onto it; then onDone
 *
 * The white logo sits inside the clipped layer, so it only shows where the blue
 * has reached: that is what makes the logo appear to invert as the flood passes.
 * Clip-path transitions retarget from the current shape, and every stage has a
 * timer fallback so a missed transitionend can't strand the overlay.
 * Under reduced motion it is a short fade in and out instead.
 */

/** Centre of the stacked-C symbol inside the horizontal lockup (viewBox 1070.93 × 256). */
const SYMBOL_X = 134 / 1070.93
const COVER_MS = 620
const REVEAL_MS = 520
const MIN_HOLD_MS = 300
const MAX_HOLD_MS = 4000
const FADE_MS = 240
const EASE = 'cubic-bezier(0.65, 0, 0.35, 1)'

export type LogoRect = { left: number; top: number; width: number; height: number }

/** First matching element that is actually rendered (light and dark lockups both exist). */
const visibleRect = (selector: string): LogoRect | null => {
  for (const el of Array.from(document.querySelectorAll(selector))) {
    const r = el.getBoundingClientRect()
    if (r.width > 0 && r.height > 0) return { left: r.left, top: r.top, width: r.width, height: r.height }
  }
  return null
}

/** Where the login logo is right now. Call before the login screen unmounts. */
export const measureLoginLogo = () => visibleRect('.auth-lockup')

const symbolCenter = (r: LogoRect) => ({ x: r.left + r.width * SYMBOL_X, y: r.top + r.height / 2 })

type Stage = 'start' | 'covering' | 'covered' | 'revealing' | 'fading'

export default function AuthTransition({ from, ready, onCovered, onDone }: {
  /** Login logo position; null starts fully covered (returning from a Google redirect). */
  from: LogoRect | null
  /** The workspace has what it needs to draw (profile loaded). */
  ready: boolean
  onCovered: () => void
  onDone: () => void
}) {
  const reduce = useRef(window.matchMedia('(prefers-reduced-motion: reduce)').matches).current
  const origin = useRef(from ? symbolCenter(from) : { x: window.innerWidth / 2, y: window.innerHeight / 2 }).current
  const radius = useRef(Math.hypot(
    Math.max(origin.x, window.innerWidth - origin.x),
    Math.max(origin.y, window.innerHeight - origin.y),
  ) + 2).current
  // Reduced motion also starts empty, then fades the blue in (no circle).
  const [stage, setStage] = useState<Stage>(from || reduce ? 'start' : 'covered')
  const [target, setTarget] = useState<{ x: number; y: number; scale: number; dx: number; dy: number } | null>(null)
  const coveredCalled = useRef(false)
  const [holdElapsed, setHoldElapsed] = useState(false)
  const callbacks = useRef({ onCovered, onDone })
  callbacks.current = { onCovered, onDone }

  // cover: paint the empty circle first, then grow it.
  useLayoutEffect(() => {
    if (stage !== 'start') return
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => setStage('covering')))
    return () => cancelAnimationFrame(raf)
  }, [stage])

  useEffect(() => {
    if (stage !== 'covering') return
    const t = window.setTimeout(() => setStage('covered'), (reduce ? FADE_MS : COVER_MS) + 120)
    return () => window.clearTimeout(t)
  }, [stage])

  // hold: hand over to the workspace, then wait for it (with a floor and a ceiling).
  // (Kept apart so StrictMode's effect re-run can't cancel the floor after the
  // once-only handover has fired.)
  useEffect(() => {
    if (stage !== 'covered' || coveredCalled.current) return
    coveredCalled.current = true
    callbacks.current.onCovered()
  }, [stage])

  useEffect(() => {
    if (stage !== 'covered') return
    const floor = window.setTimeout(() => setHoldElapsed(true), MIN_HOLD_MS)
    return () => window.clearTimeout(floor)
  }, [stage])

  // Reveal once the floor has passed and the workspace is ready...
  useEffect(() => {
    if (stage === 'covered' && holdElapsed && ready) startReveal()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, holdElapsed, ready])

  // ...or at the ceiling regardless, so a hung profile request can't trap the user.
  useEffect(() => {
    if (stage !== 'covered') return
    const ceiling = window.setTimeout(() => startReveal(), MAX_HOLD_MS)
    return () => window.clearTimeout(ceiling)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage])

  const revealStarted = useRef(false)
  const startReveal = () => {
    if (revealStarted.current) return
    revealStarted.current = true
    if (reduce) { setStage('fading'); return }
    // Drain into the sidebar logo when it's on screen (not on phones, where the
    // sidebar is off-canvas); otherwise fade out.
    const sb = visibleRect('.sb-lockup')
    if (!sb || sb.left < 0 || sb.left > window.innerWidth) { setStage('fading'); return }
    const end = symbolCenter(sb)
    const startLogo = from
    const scale = startLogo ? sb.height / startLogo.height : 1
    const startCenter = startLogo ? symbolCenter(startLogo) : end
    setTarget({ x: end.x, y: end.y, scale, dx: end.x - startCenter.x, dy: end.y - startCenter.y })
    setStage('revealing')
  }

  useEffect(() => {
    if (stage !== 'revealing' && stage !== 'fading') return
    const t = window.setTimeout(() => callbacks.current.onDone(), (stage === 'fading' ? FADE_MS : REVEAL_MS) + 120)
    return () => window.clearTimeout(t)
  }, [stage])

  const onTransitionEnd = (e: React.TransitionEvent) => {
    if (e.target !== e.currentTarget) return
    if (stage === 'covering') setStage('covered')
    else if (stage === 'revealing' || stage === 'fading') callbacks.current.onDone()
  }

  const clip =
    stage === 'start' ? `circle(0px at ${origin.x}px ${origin.y}px)`
      : stage === 'revealing' && target ? `circle(0px at ${target.x}px ${target.y}px)`
        : `circle(${radius}px at ${origin.x}px ${origin.y}px)`

  const layer: React.CSSProperties = {
    position: 'fixed',
    inset: 0,
    zIndex: 10000,
    background: 'var(--brand, #315EF6)',
    clipPath: reduce ? undefined : clip,
    opacity: stage === 'fading' ? 0 : reduce && stage === 'start' ? 0 : 1,
    transition:
      stage === 'covering' ? (reduce ? `opacity ${FADE_MS}ms ease` : `clip-path ${COVER_MS}ms ${EASE}`)
        : stage === 'revealing' ? `clip-path ${REVEAL_MS}ms ${EASE}`
          : stage === 'fading' ? `opacity ${FADE_MS}ms ease`
            : 'none',
    pointerEvents: 'all',
    cursor: 'progress',
  }

  return (
    <div className="auth-flood" style={layer} onTransitionEnd={onTransitionEnd} role="status" aria-live="polite" aria-label="Signing you in">
      {from && (
        <img
          src="/brand/containercrm-horizontal-reversed.svg"
          alt=""
          aria-hidden="true"
          style={{
            position: 'fixed',
            left: from.left,
            top: from.top,
            width: from.width,
            height: from.height,
            maxWidth: 'none',
            transformOrigin: `${SYMBOL_X * 100}% 50%`,
            transform: stage === 'revealing' && target ? `translate(${target.dx}px, ${target.dy}px) scale(${target.scale})` : 'none',
            transition: stage === 'revealing' ? `transform ${REVEAL_MS}ms ${EASE}` : 'none',
          }}
        />
      )}
    </div>
  )
}
