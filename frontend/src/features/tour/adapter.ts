/**
 * The tour's stand-in for the server: every request of the API client is
 * answered from fixtures recorded on an installation with invented trips
 * (`fixtures/{pl,en}.json`, keys are paths with stable ids such as
 * `tour-lisbon`). Dates are moved so the upcoming trip is always ahead.
 * Writes change nothing; the few the scenario needs return what the page expects.
 */
import { AxiosError, type AxiosAdapter, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios'
import { BASE_PATH } from '../../config/env'
import { lang } from '../../i18n'

type Json = unknown
interface Fixtures { recordedOn: string; responses: Record<string, Json> }

const DAY = 86_400_000
let loaded: Promise<Map<string, Json>> | null = null
/** Answers the scenario put in place of the recorded ones, by path. */
export const overrides = new Map<string, Json>()

function shiftDays(recordedOn: string): number {
  const [y, m, d] = recordedOn.split('-').map(Number)
  const now = new Date()
  return Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.UTC(y, m - 1, d)) / DAY)
}

function shiftText(raw: string, days: number): string {
  if (!days) return raw
  return raw.replace(/(?<!\d)(20\d\d)-(\d\d)-(\d\d)(?!\d)/g, (_, y, m, d) => {
    const t = new Date(Date.UTC(+y, +m - 1, +d) + days * DAY)
    return t.toISOString().slice(0, 10)
  })
}

/** Unix times (recorder fixes, notes) move with the dates. */
function shiftEpochs(value: Json, days: number): Json {
  if (!days) return value
  if (typeof value === 'number') {
    if (value > 1.6e9 && value < 2.3e9) return value + days * 86_400
    if (value > 1.6e12 && value < 2.3e12) return value + days * DAY
    return value
  }
  if (Array.isArray(value)) return value.map(v => shiftEpochs(v, days))
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, shiftEpochs(v, days)]))
  }
  return value
}

export function fixtures(): Promise<Map<string, Json>> {
  loaded ??= (lang === 'en' ? import('./fixtures/en.json?raw') : import('./fixtures/pl.json?raw')).then(mod => {
    const first = JSON.parse(mod.default) as Fixtures
    const days = shiftDays(first.recordedOn)
    const data = shiftEpochs(JSON.parse(shiftText(mod.default, days)), days) as Fixtures
    return new Map(Object.entries(data.responses))
  })
  return loaded
}

/** A recorded answer by path, for the scenario's own captions and scenes. */
export async function recorded<T = Json>(path: string): Promise<T | undefined> {
  return (await fixtures()).get(path) as T | undefined
}

function pathOf(config: InternalAxiosRequestConfig): { path: string; bare: string } {
  const url = new URL(config.baseURL && !/^https?:/.test(config.url ?? '') ? `${config.baseURL.replace(/\/$/, '')}/${(config.url ?? '').replace(/^\//, '')}` : config.url ?? '', window.location.origin)
  const params = config.params as Record<string, unknown> | undefined
  if (params) for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) url.searchParams.set(k, String(v))
  const root = BASE_PATH.replace(/\/$/, '')
  const bare = url.pathname.startsWith(root) ? url.pathname.slice(root.length) : url.pathname
  return { path: bare + url.search, bare }
}

function write(method: string, bare: string): Json {
  if (method === 'post' && bare === '/api/editor/travels') return { id: 'tour-lisbon', ok: true }
  const apply = bare.match(/^\/api\/pool\/([^/]+)\/apply$/)
  if (apply) {
    overrides.set('/api/pool', { pools: [], history: [{ id: 'tour-batch', travelId: 'tour-lisbon', title: '', createdAt: new Date().toISOString(), count: 3, undoneAt: null, canUndo: true }] })
    overrides.set('/api/pool/count', { total: 0, pools: {} })
    return { batchId: 'tour-batch', travelId: 'tour-lisbon', applied: 3 }
  }
  return { ok: true }
}

const pause = (ms: number) => new Promise(r => setTimeout(r, ms))

export const tourAdapter: AxiosAdapter = async (config) => {
  const method = (config.method ?? 'get').toLowerCase()
  const { path, bare } = pathOf(config)
  await pause(80 + Math.random() * 160)
  let data: Json
  if (method !== 'get') {
    data = write(method, bare)
  } else if (overrides.has(bare)) {
    data = overrides.get(bare)
  } else {
    const all = await fixtures()
    data = all.get(path) ?? all.get(bare) ?? [...all.entries()].find(([k]) => k.split('?')[0] === bare)?.[1]
    // The Assistant's conversations are the visitor's own: the tour starts with none.
    if (data === undefined && bare === '/api/assistant/threads') data = []
    if (data === undefined) {
      if (import.meta.env.DEV) console.warn('[tour] no recorded answer for', path)
      const response = { data: { detail: 'Not Found' }, status: 404, statusText: 'Not Found', headers: {}, config, request: {} } as AxiosResponse
      throw new AxiosError('Not Found', AxiosError.ERR_BAD_REQUEST, config, {}, response)
    }
  }
  return { data: structuredClone(data), status: 200, statusText: 'OK', headers: {}, config, request: {} }
}
