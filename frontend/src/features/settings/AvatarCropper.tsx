import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type WheelEvent } from 'react'
import { Ic, I } from '../../components/ui/icons'

/** Stage and crop window, in CSS px. The crop window is the square that becomes the picture. */
const STAGE = 300
const CROP = 240
const OUT = 512
const MAX_ZOOM = 4

type Offset = { x: number; y: number }

/** Small and large versions flank the zoom slider. */
const PictureIcon = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="4" width="18" height="16" rx="2.5" />
    <circle cx="9" cy="10" r="1.6" />
    <path d="m21 16-5.2-5.2a1.5 1.5 0 0 0-2.1 0L5 19.5" />
  </svg>
)

/**
 * Lets the user position and zoom a picture inside a square, then returns the square
 * as a 512 px image. Drag (or arrow keys) to move, slider, wheel or +/- to zoom.
 */
export default function AvatarCropper({ file, onCancel, onDone, busy }: {
  file: File
  onCancel: () => void
  onDone: (blob: Blob) => void
  busy: boolean
}) {
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [offset, setOffset] = useState<Offset>({ x: 0, y: 0 })
  const drag = useRef<{ id: number; x: number; y: number; start: Offset } | null>(null)
  const stageRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let live = true
    const u = URL.createObjectURL(file)
    const el = new Image()
    el.onload = () => { if (live) { setImg(el); setUrl(u) } }
    el.onerror = () => { if (live) setLoadError(true) }
    el.src = u
    return () => { live = false; URL.revokeObjectURL(u) }
  }, [file])

  useEffect(() => { if (img) stageRef.current?.focus() }, [img])

  // Image size at zoom 1: just covers the crop window.
  const base = img ? Math.max(CROP / img.naturalWidth, CROP / img.naturalHeight) : 1
  const dispW = img ? img.naturalWidth * base * zoom : 0
  const dispH = img ? img.naturalHeight * base * zoom : 0

  const clamp = useCallback((o: Offset, w: number, h: number): Offset => {
    const mx = Math.max(0, (w - CROP) / 2)
    const my = Math.max(0, (h - CROP) / 2)
    return { x: Math.min(mx, Math.max(-mx, o.x)), y: Math.min(my, Math.max(-my, o.y)) }
  }, [])

  const applyZoom = (next: number) => {
    if (!img) return
    const z = Math.min(MAX_ZOOM, Math.max(1, next))
    const ratio = z / zoom
    setZoom(z)
    setOffset(o => clamp({ x: o.x * ratio, y: o.y * ratio }, img.naturalWidth * base * z, img.naturalHeight * base * z))
  }

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!img || drag.current) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, start: offset }
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    setOffset(clamp({ x: d.start.x + e.clientX - d.x, y: d.start.y + e.clientY - d.y }, dispW, dispH))
  }
  const endDrag = (e: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.id === e.pointerId) drag.current = null
  }
  const onWheel = (e: WheelEvent<HTMLDivElement>) => applyZoom(zoom * Math.exp(-e.deltaY * 0.0015))

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 32 : 8
    const moves: Record<string, Offset> = { ArrowLeft: { x: step, y: 0 }, ArrowRight: { x: -step, y: 0 }, ArrowUp: { x: 0, y: step }, ArrowDown: { x: 0, y: -step } }
    if (moves[e.key]) {
      e.preventDefault()
      setOffset(o => clamp({ x: o.x + moves[e.key].x, y: o.y + moves[e.key].y }, dispW, dispH))
    } else if (e.key === '+' || e.key === '=') { e.preventDefault(); applyZoom(zoom + 0.2) }
    else if (e.key === '-') { e.preventDefault(); applyZoom(zoom - 0.2) }
  }

  useEffect(() => {
    const onEsc = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape' && !busy) onCancel() }
    window.addEventListener('keydown', onEsc)
    return () => window.removeEventListener('keydown', onEsc)
  }, [busy, onCancel])

  const save = () => {
    if (!img) return
    const scale = base * zoom
    const imgLeft = STAGE / 2 + offset.x - dispW / 2
    const imgTop = STAGE / 2 + offset.y - dispH / 2
    const sx = ((STAGE - CROP) / 2 - imgLeft) / scale
    const sy = ((STAGE - CROP) / 2 - imgTop) / scale
    const sw = CROP / scale
    const canvas = document.createElement('canvas')
    canvas.width = OUT
    canvas.height = OUT
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, sx, sy, sw, sw, 0, 0, OUT, OUT)
    // WebP where the browser can encode it; otherwise it hands back PNG, which is also accepted.
    canvas.toBlob(blob => { if (blob) onDone(blob) }, 'image/webp', 0.9)
  }

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="crop-title" onClick={busy ? undefined : onCancel}>
      <div className="modal crop-modal" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title" id="crop-title">Position your picture</h2>
          <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label="Close" onClick={onCancel} disabled={busy}>
            <Ic n={I.x} size={14} />
          </button>
        </div>
        <div className="modal-body crop-body">
          {loadError ? (
            <div role="alert" className="notice bad">This file couldn’t be opened as an image. Try a JPG, PNG or WebP.</div>
          ) : (
            <>
              <div
                ref={stageRef}
                className={`crop-stage${img ? '' : ' loading'}`}
                style={{ width: STAGE, height: STAGE }}
                tabIndex={0}
                role="application"
                aria-label="Picture position. Drag or use the arrow keys to move it, plus and minus to zoom."
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                onWheel={onWheel}
                onKeyDown={onKeyDown}
              >
                {img && url && (
                  <img
                    src={url} alt="" draggable={false} className="crop-img"
                    style={{ width: dispW, height: dispH, transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))` }}
                  />
                )}
                <div className="crop-window" style={{ width: CROP, height: CROP }} aria-hidden="true" />
              </div>
              <label className="crop-zoom">
                <span className="sr-only">Zoom</span>
                <PictureIcon size={13} />
                <input
                  type="range" min={1} max={MAX_ZOOM} step={0.01} value={zoom}
                  onChange={e => applyZoom(Number(e.target.value))} disabled={!img}
                />
                <PictureIcon size={18} />
              </label>
            </>
          )}
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>Cancel</button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={!img || busy}>
            {busy ? 'Saving…' : 'Save picture'}
          </button>
        </div>
      </div>
    </div>
  )
}
