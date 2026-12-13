import L from 'leaflet'
import { MAP_ICON_GLYPHS } from '../icons/mapIconGlyphs'
import { airParticleMarkup } from '../icons/iconCues'
import { iconViewBox } from '../icons/iconViewBox'
import { isTransportGlyph, transportGlyphMarkup } from '../icons/transportGlyphs'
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

type MapIconName = keyof typeof MAP_ICON_GLYPHS

function glyphSvg(name: MapIconName, size: number): string {
  if (isTransportGlyph(name)) {
    const badge = '<rect class="map-vehicle-badge" width="24" height="24" rx="6" fill="#F2F9FF"/>'
    return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" color="#397796" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${badge}${airParticleMarkup(name)}${transportGlyphMarkup(name, size <= 16)}</svg>`
  }
  return `<svg viewBox="${iconViewBox('interface', name)}" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${MAP_ICON_GLYPHS[name]}</svg>`
}

// ── marker shapes ─────────────────────────────────────────────────────────────

/**
 * A teardrop pin: the colour is the record's tone, the glyph sits in the head,
 * and a soft ground shadow anchors it to the map. Anchored at the tip, so the
 * pin points at its coordinates rather than floating over them.
 */
export function pinIcon(name: MapIconName, tone: string, size = 34): L.DivIcon {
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
export function chipIcon(name: MapIconName, tone: string, size = 28): L.DivIcon {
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
