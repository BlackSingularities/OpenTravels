import { Fragment, useEffect, useMemo, useState, type MouseEvent } from 'react'
import { Gauge, Sparkles } from '../../components/icons/symbols'
import { TRANSPORT_TYPE_LABELS } from '../../config/constants'
import { locale, t } from '../../i18n'
import type { DraftItem } from '../../types/recorder'
import { dayLabel, fmtMinutes, hhmm, itemTitle, modeColor } from './recorderFormat'
import type { DayAnalysis, SpeedSample, TrackAnalysisData } from './trackMetrics'

// Same colours as the map markers (Leaflet needs literal colours there).
export const KIND_COLOR = { stay: '#2c64a8', visit: '#b7791f', stop: '#8a99a8' } as const
export const segColor = (it: DraftItem) =>
  it.kind === 'move' ? modeColor(it.mode) : KIND_COLOR[it.kind as keyof typeof KIND_COLOR]

const modeLabel = (m: string) => TRANSPORT_TYPE_LABELS[m] ?? m
const km = (v: number) => `${v.toLocaleString(locale, { maximumFractionDigits: v < 10 ? 1 : 0 })} km`

/** km/h → 0..1 on a square-root scale, so a walk stays visible next to a motorway. */
const yScale = (v: number, max: number) => Math.sqrt(Math.max(0, v)) / Math.sqrt(max)
const NICE = [10, 20, 40, 60, 100, 140, 200, 300, 500, 900]
const Y_TICKS = [5, 20, 50, 100, 200, 500]

function speedPath(samples: SpeedSample[], x: (t: number) => number, y: (v: number) => number): string {
  let d = ''
  let pen = false
  for (const s of samples) {
    if (Number.isNaN(s.v)) { pen = false; continue }
    d += `${pen ? 'L' : 'M'}${x(s.t).toFixed(1)} ${y(s.v).toFixed(1)}`
    pen = true
  }
  return d
}

/* ── overview panel ─────────────────────────────────────────────────────── */

export default function TrackAnalysis({
  data, focusKey, onPick,
}: {
  data: TrackAnalysisData
  focusKey: string | null
  onPick: (key: string) => void
}) {
  const [dayIdx, setDayIdx] = useState(0)
  const day = data.days[Math.min(dayIdx, data.days.length - 1)]

  // Picking a segment on the map / in the list moves the chart to its day.
  useEffect(() => {
    if (!focusKey) return
    const i = data.days.findIndex(d => d.items.some(it => it.key === focusKey && it.startLocal.slice(0, 10) === d.date))
    if (i >= 0) setDayIdx(i)
  }, [focusKey, data.days])

  const totalKm = data.byMode.reduce((a, m) => a + m.km, 0) || 1
  const gapMin = data.gaps.reduce((a, g) => a + g.min, 0)
  const timeTotal = data.movingMin + data.placeMin + data.stayMin || 1

  return (
    <section className="rta" aria-label={t('Analiza śladu GPS')}>
      <div className="rta-side">
        <div className="rta-title"><Gauge size={15} /> Analiza śladu</div>

        <div className="rta-time" aria-label={t('Podział czasu')}>
          <div className="rta-time-bar">
            <i style={{ flexGrow: data.movingMin, background: 'var(--copper)' }} />
            <i style={{ flexGrow: data.placeMin, background: KIND_COLOR.visit }} />
            <i style={{ flexGrow: data.stayMin, background: KIND_COLOR.stay }} />
          </div>
          <dl>
            <div><dt><i style={{ background: 'var(--copper)' }} />{t('W ruchu')}</dt><dd>{fmtMinutes(data.movingMin)}</dd><em>{Math.round((data.movingMin / timeTotal) * 100)}%</em></div>
            <div><dt><i style={{ background: KIND_COLOR.visit }} />{t('Na miejscu')}</dt><dd>{fmtMinutes(data.placeMin)}</dd><em>{Math.round((data.placeMin / timeTotal) * 100)}%</em></div>
            <div><dt><i style={{ background: KIND_COLOR.stay }} />{t('Noclegi')}</dt><dd>{fmtMinutes(data.stayMin)}</dd><em>{Math.round((data.stayMin / timeTotal) * 100)}%</em></div>
          </dl>
        </div>

        <div className="rta-modes" aria-label={t('Dystans według środka transportu')}>
          <div className="rta-modes-bar">
            {data.byMode.filter(m => m.km > 0).map(m => (
              <i key={m.mode} style={{ flexGrow: m.km, background: modeColor(m.mode) }} title={`${modeLabel(m.mode)}: ${km(m.km)}`} />
            ))}
          </div>
          <table>
            <tbody>
              {data.byMode.map(m => (
                <tr key={m.mode}>
                  <th><i style={{ background: modeColor(m.mode) }} />{modeLabel(m.mode)}<small>×{m.count}</small></th>
                  <td>{km(m.km)}</td>
                  <td>{fmtMinutes(Math.round(m.min))}</td>
                  <td className="rta-pct">{Math.round((m.km / totalKm) * 100)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <dl className="rta-facts">
          <div><dt>{t('Przejazdy')}</dt><dd>{data.moves}</dd></div>
          <div><dt>{t('Miejsca')}</dt><dd>{data.places}</dd></div>
          <div><dt>{t('Maks.')}</dt><dd>{data.maxKmh ? `${data.maxKmh} km/h` : '—'}</dd></div>
          <div className={data.gaps.length ? 'is-warn' : undefined}><dt>{t('Luki w śladzie')}</dt><dd>{data.gaps.length ? `${data.gaps.length} · ${fmtMinutes(gapMin)}` : t('brak')}</dd></div>
          {data.uncertain > 0 && <div className="is-warn"><dt>{t('Niepewny środek')}</dt><dd>{data.uncertain}</dd></div>}
          {data.importedShare > 0 && <div><dt>{t('Z pliku')}</dt><dd>{Math.round(data.importedShare * 100)}%</dd></div>}
        </dl>
      </div>

      {day && (
        <div className="rta-main">
          {data.days.length > 1 && (
            <div className="rta-days" role="tablist" aria-label={t('Dzień')}>
              {data.days.map((d, i) => (
                <button key={d.date} type="button" role="tab" aria-selected={d === day} className={d === day ? 'is-active' : ''} onClick={() => setDayIdx(i)}>
                  <b>{dayLabel(d.date)}</b>
                  <span>{km(d.distanceKm)} · {fmtMinutes(d.movingMin)}</span>
                </button>
              ))}
            </div>
          )}
          <DayChart day={day} focusKey={focusKey} onPick={onPick} />
        </div>
      )}
    </section>
  )
}

/* ── one day: speed profile over the segment bands + clickable strip ──── */

function DayChart({ day, focusKey, onPick }: { day: DayAnalysis; focusKey: string | null; onPick: (k: string) => void }) {
  const W = 1440
  const H = 140
  // Zoom the axis onto the recorded part of the day (whole hours, at least 6 h).
  const [a, b] = useMemo(() => {
    const ts = day.items.flatMap(i => [Math.max(i.start, day.t0), Math.min(i.end, day.t0 + 86400)])
    if (!ts.length) return [0, 24]
    let lo = Math.floor((Math.min(...ts) - day.t0) / 3600)
    let hi = Math.ceil((Math.max(...ts) - day.t0) / 3600)
    if (hi - lo < 6) { const pad = Math.ceil((6 - (hi - lo)) / 2); lo = Math.max(0, lo - pad); hi = Math.min(24, hi + pad) }
    return [Math.max(0, lo), Math.min(24, Math.max(hi, lo + 1))]
  }, [day])
  const from = day.t0 + a * 3600
  const span = (b - a) * 3600
  const x = (t: number) => ((t - from) / span) * W
  const pct = (t: number) => `${Math.max(0, Math.min(100, ((t - from) / span) * 100))}%`

  const peak = Math.max(5, ...day.speed.filter(s => !Number.isNaN(s.v)).map(s => s.v))
  const vmax = NICE.find(n => n >= peak) ?? 1000
  const y = (v: number) => H - yScale(v, vmax) * (H - 8)

  const [hover, setHover] = useState<{ t: number; v?: number; it?: DraftItem } | null>(null)
  const onMove = (e: MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const t = from + ((e.clientX - r.left) / r.width) * span
    let best: SpeedSample | undefined
    for (const s of day.speed) if (!Number.isNaN(s.v) && (!best || Math.abs(s.t - t) < Math.abs(best.t - t))) best = s
    const it = day.items.find(i => i.start <= t && i.end >= t)
    setHover({ t, v: best && Math.abs(best.t - t) < 600 ? best.v : undefined, it })
  }
  const clock = (t: number) => {
    const s = Math.round(t - day.t0)
    return `${String(Math.floor(s / 3600) % 24).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}`
  }

  const step = b - a > 14 ? 3 : b - a > 7 ? 2 : 1
  const hours: number[] = []
  for (let h = Math.ceil(a / step) * step; h <= b; h += step) hours.push(h)
  const blocks = day.items

  return (
    <div className="rta-day">
      <div className="rta-day-head">
        <b>{t('Profil prędkości')}</b>
        <span>{km(day.distanceKm)} · {t('w ruchu')} {fmtMinutes(day.movingMin)} · {t('na miejscu')} {fmtMinutes(day.placeMin)}{day.maxKmh ? ` · ${t('maks.')} ${day.maxKmh} km/h` : ''}</span>
      </div>
      <div className="rta-chart" onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
        <div className="rta-yaxis" aria-hidden="true">
          {Y_TICKS.filter(v => v < vmax).map(v => <span key={v} style={{ top: `${(y(v) / H) * 100}%` }}>{v}</span>)}
          <span style={{ top: '0%' }}>{vmax} km/h</span>
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={t('Prędkość w ciągu dnia')}>
          {blocks.map(it => (
            <rect key={it.key} x={x(Math.max(it.start, from))} y={0}
              width={Math.max(1, x(Math.min(it.end, from + span)) - x(Math.max(it.start, from)))} height={H}
              fill={segColor(it)} opacity={focusKey === it.key ? 0.22 : it.kind === 'move' ? 0.09 : 0.06} />
          ))}
          {Y_TICKS.filter(v => v < vmax).map(v => (
            <line key={v} x1={0} x2={W} y1={y(v)} y2={y(v)} className="rta-grid" vectorEffect="non-scaling-stroke" />
          ))}
          {hours.map(h => <line key={h} x1={x(day.t0 + h * 3600)} x2={x(day.t0 + h * 3600)} y1={0} y2={H} className="rta-grid rta-grid--v" vectorEffect="non-scaling-stroke" />)}
          {day.gaps.map(g => (
            <rect key={g.from} x={x(Math.max(g.from, from))} y={0} width={Math.max(2, x(Math.min(g.to, from + span)) - x(Math.max(g.from, from)))} height={H} className="rta-gap" />
          ))}
          <path d={`${speedPath(day.speed, x, y)}`} className="rta-line" vectorEffect="non-scaling-stroke" />
          {hover && <line x1={x(hover.t)} x2={x(hover.t)} y1={0} y2={H} className="rta-cursor" vectorEffect="non-scaling-stroke" />}
        </svg>
        {hover && (
          <div className="rta-tip" style={{ left: pct(hover.t) }}>
            <b>{clock(hover.t)}</b>
            {hover.v !== undefined && <span>{Math.round(hover.v)} km/h</span>}
            {hover.it && <em>{itemTitle(hover.it)}</em>}
          </div>
        )}
      </div>

      <div className="rta-strip" aria-label={t('Odcinki dnia')}>
        {blocks.map(it => {
          const l = Math.max(it.start, from)
          const r = Math.min(it.end, from + span)
          if (r <= l) return null
          return (
            <button key={it.key} type="button"
              className={`rta-seg rta-seg--${it.kind}${focusKey === it.key ? ' is-focused' : ''}`}
              style={{ left: pct(l), width: `max(3px, calc(${pct(r)} - ${pct(l)}))`, background: segColor(it) }}
              title={`${hhmm(it.startLocal)}–${hhmm(it.endLocal)} · ${itemTitle(it)}`}
              aria-label={`${hhmm(it.startLocal)} ${itemTitle(it)}`}
              onClick={() => onPick(it.key)} />
          )
        })}
      </div>
      <div className="rta-xaxis" aria-hidden="true">
        {hours.map(h => <span key={h} style={{ left: pct(day.t0 + h * 3600) }}>{String(h % 24).padStart(2, '0')}:00</span>)}
      </div>
    </div>
  )
}

/* ── per-segment speed sparkline ─────────────────────────────────────── */

export function SpeedSpark({ samples, color, from, to }: { samples: SpeedSample[]; color: string; from: number; to: number }) {
  const W = 120
  const H = 28
  const vals = samples.filter(s => !Number.isNaN(s.v)).map(s => s.v)
  if (vals.length < 3 || to <= from) return null
  const max = Math.max(...vals)
  const x = (t: number) => ((t - from) / (to - from)) * W
  const y = (v: number) => H - 2 - (v / (max || 1)) * (H - 4)
  const d = speedPath(samples, x, y)
  return (
    <svg className="rec-spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={`${d} L${W} ${H} L0 ${H} Z`} fill={color} opacity={0.12} />
      <path d={d} fill="none" stroke={color} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

/* ── model remarks: segment ids turn into links to the segment ─────────── */

export function AiRemarks({
  remarks, items, onPick,
}: {
  remarks: string[]
  items: DraftItem[]
  onPick: (key: string) => void
}) {
  // a part of a joined leg points at the joined leg
  const byKey = useMemo(() => Object.fromEntries(items.flatMap(i => [...(i.mergedFrom ?? []).map(p => [p.key, i] as const), [i.key, i] as const])), [items])
  const render = (text: string) =>
    text.split(/\b(s\d+)\b/).map((part, i) => {
      const it = i % 2 ? byKey[part] : undefined
      if (!it) return <Fragment key={i}>{part.replace(/\b(odcin(?:ek|ki|ków|kach)|postój|postoje)\s+$/i, '$1 ')}</Fragment>
      const title = itemTitle(it)
      return (
        <button key={i} type="button" className="rta-ref" onClick={() => onPick(it.key)} title={title}>
          <i style={{ background: segColor(it) }} />
          {hhmm(it.startLocal)} {title.length > 32 ? `${title.slice(0, 30)}…` : title}
        </button>
      )
    })
  return (
    <section className="rta-remarks" aria-label={t('Uwagi modelu')}>
      <div className="rta-remarks-head">
        <Sparkles size={14} /> <b>{t('Uwagi modelu')}</b>
      </div>
      <ol>
        {remarks.map((r, i) => <li key={i}><span>{render(r)}</span></li>)}
      </ol>
    </section>
  )
}
