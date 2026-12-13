/**
 * A mouse wheel only scrolls up and down, so a row that scrolls sideways (day
 * windows, thumbnails, tabs, wide tables) could not be moved without Shift or a
 * trackpad. One listener for the whole app: the wheel goes to the nearest box that
 * can still scroll in that direction — a vertical one first (a day's photo list
 * inside a day window keeps its own scroll), otherwise a horizontal one, which then
 * moves sideways. At the row's end the page scrolls on as usual.
 *
 * Opt out with `data-wheel="native"` on any element (maps zoom with the wheel and
 * are skipped anyway).
 */

const SCROLLS = /^(auto|scroll|overlay)$/

function lineHeight() { return 16 }

function toPixels(e: WheelEvent, el: HTMLElement) {
  if (e.deltaMode === 1) return e.deltaY * lineHeight()
  if (e.deltaMode === 2) return e.deltaY * el.clientWidth
  return e.deltaY
}

function canScrollY(el: HTMLElement, dy: number, style: CSSStyleDeclaration) {
  if (!SCROLLS.test(style.overflowY) || el.scrollHeight <= el.clientHeight + 1) return false
  return dy < 0 ? el.scrollTop > 0 : el.scrollTop + el.clientHeight < el.scrollHeight - 1
}

function canScrollX(el: HTMLElement, dx: number, style: CSSStyleDeclaration) {
  if (!SCROLLS.test(style.overflowX) || el.scrollWidth <= el.clientWidth + 1) return false
  return dx < 0 ? el.scrollLeft > 0 : el.scrollLeft + el.clientWidth < el.scrollWidth - 1
}

function onWheel(e: WheelEvent) {
  // Shift already scrolls sideways, Ctrl zooms, a trackpad sends its own deltaX
  if (e.defaultPrevented || e.ctrlKey || e.shiftKey || e.metaKey) return
  if (!e.deltaY || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return
  let el = e.target instanceof Element ? e.target : null
  while (el && el !== document.body && el !== document.documentElement) {
    if (el instanceof HTMLElement) {
      if (el.dataset.wheel === 'native' || el.classList.contains('leaflet-container') || el.classList.contains('maplibregl-map')) return
      const style = getComputedStyle(el)
      if (canScrollY(el, e.deltaY, style)) return
      if (canScrollX(el, e.deltaY, style)) {
        e.preventDefault()
        el.scrollLeft += toPixels(e, el)
        return
      }
    }
    el = el.parentElement
  }
}

let installed = false
export function installWheelToHorizontal() {
  if (installed || typeof document === 'undefined') return
  installed = true
  document.addEventListener('wheel', onWheel, { passive: false })
}
