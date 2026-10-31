import { useQuery } from '@tanstack/react-query'
import { adminApi } from '../../api/auth'
import { subscriptionApi, type SubscriptionStatus } from '../../api/subscription'
import type { AdminUser } from './UserManageModal'

// ── shapes returned by /api/admin/* ─────────────────────────────────────────

export interface Analytics {
  users: { total: number; active: number; pending: number; blocked: number; admins: number }
  funnel: { registered: number; approved: number; activated: number; active: number }
  content: { travels: number; photos: number; flights: number; car_trips: number; other_transports: number; expenses: number }
  averages: { travels_per_user: number; photos_per_user: number; flights_per_user: number }
  sharing: { tokens_total: number; tokens_active: number }
  top_users: { username: string; travel_count: number; photo_count: number }[]
  content_extras: ContentExtras
  registrations_30d: { day: string; count: number }[]
  registrations_12m: { month: string; count: number }[]
  system: { db_size_bytes: number; images_size_bytes: number; db_query_ms: number }
}

export interface ContentExtras {
  byYear: { year: string; count: number }[]
  topCountries: { country: string; count: number }[]
  countries: number
  accommodations: number
  withSummary: number
  souvenirs: number
  plans: number
  photosUnassigned: number
  recentTravels: { id: string; name: string | null; startDate: string | null; endDate: string | null; username: string }[]
}

export interface UserStats {
  userId: number
  travels: number
  photos: number
  transports: number
  flights: number
  expenses: number
  souvenirs: number
  plans: number
  countries: number
  activeShares: number
  lastTravelStart: string | null
  storageBytes: number
  storage: { images: number; gpx: number; models3d: number }
  ai: { monthUsd: number; monthOps: number; totalUsd: number; lastAt: string | null }
}

export interface AiUsage {
  period: string
  month: { usd: number; ops: number }
  total: { usd: number; ops: number }
  byOperation: { operation: string; ops: number; usd: number }[]
  byModel: { model: string; ops: number; usd: number }[]
  byUser: { userId: number; username: string; ops: number; usd: number }[]
  monthly: { month: string; ops: number; usd: number }[]
  daily: { day: string; ops: number; usd: number }[]
  recent: { at: string; username: string | null; operation: string; usd: number; model: string | null }[]
}

export type ActivityKind = 'registered' | 'approved' | 'activated' | 'login' | 'password' | 'ai' | 'share'

export interface ActivityEvent {
  kind: ActivityKind
  at: string
  userId: number | null
  username: string | null
  detail?: string | null
  usd?: number
}

export interface ShareRow {
  id: number
  travelId: string
  userId: number
  username: string | null
  travelName: string | null
  createdAt: string
  expiresAt: string | null
  active: boolean
}

export interface SystemInfo {
  app: { version: string; baseUrl: string; uptimeSeconds: number; startedAt: string }
  runtime: { python: string; sqlite: string; platform: string }
  database: { sizeBytes: number; walBytes: number; journalMode: string; freeBytes: number; queryMs: number; tables: Record<string, number> }
  storage: { key: string; label: string; bytes: number; files: number | null }[]
  disk: { total: number; used: number; free: number } | null
  cache: { source: string; entries: number; oldest: string; newest: string; bytes: number }[]
  integrations: { smtp: boolean; openrouter: boolean; openrouterModel: string | null; sentry: boolean; brouter: string }
}

export type AdminSubscription = SubscriptionStatus & { userId: number; username: string }

// ── queries shared between tabs (one cache entry each) ──────────────────────

export const useAdminUsers = () => useQuery<AdminUser[]>({ queryKey: ['admin', 'users'], queryFn: adminApi.users })
export const useAdminUserStats = () => useQuery<UserStats[]>({ queryKey: ['admin', 'user-stats'], queryFn: adminApi.usersStats, staleTime: 60_000 })
export const useAdminSubscriptions = () => useQuery<AdminSubscription[]>({ queryKey: ['admin', 'subscriptions'], queryFn: subscriptionApi.adminUsers })
export const useAdminAnalytics = () => useQuery<Analytics>({ queryKey: ['admin', 'analytics'], queryFn: adminApi.analytics, refetchInterval: 60_000 })
export const useAdminAiUsage = () => useQuery<AiUsage>({ queryKey: ['admin', 'ai-usage'], queryFn: adminApi.aiUsage })
export const useAdminActivity = () => useQuery<ActivityEvent[]>({ queryKey: ['admin', 'activity'], queryFn: () => adminApi.activity(80), refetchInterval: 60_000 })
export const useAdminSystem = () => useQuery<SystemInfo>({ queryKey: ['admin', 'system'], queryFn: adminApi.system, refetchInterval: 60_000 })
export const useAdminShares = () => useQuery<ShareRow[]>({ queryKey: ['admin', 'shares'], queryFn: adminApi.shares })

// ── formatting ──────────────────────────────────────────────────────────────

export function fmtBytes(b: number | null | undefined) {
  const v = b ?? 0
  if (v < 1024) return `${v} B`
  if (v < 1024 ** 2) return `${(v / 1024).toFixed(1).replace('.', ',')} KB`
  if (v < 1024 ** 3) return `${(v / 1024 ** 2).toFixed(1).replace('.', ',')} MB`
  if (v < 1024 ** 4) return `${(v / 1024 ** 3).toFixed(2).replace('.', ',')} GB`
  return `${(v / 1024 ** 4).toFixed(2).replace('.', ',')} TB`
}

export function fmtDate(s?: string | null) {
  if (!s) return '—'
  const [y, m, d] = s.slice(0, 10).split('-')
  return d ? `${d}.${m}.${y}` : s
}

export function fmtNum(n: number | null | undefined) {
  return (n ?? 0).toLocaleString('pl-PL')
}

function toDate(s: string) {
  // SQLite's datetime('now') has no zone — it is UTC.
  return new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s.replace(' ', 'T')}Z`)
}

/** "5 min temu", "wczoraj", "3 dni temu", then a date. */
export function fmtAgo(s?: string | null) {
  if (!s) return '—'
  const d = toDate(s)
  if (Number.isNaN(d.getTime())) return s
  const sec = Math.round((Date.now() - d.getTime()) / 1000)
  if (sec < 60) return 'przed chwilą'
  const min = Math.round(sec / 60)
  if (min < 60) return `${min} min temu`
  const h = Math.round(min / 60)
  if (h < 24) return `${h} h temu`
  const days = Math.round(h / 24)
  if (days === 1) return 'wczoraj'
  if (days < 30) return `${days} dni temu`
  return fmtDate(d.toISOString())
}

export function dayKey(s: string) {
  const d = toDate(s)
  return Number.isNaN(d.getTime()) ? s.slice(0, 10) : d.toLocaleDateString('sv-SE')
}

export function fmtTime(s: string) {
  const d = toDate(s)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })
}

export function fmtDateTimeShort(s?: string | null) {
  if (!s) return '—'
  const d = toDate(s)
  return Number.isNaN(d.getTime()) ? s : d.toLocaleString('pl-PL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

/** Polish count noun: 1 konto, 2 konta, 5 kont. */
export function plural(n: number, one: string, few: string, many: string) {
  if (n === 1) return one
  const d = n % 10, t = n % 100
  return d >= 2 && d <= 4 && (t < 12 || t > 14) ? few : many
}

export function fmtUptime(sec: number) {
  const d = Math.floor(sec / 86400)
  const h = Math.floor((sec % 86400) / 3600)
  const m = Math.floor((sec % 3600) / 60)
  if (d > 0) return `${d} d ${h} h`
  if (h > 0) return `${h} h ${m} min`
  return `${m} min`
}

export const AI_OPERATION_LABEL: Record<string, string> = {
  ai_editor_draft: 'Edytor AI',
  summary_generate: 'Podsumowanie podróży',
  planner_generate: 'Generator planów',
  planner_regenerate: 'Plan — ponowna sekcja',
}

export const aiOperationLabel = (op: string) => AI_OPERATION_LABEL[op] ?? op

export const CACHE_SOURCE_LABEL: Record<string, string> = {
  climate: 'Klimat (Open-Meteo)',
  weather: 'Pogoda (Open-Meteo)',
  country: 'Kraje (REST Countries)',
  wiki: 'Wikipedia',
  wikivoyage: 'Wikivoyage',
  poi: 'Miejsca (Overpass)',
}

export const PLAN_LABEL: Record<string, string> = {
  free: 'Free',
  premium: 'Premium',
  premium_plus: 'Premium Plus',
  premium_max: 'Premium Max',
}
