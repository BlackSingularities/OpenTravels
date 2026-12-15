import { useEffect, useMemo, useState } from 'react'
import { MapContainer, TileLayer, Marker, Polyline, Tooltip, useMap } from '../../lib/leaflet-react'
import L from 'leaflet'
import { useMapTiles } from '../../hooks/useMapTiles'
import type { PvDay, PvItem, PvMode } from './types'
import { MODE_LABEL, MODE_STROKE, itemMode, located, minutes } from './model'
import { t } from '../../i18n'

const arc = (a: [number, number], b: [number, number]): [number, number][] => {
  const c: [number, number] = [(a[0] + b[0]) / 2 + (b[1] - a[1]) * 0.16, (a[1] + b[1]) / 2 - (b[0] - a[0]) * 0.16]
  const pts: [number, number][] = []
  for (let timer = 0; timer <= 1.0001; timer += 0.05) pts.push([(1 - timer) ** 2 * a[0] + 2 * (1 - timer) * timer * c[0] + timer * timer * b[0], (1 - timer) ** 2 * a[1] + 2 * (1 - timer) * timer * c[1] + timer * timer * b[1]])
  return pts
}

function token(value: string) {
  const m = /^var\((--[\w-]+)\)$/.exec(value)
  if (!m) return value
  const el = document.querySelector('.tpv') ?? document.documentElement
  return getComputedStyle(el).getPropertyValue(m[1]).trim() || '#cf6a2e'
}

const pin = (label: string, kind: string, active: boolean, done: boolean) => L.divIcon({
  className: '', iconSize: active ? [26, 26] : [12, 12], iconAnchor: active ? [13, 13] : [6, 6],
  html: active ? `<span class="tpv-pin is-${kind}${done ? ' is-done' : ''}">${label}</span>` : `<span class="tpv-dot is-${kind}"></span>`,
})

function Fit({ points, focus }: { points: [number, number][]; focus: string }) {
  const map = useMap()
  useEffect(() => {
    if (!points.length) return
    if (points.length === 1) map.setView(points[0], 13, { animate: true })
    else map.flyToBounds(L.latLngBounds(points), { padding: [34, 34], maxZoom: 14, duration: 0.6 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus])
  return null
}

function KeepSized() {
  const map = useMap()
  useEffect(() => {
    const ro = new ResizeObserver(() => map.invalidateSize({ animate: false }))
    ro.observe(map.getContainer())
    // the side column settles after fonts and the sticky offsets: measure once more when it has
    const timer = window.setTimeout(() => map.invalidateSize({ animate: false }), 400)
    return () => { ro.disconnect(); window.clearTimeout(timer) }
  }, [map])
  return null
}

const LEGEND: PvMode[] = ['walk', 'train', 'metro', 'bus', 'ferry', 'flight']
const LEGEND_KEY = 'tpv-map-legend'

/** Mode legend drawn on the map; hidden or shown with one switch, remembered. */
function Legend({ modes }: { modes: PvMode[] }) {
  const [open, setOpen] = useState(() => { try { return localStorage.getItem(LEGEND_KEY) !== '0' } catch { return true } })
  const toggle = () => setOpen(o => { try { localStorage.setItem(LEGEND_KEY, o ? '0' : '1') } catch { /* ignore */ } return !o })
  if (!modes.length) return null
  return <div className={`tpv-map-legend${open ? ' is-open' : ''}`}>
    <button type="button" onClick={toggle} aria-expanded={open}>{open ? t('Ukryj legendę') : t('Legenda')}</button>
    {open && <ul aria-label={t('Legenda mapy')}>{modes.map(m => <li key={m}><i className={`mode-${m}`} />{MODE_LABEL[m]}</li>)}</ul>}
  </div>
}

interface Line { id: string; dayActive: boolean; mode: PvMode; dash?: string; pts: [number, number][]; label: string }
interface Pt { id: string; dayActive: boolean; lat: number; lon: number; name: string; kind: string; n: number; done: boolean }

/** Whole trip on one map; the day in view is drawn strong, the rest stays as a faint context. */
export default function PlanViewMap({ days, activeDate, onPick }: { days: PvDay[]; activeDate?: string; onPick?: (itemId: string) => void }) {
  const tiles = useMapTiles()
  const { lines, pts } = useMemo(() => {
    const lines: Line[] = []; const pts: Pt[] = []
    for (const day of days) {
      const dayActive = !activeDate || day.date === activeDate
      let n = 0
      const seen = new Set<string>()
      const addPt = (it: PvItem, p: { name: string; lat: number; lon: number }) => {
        const key = `${p.lat.toFixed(4)},${p.lon.toFixed(4)}`
        if (seen.has(key)) return
        seen.add(key)
        pts.push({ id: it.id, dayActive, lat: p.lat, lon: p.lon, name: p.name, kind: it.kind, n: ++n, done: it.status === 'done' })
      }
      for (const it of day.items) {
        if (it.status === 'skipped') continue
        const mode = itemMode(it)
        if (mode && located(it.from) && located(it.to)) {
          const a: [number, number] = [it.from.lat, it.from.lon], b: [number, number] = [it.to.lat, it.to.lon]
          // solid only along a real path; a connection between two points is dashed
          lines.push({ id: it.id, dayActive, mode, dash: it.path?.length ? undefined : MODE_STROKE[mode].dash ?? '8 7', pts: it.path?.length ? it.path : mode === 'flight' ? arc(a, b) : [a, b],
            label: `${MODE_LABEL[mode]}: ${it.from.name} → ${it.to.name}${it.duration ? ` · ${minutes(it.duration)}` : ''}` })
          addPt(it, it.from as { name: string; lat: number; lon: number }); addPt(it, it.to as { name: string; lat: number; lon: number })
        } else if (located(it.place)) addPt(it, it.place as { name: string; lat: number; lon: number })
      }
    }
    return { lines, pts }
  }, [days, activeDate])

  const focusPts = pts.filter(p => p.dayActive).map(p => [p.lat, p.lon] as [number, number])
  const allPts = pts.map(p => [p.lat, p.lon] as [number, number])
  const fitPts = focusPts.length ? focusPts : allPts

  return <div className="tpv-map">
    <MapContainer center={fitPts[0] ?? [45, 12]} zoom={6} scrollWheelZoom={false} zoomControl={false} className="tpv-map-canvas" attributionControl>
      <TileLayer url={tiles.url} attribution={tiles.attribution} />
      <KeepSized />
      <Fit points={fitPts} focus={`${activeDate}|${fitPts.length}`} />
      {lines.filter(l => !l.dayActive).map(l => <Polyline key={`f-${l.id}`} positions={l.pts}
        pathOptions={{ color: token('var(--ink-4)'), weight: 2, opacity: 0.45, dashArray: l.dash, interactive: false }} />)}
      {lines.filter(l => l.dayActive).map(l => {
        const st = MODE_STROKE[l.mode]
        return <Polyline key={l.id} positions={l.pts} eventHandlers={{ click: () => onPick?.(l.id) }}
          pathOptions={{ color: token(st.color), weight: st.weight + 1, dashArray: l.dash, lineCap: 'round', opacity: 0.95 }}>
          <Tooltip sticky>{l.label}</Tooltip>
        </Polyline>
      })}
      {pts.map(p => <Marker key={`${p.id}-${p.lat}-${p.lon}`} position={[p.lat, p.lon]} zIndexOffset={p.dayActive ? 500 : 0}
        icon={pin(String(p.n), p.kind, p.dayActive && !!activeDate, p.done)} eventHandlers={{ click: () => onPick?.(p.id) }}>
        <Tooltip direction="top" offset={[0, -10]}>{p.name}</Tooltip>
      </Marker>)}
    </MapContainer>
    <Legend modes={LEGEND.filter(m => lines.some(l => l.mode === m || (m === 'metro' && l.mode === 'tram') || (m === 'bus' && l.mode === 'taxi')))} />
    {!pts.length && <div className="tpv-map-empty">{t('Punkty planu nie mają jeszcze współrzędnych.')}</div>}
  </div>
}
