import L from 'leaflet'
import type { AppIconName } from '../icons/AppIcon'
import { TRANSPORT_ICON_MARKUP } from '../icons/transportIconGlyphs'
import { isNasMedia, queueImageElement } from '../../utils/nasImageQueue'

/**
 * Everything the world map draws: marker shapes, cluster badges, great-circle
 * arcs and the pixel-grid clustering used to keep dense areas readable.
 *
 * Markers are Leaflet `divIcon`s, so the glyphs have to be raw markup — they
 * come from the same source the rest of the application renders through
 * `AppIcon`, never a second visual set.
 */

// ── glyphs ────────────────────────────────────────────────────────────────────

export const LEAFLET_GLYPHS: Partial<Record<AppIconName, string>> = {
  ...TRANSPORT_ICON_MARKUP,
  compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2.1 4.9-4.9 2.1 2.1-4.9z"/>',
  hotel: '<path d="M3.3 20.5V5.2h17.4v15.3M6.5 8.4h2.2M11 8.4h2.2M15.5 8.4h2.2M6.5 12.4h2.2M15.5 12.4h2.2M9.8 20.5v-4.8h4.4v4.8"/>',
  camera: '<path d="M4.2 7.2h3l1.3-2.3h7l1.3 2.3h3A1.8 1.8 0 0 1 20.6 9v9.2a1.8 1.8 0 0 1-1.8 1.8H4.2a1.8 1.8 0 0 1-1.8-1.8V9a1.8 1.8 0 0 1 1.8-1.8Z"/><circle cx="12" cy="13.5" r="3.5"/>',
  attraction: '<path d="m12 2.8 2.5 5.1 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z"/>',
  food: '<path d="M7.2 3v7.2M4.8 3v4.4c0 1.6 1.1 2.8 2.4 2.8s2.4-1.2 2.4-2.8V3M7.2 10.2V21M16.5 3v18M16.5 3c2.2 1.5 3.2 4.2 2.6 7.4h-2.6"/>',
  ticket: '<path d="M4 5h16v4a3 3 0 0 0 0 6v4H4v-4a3 3 0 0 0 0-6zM12 7v2M12 11v2M12 15v2"/>',
  gift: '<rect x="3" y="9" width="18" height="12" rx="1.5"/><path d="M2.5 6h19v4h-19zM12 6v15M12 6H8.7C5.8 6 5 2.5 7.5 2.5 9.5 2.5 12 6 12 6Zm0 0h3.3c2.9 0 3.7-3.5 1.2-3.5C14.5 2.5 12 6 12 6Z"/>',
  pin: '<path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11Z"/><circle cx="12" cy="10" r="2.6"/>',
}

export function glyphSvg(name: AppIconName, px: number, color = '#fff'): string {
  const glyph = LEAFLET_GLYPHS[name] ?? LEAFLET_GLYPHS.compass
  return `<svg viewBox="0 0 24 24" width="${px}" height="${px}" fill="none" color="${color}" stroke="${color}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${glyph}</svg>`
}

// ── marker shapes ─────────────────────────────────────────────────────────────

/**
 * A teardrop pin: the colour is the record's tone, the glyph sits in the head,
 * and a soft ground shadow anchors it to the map. Anchored at the tip, so the
 * pin points at its coordinates rather than floating over them.
 */
export function pinIcon(name: AppIconName, tone: string, size = 34): L.DivIcon {
  const h = Math.round(size * 1.24)
  return L.divIcon({
    className: 'mk',
    html:
      `<span class="mk-pin" style="--tone:${tone};width:${size}px;height:${h}px">` +
      `<span class="mk-pin__shape"></span>` +
      `<span class="mk-pin__glyph">${glyphSvg(name, Math.round(size * 0.46))}</span>` +
      `</span>`,
    iconSize: [size, h],
    iconAnchor: [size / 2, h],
    popupAnchor: [0, -h + 4],
  })
}

/** A round chip marker — used where a pin would be too heavy (photos, buys). */
export function chipIcon(name: AppIconName, tone: string, size = 28): L.DivIcon {
  return L.divIcon({
    className: 'mk',
    html: `<span class="mk-chip" style="--tone:${tone};width:${size}px;height:${size}px">${glyphSvg(name, Math.round(size * 0.5))}</span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
  })
}

/** `<img>` markup for a marker: NAS previews wait for a slot in the shared
 *  queue (utils/nasImageQueue.ts) instead of all firing at once. */
export function imgTag(src: string): string {
  const safe = src.replace(/"/g, '&quot;')
  return isNasMedia(src) ? `<img data-nas-src="${safe}" alt=""/>` : `<img src="${safe}" alt="" loading="lazy"/>`
}

/** A divIcon that hands its NAS images to the queue each time it is drawn. */
export function queuedDivIcon(options: L.DivIconOptions): L.DivIcon {
  const icon = L.divIcon(options)
  const create = icon.createIcon.bind(icon)
  icon.createIcon = (old?: HTMLElement) => {
    const el = create(old)
    el.querySelectorAll<HTMLImageElement>('img[data-nas-src]').forEach(queueImageElement)
    return el
  }
  return icon
}

/** A photo marker showing the frame itself; falls back to a camera chip. */
export function photoIcon(thumb: string | undefined, tone: string, size = 34): L.DivIcon {
  if (!thumb) return chipIcon('camera', tone, 26)
  return queuedDivIcon({
    className: 'mk',
    html: `<span class="mk-photo" style="--tone:${tone};width:${size}px;height:${size}px">${imgTag(thumb)}</span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
  })
}

/** Route endpoint: a small ring in the route's colour. */
export function endpointIcon(tone: string): L.DivIcon {
  return L.divIcon({
    className: 'mk',
    html: `<span class="mk-dot" style="--tone:${tone}"></span>`,
    iconSize: [12, 12],
    iconAnchor: [6, 6],
    popupAnchor: [0, -6],
  })
}

/** Cluster badge — grows with the number of records it stands for. */
export function clusterIcon(count: number, tones: string[]): L.DivIcon {
  const size = count < 10 ? 36 : count < 50 ? 42 : count < 200 ? 48 : 54
  const label = count < 1000 ? String(count) : `${Math.round(count / 100) / 10}k`
  const slices = tones.slice(0, 4)
  const step = 100 / Math.max(1, slices.length)
  const ring = slices.length > 1
    ? `conic-gradient(${slices.map((c, i) => `${c} ${i * step}% ${(i + 1) * step}%`).join(',')})`
    : (slices[0] ?? 'var(--copper)')
  return L.divIcon({
    className: 'mk',
    html:
      `<span class="mk-cluster" style="width:${size}px;height:${size}px;--ring:${ring}">` +
      `<b>${label}</b></span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  })
}

// ── geometry ──────────────────────────────────────────────────────────────────

export function parseCoords(c: unknown): [number, number] | null {
  if (!c) return null
  if (Array.isArray(c) && c.length >= 2) {
    const lat = Number(c[0]); const lng = Number(c[1])
    return Number.isFinite(lat) && Number.isFinite(lng) ? [lat, lng] : null
  }
  const parts = String(c).split(',').map(s => parseFloat(s.trim()))
  if (parts.length >= 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) return [parts[0], parts[1]]
  return null
}

const RAD = Math.PI / 180

/**
 * Great-circle interpolation between two points. A flight drawn as a straight
 * screen line is simply wrong on a Mercator map — Warsaw→Vancouver really does
 * bend over Greenland. Longitudes are unwrapped (they may run past ±180) so the
 * arc stays continuous instead of snapping back across the whole map.
 */
export function greatCircle(from: [number, number], to: [number, number], steps = 72): [number, number][] {
  const [lat1, lon1] = [from[0] * RAD, from[1] * RAD]
  let lon2 = to[1]
  // shortest way round
  while (lon2 - from[1] > 180) lon2 -= 360
  while (lon2 - from[1] < -180) lon2 += 360
  const [lat2, lon2r] = [to[0] * RAD, lon2 * RAD]

  const d = 2 * Math.asin(Math.sqrt(
    Math.sin((lat2 - lat1) / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin((lon2r - lon1) / 2) ** 2,
  ))
  if (!Number.isFinite(d) || d < 1e-6) return [from, [to[0], lon2]]

  const out: [number, number][] = []
  for (let i = 0; i <= steps; i++) {
    const f = i / steps
    const a = Math.sin((1 - f) * d) / Math.sin(d)
    const b = Math.sin(f * d) / Math.sin(d)
    const x = a * Math.cos(lat1) * Math.cos(lon1) + b * Math.cos(lat2) * Math.cos(lon2r)
    const y = a * Math.cos(lat1) * Math.sin(lon1) + b * Math.cos(lat2) * Math.sin(lon2r)
    const z = a * Math.sin(lat1) + b * Math.sin(lat2)
    out.push([Math.atan2(z, Math.sqrt(x * x + y * y)) / RAD, Math.atan2(y, x) / RAD])
  }
  // Undo the ±180 wrap `atan2` reintroduces, so the drawn line stays in one piece.
  for (let i = 1; i < out.length; i++) {
    while (out[i][1] - out[i - 1][1] > 180) out[i][1] -= 360
    while (out[i][1] - out[i - 1][1] < -180) out[i][1] += 360
  }
  return out
}

// ── clustering ────────────────────────────────────────────────────────────────

export interface ClusterInput {
  id: string
  pos: [number, number]
  tone: string
}

export interface ClusterGroup<T extends ClusterInput> {
  key: string
  pos: [number, number]
  items: T[]
}

/**
 * Grid clustering in screen space: points land in `cell`-pixel buckets at the
 * current zoom, so the grouping follows what the eye actually sees instead of
 * a fixed geographic radius. Single-item buckets are returned as themselves.
 */
export function clusterPoints<T extends ClusterInput>(
  points: T[],
  project: (pos: [number, number]) => { x: number; y: number },
  cell: number,
): ClusterGroup<T>[] {
  const buckets = new Map<string, T[]>()
  for (const p of points) {
    const { x, y } = project(p.pos)
    const key = `${Math.round(x / cell)}:${Math.round(y / cell)}`
    const arr = buckets.get(key)
    if (arr) arr.push(p)
    else buckets.set(key, [p])
  }
  const out: ClusterGroup<T>[] = []
  buckets.forEach((items, key) => {
    if (items.length === 1) {
      out.push({ key: items[0].id, pos: items[0].pos, items })
      return
    }
    let lat = 0; let lng = 0
    for (const i of items) { lat += i.pos[0]; lng += i.pos[1] }
    out.push({ key: `c:${key}:${items.length}`, pos: [lat / items.length, lng / items.length], items })
  })
  return out
}
