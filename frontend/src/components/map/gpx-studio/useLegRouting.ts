import { useEffect, useRef, useState } from 'react'
import client from '../../../api/client'
import { legKey, modeInfo, unroutedLeg, type LegResult, type StudioState } from './model'
import { t } from '../../../i18n'

// shared across studio sessions — reopening the editor does not re-ask the engine
const cache = new Map<string, LegResult>()
const inflight = new Map<string, Promise<LegResult>>()
const MAX_PARALLEL = 2
let running = 0
const queue: (() => void)[] = []

function slot<T>(job: () => Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const run = () => {
      running++
      job().then(resolve, reject).finally(() => { running--; queue.shift()?.() })
    }
    if (running < MAX_PARALLEL) run()
    else queue.push(run)
  })
}

function routeLeg(key: string, a: [number, number], b: [number, number], mode: string): Promise<LegResult> {
  const hit = cache.get(key)
  if (hit) return Promise.resolve(hit)
  const pending = inflight.get(key)
  if (pending) return pending
  const p = slot(async () => {
    const { data } = await client.post('/routing/route', { profile: mode, points: [a, b] })
    const res: LegResult = data?.snapped && Array.isArray(data.geometry) && data.geometry.length >= 2
      ? {
          geometry: data.geometry,
          elevation: Array.isArray(data.elevation) ? data.elevation : null,
          distanceKm: data.distanceKm ?? 0,
          durationMin: data.durationMin ?? null,
          snapped: true,
        }
      : { ...unroutedLeg(a, b, 'straight'), snapped: false, error: data?.error || t('Brak trasy dla tego trybu') }
    if (res.snapped) cache.set(key, res)
    return res
  }).catch(() => ({ ...unroutedLeg(a, b, 'straight'), snapped: false, error: t('Silnik tras nie odpowiada') }))
    .finally(() => inflight.delete(key))
  inflight.set(key, p)
  return p
}

/**
 * One result per leg. Unrouted modes (straight, ferry, flight) are computed
 * locally; routed ones come from `/routing/route` per leg, so moving one point
 * re-routes only its two neighbouring legs. A leg that cannot be routed stays
 * a straight dashed line with the reason in `error`.
 */
export function useLegRouting(state: StudioState): { legs: LegResult[]; pending: number } {
  const [legs, setLegs] = useState<LegResult[]>([])
  const [pending, setPending] = useState(0)
  const gen = useRef(0)

  useEffect(() => {
    const my = ++gen.current
    const { waypoints, legModes } = state
    const n = Math.max(0, waypoints.length - 1)
    const initial: LegResult[] = []
    const todo: { i: number; key: string; a: [number, number]; b: [number, number]; mode: string }[] = []
    for (let i = 0; i < n; i++) {
      const a = waypoints[i].at, b = waypoints[i + 1].at
      const mode = legModes[i] ?? 'straight'
      if (!modeInfo(mode).routed) { initial.push(unroutedLeg(a, b, mode)); continue }
      const key = legKey(a, b, mode)
      const hit = cache.get(key)
      if (hit) { initial.push(hit); continue }
      // placeholder until the engine answers: straight, marked as loading
      initial.push({ ...unroutedLeg(a, b, 'straight'), snapped: false, error: null })
      todo.push({ i, key, a, b, mode })
    }
    setLegs(initial)
    setPending(todo.length)
    todo.forEach(value => {
      routeLeg(value.key, value.a, value.b, value.mode).then(res => {
        if (gen.current !== my) return
        setLegs(prev => prev.map((l, i) => (i === value.i ? res : l)))
        setPending(p => Math.max(0, p - 1))
      })
    })
  }, [state])

  return { legs, pending }
}
