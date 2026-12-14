/**
 * A tiny queue for images served from the NAS library (`/api/library/media/`).
 *
 * The app is reached over plain HTTP/1.1, where a browser opens at most six
 * connections per host. A gallery or map full of NAS previews used to take all
 * six while the (slow, sometimes sleeping) NAS rendered them — and every API
 * call behind them, the travel itself included, waited in line. Here at most
 * MAX_ACTIVE NAS images are in flight; the rest of the connections stay free
 * for the API and for the application's own uploaded photos, which bypass the
 * queue entirely.
 */

const MAX_ACTIVE = 3
const SLOT_TIMEOUT_MS = 30_000

type Waiter = { start: () => void; cancelled: boolean }
let active = 0
const waiting: Waiter[] = []

export const isNasMedia = (src?: string | null): src is string =>
  !!src && src.includes('/api/library/media/')

function pump() {
  while (active < MAX_ACTIVE && waiting.length) {
    // newest first: what was just opened (a record's photos in a modal over a
    // page full of tiles) is what the person is looking at now
    const next = waiting.pop()!
    if (next.cancelled) continue
    active++
    next.start()
  }
}

/**
 * Ask for a slot. `start` runs when one is free and receives `release`, which
 * must be called once the image loaded or failed (it is idempotent and also
 * fires on its own after a timeout). Returns a cancel function for a request
 * that is no longer needed (scrolled away, unmounted).
 */
export function requestSlot(start: (release: () => void) => void): () => void {
  let released = false
  let timer = 0
  const release = () => {
    if (released) return
    released = true
    window.clearTimeout(timer)
    active = Math.max(0, active - 1)
    pump()
  }
  const waiter: Waiter = {
    cancelled: false,
    start: () => {
      timer = window.setTimeout(release, SLOT_TIMEOUT_MS)
      start(release)
    },
  }
  waiting.push(waiter)
  pump()
  return () => {
    waiter.cancelled = true
  }
}

/** For HTML built outside React (Leaflet markers): `<img data-nas-src>` gets
 *  its real `src` once a slot is free. */
export function queueImageElement(img: HTMLImageElement) {
  const src = img.dataset.nasSrc
  if (!src || img.dataset.nasQueued) return
  img.dataset.nasQueued = '1'
  // Leaflet builds the icon before attaching it — ask once it is in the page
  window.setTimeout(() => requestSlot(release => {
    if (!img.isConnected) { release(); delete img.dataset.nasQueued; return }
    img.addEventListener('load', release, { once: true })
    img.addEventListener('error', release, { once: true })
    img.src = src
  }), 0)
}
