/**
 * Isometric container yard for the login screen.
 *
 * Everything here is plain DOM in a CSS `preserve-3d` scene: no canvas, no
 * WebGL, no extra dependency. The ground plane is tilted once on `.auth-yard`;
 * each box sits on that plane in flat x/y and stacks upward with `translateZ`.
 *
 * The scene runs one 16 s story on a single shared timeline:
 *   1. the gantry lifts the top container off a stack and sets it on a waiting
 *      truck, which drives off;
 *   2. a loaded truck arrives and the gantry stacks its container.
 * The two containers are the same colour, so the end frame (container 2 on the
 * stack) and the start frame (container 1 on the stack) are identical and the
 * loop has no visible jump. Every moving part is keyed from the TIMELINE table
 * below, so the parts can't drift out of sync.
 *
 * Under prefers-reduced-motion the global rule ends the animations at once and
 * each part falls back to its inline transform, which is the start frame.
 *
 * Styles live in `src/styles/auth.css`.
 */
import type React from 'react'

type BoxProps = {
  x?: number
  y?: number
  /** Height off the ground. */
  z?: number
  /** Length (x), depth (y) and height (z) of the box. */
  w?: number
  d?: number
  h?: number
  color?: string
  className?: string
  /** Draw the lid. Lower boxes in a stack that is never uncovered can skip it. */
  capped?: boolean
}

const boxVars = (w: number, d: number, h: number, color: string) =>
  ({
    ['--w' as string]: `${w}px`,
    ['--d' as string]: `${d}px`,
    ['--h' as string]: `${h}px`,
    ['--c' as string]: color,
  }) as React.CSSProperties

/** A solid box: lid, the long side facing the camera and the near end. */
function Box({ x = 0, y = 0, z = 0, w = 78, d = 34, h = 30, color = '#315EF6', className, capped = true }: BoxProps) {
  return (
    <div
      className={`ctr${className ? ` ${className}` : ''}`}
      style={{ ...boxVars(w, d, h, color), left: x, top: y, transform: `translateZ(${z}px)` }}
    >
      <i className="f-side" />
      <i className="f-end" />
      {capped && <i className="f-top" />}
    </div>
  )
}

/** Soft contact shadow on the ground. */
function Shadow({ x = 0, y = 0, w = 78, d = 34 }: BoxProps) {
  return (
    <div className="ctr" style={{ ...boxVars(w, d, 30, '#000'), left: x, top: y }}>
      <i className="f-shadow" />
    </div>
  )
}

const BLUE = '#315EF6'
const NAVY = '#1E293B'
const TEAL = '#0D9488'
const RUST = '#EA580C'
const STEEL = '#64748B'
const RED = '#DC2626'

/** Static stacks around the yard. [x, y, colours bottom-to-top] */
const STACKS: Array<[number, number, string[]]> = [
  // Behind the lane, clear of the gantry on screen.
  [20, 70, [NAVY, BLUE, TEAL]],
  [110, 70, [RUST, STEEL]],
  [540, 110, [TEAL, RUST]],
  // In front of the lane.
  [30, 280, [TEAL, RED]],
  [440, 270, [BLUE, NAVY]],
  [530, 270, [NAVY]],
]

/* ---------- Geometry ---------- */
const CTR_X = 262          // x of a container under the gantry
const STACK_Y = 268        // the stack the gantry works
const LANE_Y = 187         // a container sitting on a truck in the lane
const ON_STACK = 60        // container bottom when it is third on the stack
const ON_TRUCK = 6         // container bottom on the truck bed
const HIGH = 100           // container bottom while it is carried
const TROLLEY_Z = 140      // underside of the trolley, where the ropes start
const ROPE_MAX = 100       // longest rope drop (spreader resting on a truck load)
const PARK_X = 258         // truck bed x when parked under the gantry
const OFF_RIGHT = 900      // fully outside the clipped scene
const OFF_LEFT = -420
const DRIVE = OFF_RIGHT - PARK_X

type P = [number, number, number]
const tf = ([x, y, z]: P) => `translate3d(${x}px, ${y}px, ${z}px)`

/**
 * Container positions over the loop, as [percent, x, y, z of the container's
 * bottom]. The spreader, ropes and trolley follow whichever container is
 * being handled.
 */
const C1: Array<[number, P]> = [
  [0, [CTR_X, STACK_Y, ON_STACK]],
  [6, [CTR_X, STACK_Y, ON_STACK]],
  [14, [CTR_X, STACK_Y, HIGH]],
  [26, [CTR_X, LANE_Y, HIGH]],
  [34, [CTR_X, LANE_Y, ON_TRUCK]],
  [40, [CTR_X, LANE_Y, ON_TRUCK]],
  [52, [CTR_X + DRIVE, LANE_Y, ON_TRUCK]],
  [100, [CTR_X + DRIVE, LANE_Y, ON_TRUCK]],
]
const C2: Array<[number, P]> = [
  [0, [OFF_LEFT + 4, LANE_Y, ON_TRUCK]],
  [52.01, [OFF_LEFT + 4, LANE_Y, ON_TRUCK]],
  [66, [CTR_X, LANE_Y, ON_TRUCK]],
  [76, [CTR_X, LANE_Y, ON_TRUCK]],
  [84, [CTR_X, LANE_Y, HIGH]],
  [94, [CTR_X, STACK_Y, HIGH]],
  [100, [CTR_X, STACK_Y, ON_STACK]],
]
const TRUCK: Array<[number, P]> = [
  [0, [PARK_X, LANE_Y + 2, 0]],
  [40, [PARK_X, LANE_Y + 2, 0]],
  [52, [OFF_RIGHT, LANE_Y + 2, 0]],
  [52.01, [OFF_LEFT, LANE_Y + 2, 0]],
  [66, [PARK_X, LANE_Y + 2, 0]],
  [100, [PARK_X, LANE_Y + 2, 0]],
]
/** Spreader as [percent, y of the container it serves, z of the spreader's underside]. */
const SPREADER: Array<[number, number, number]> = [
  [0, STACK_Y, ON_STACK + 30],
  [6, STACK_Y, ON_STACK + 30],
  [14, STACK_Y, HIGH + 30],
  [26, LANE_Y, HIGH + 30],
  [34, LANE_Y, ON_TRUCK + 30],
  [38, LANE_Y, ON_TRUCK + 30],
  [46, LANE_Y, HIGH + 30],
  [70, LANE_Y, HIGH + 30],
  [76, LANE_Y, ON_TRUCK + 30],
  [84, LANE_Y, HIGH + 30],
  [94, STACK_Y, HIGH + 30],
  [100, STACK_Y, ON_STACK + 30],
]

const SPREADER_H = 4
const spreaderAt = (y: number, z: number): P => [CTR_X - 2, y + 2, z]
const trolleyAt = (y: number): P => [246, y + 6, TROLLEY_Z]
const ropeAt = (x: number, y: number, z: number) => {
  const drop = TROLLEY_Z - (z + SPREADER_H)
  return `${tf([x, y + 16, TROLLEY_Z])} scale3d(1, 1, ${Math.max(0.01, drop / ROPE_MAX).toFixed(3)})`
}

const keyframes = (name: string, stops: Array<[number, string]>) =>
  `@keyframes ${name}{${stops.map(([p, t]) => `${p}%{transform:${t}}`).join('')}}`

const CSS = [
  keyframes('yard-c1', C1.map(([p, v]) => [p, tf(v)])),
  keyframes('yard-c2', C2.map(([p, v]) => [p, tf(v)])),
  keyframes('yard-truck', TRUCK.map(([p, v]) => [p, tf(v)])),
  keyframes('yard-spreader', SPREADER.map(([p, y, z]) => [p, tf(spreaderAt(y, z))])),
  keyframes('yard-trolley', SPREADER.map(([p, y]) => [p, tf(trolleyAt(y))])),
  keyframes('yard-rope-a', SPREADER.map(([p, y, z]) => [p, ropeAt(CTR_X + 14, y, z)])),
  keyframes('yard-rope-b', SPREADER.map(([p, y, z]) => [p, ropeAt(CTR_X + 62, y, z)])),
].join('')

const mover = (name: string, start: string): React.CSSProperties => ({
  transform: start,
  animationName: name,
})

export default function ContainerYard() {
  const [, s0y, s0z] = SPREADER[0]
  return (
    <div className="auth-stage" aria-hidden="true">
      <style>{CSS}</style>
      <div className="auth-scene">
        <div className="auth-yard">
          <div className="auth-ground" />
          <div className="auth-lane" />

          {STACKS.map(([x, y, colors], i) => (
            <div className="auth-group" key={i}>
              <Shadow x={x} y={y} />
              {colors.map((color, level) => (
                <Box key={level} x={x} y={y} z={level * 30} color={color} capped={level === colors.length - 1} />
              ))}
            </div>
          ))}

          {/* The stack the gantry works: two fixed boxes, the third comes and goes. */}
          <div className="auth-group">
            <Shadow x={CTR_X} y={STACK_Y} />
            <Box x={CTR_X} y={STACK_Y} z={0} color={NAVY} capped={false} />
            <Box x={CTR_X} y={STACK_Y} z={30} color={STEEL} />
          </div>

          {/* Truck: flat bed plus cab, with its own shadow. */}
          <div className="auth-move" style={mover('yard-truck', tf(TRUCK[0][1]))}>
            <Shadow x={0} y={0} w={110} d={30} />
            <Box x={0} y={0} w={86} d={30} h={6} color="#475569" className="steel" />
            <Box x={88} y={0} w={22} d={30} h={26} color={NAVY} className="cab" />
          </div>

          <div className="auth-move" style={mover('yard-c1', tf(C1[0][1]))}>
            <Box color={BLUE} />
          </div>
          <div className="auth-move" style={mover('yard-c2', tf(C2[0][1]))}>
            <Box color={BLUE} />
          </div>

          {/* Gantry: four legs, two girders along the travel direction, end ties. */}
          <div className="auth-group">
            {[[250, 146], [250, 318], [346, 146], [346, 318]].map(([x, y]) => (
              <Box key={`${x}-${y}`} x={x} y={y} w={8} d={8} h={130} color={STEEL} className="steel" />
            ))}
            <Box x={250} y={146} z={130} w={8} d={180} h={10} color={STEEL} className="steel" />
            <Box x={346} y={146} z={130} w={8} d={180} h={10} color={STEEL} className="steel" />
            <Box x={258} y={146} z={130} w={88} d={8} h={10} color={STEEL} className="steel" />
            <Box x={258} y={318} z={130} w={88} d={8} h={10} color={STEEL} className="steel" />
          </div>

          <div className="auth-move" style={mover('yard-trolley', tf(trolleyAt(s0y)))}>
            <Box w={116} d={22} h={8} color="#94A3B8" className="steel" />
          </div>
          <div className="auth-move" style={mover('yard-rope-a', ropeAt(CTR_X + 14, s0y, s0z))}>
            <Box z={-ROPE_MAX} w={2} d={2} h={ROPE_MAX} color="#334155" className="steel" capped={false} />
          </div>
          <div className="auth-move" style={mover('yard-rope-b', ropeAt(CTR_X + 62, s0y, s0z))}>
            <Box z={-ROPE_MAX} w={2} d={2} h={ROPE_MAX} color="#334155" className="steel" capped={false} />
          </div>
          <div className="auth-move" style={mover('yard-spreader', tf(spreaderAt(s0y, s0z)))}>
            <Box w={82} d={30} h={SPREADER_H} color="#CBD5E1" className="steel" />
          </div>
        </div>
      </div>
    </div>
  )
}
