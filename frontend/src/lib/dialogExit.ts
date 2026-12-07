/**
 * Exit animation for every dialog, drawer and backdrop, with no change to the
 * components that render them.
 *
 * Dialogs here are plain conditional renders (`{open && <div className="overlay">…}`),
 * so React removes them in one step and there is nothing left to animate. This
 * watches for an `.overlay` or `.drawer` leaving the DOM, puts an inert copy
 * back in the same spot, lets the `.exiting` animation in index.css play (the
 * entry path in reverse), then removes the copy.
 *
 * The copy is aria-hidden, inert and ignores the pointer, so focus, screen
 * readers and clicks go straight to whatever is underneath. Only a removed
 * overlay or drawer itself is copied: when a whole screen unmounts, its dialogs
 * go with it instantly. Under reduced motion nothing is copied.
 */

const DURATION_FALLBACK = 300

const isDialogLayer = (node: Node): node is HTMLElement =>
  node instanceof HTMLElement &&
  (node.classList.contains('overlay') || node.classList.contains('drawer')) &&
  !node.classList.contains('exiting')

/** cloneNode copies attributes, not live form state; carry it across so the copy matches. */
const copyFormState = (from: HTMLElement, to: HTMLElement) => {
  const src = from.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('input, textarea, select')
  const dst = to.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('input, textarea, select')
  src.forEach((el, i) => {
    const copy = dst[i]
    if (!copy) return
    copy.value = el.value
    if (el instanceof HTMLInputElement && copy instanceof HTMLInputElement) copy.checked = el.checked
  })
}

const playExit = (node: HTMLElement, parent: Node, before: Node | null) => {
  const ghost = node.cloneNode(true) as HTMLElement
  copyFormState(node, ghost)
  ghost.classList.add('exiting')
  ghost.setAttribute('aria-hidden', 'true')
  ghost.inert = true
  // Keep the scroll position of a long dialog body, so the copy doesn't jump to the top.
  const scrollers = node.querySelectorAll<HTMLElement>('.modal, .modal-body, .drawer-body')
  const ghostScrollers = ghost.querySelectorAll<HTMLElement>('.modal, .modal-body, .drawer-body')

  parent.insertBefore(ghost, before && before.parentNode === parent ? before : null)
  scrollers.forEach((el, i) => { if (ghostScrollers[i]) ghostScrollers[i].scrollTop = el.scrollTop })

  let removed = false
  const remove = () => { if (!removed) { removed = true; ghost.remove() } }
  ghost.addEventListener('animationend', e => { if (e.target === ghost) remove() })
  window.setTimeout(remove, DURATION_FALLBACK)
}

export function installDialogExit() {
  const w = window as Window & { __dialogExit?: boolean }
  if (w.__dialogExit || typeof MutationObserver === 'undefined') return
  w.__dialogExit = true

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')

  new MutationObserver(records => {
    if (reduce.matches) return
    for (const r of records) {
      if (!r.removedNodes.length || !r.target.isConnected) continue
      r.removedNodes.forEach(node => {
        if (isDialogLayer(node)) playExit(node, r.target, r.nextSibling)
      })
    }
  }).observe(document.body, { childList: true, subtree: true })
}
