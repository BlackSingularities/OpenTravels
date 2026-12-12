import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  LayoutDashboard, Users, Globe, Bot, Images, Gauge, Link2, FolderTree, Settings,
} from 'lucide-react'
import { useAuthStore } from '../stores/authStore'
import { useTopBarSlot } from '../hooks/useTopBarSlot'
import { withBase } from '../config/env'
import BarStats from '../components/ui/BarStats'
import { useQuery } from '@tanstack/react-query'
import { updatesApi } from '../api/updates'
import { instanceApi } from '../api/instance'
import { queryKeys } from '../config/queryKeys'
import { useInstance } from '../hooks/useInstance'
import MediaManager from './admin/MediaManager'
import LibraryTab from './admin/LibraryTab'
import OverviewTab from './admin/OverviewTab'
import UsersTab from './admin/UsersTab'
import ContentTab from './admin/ContentTab'
import AiTab from './admin/AiTab'
import InstanceTab from './admin/InstanceTab'
import SystemTab from './admin/SystemTab'
import IntegrationsTab from './admin/IntegrationsTab'
import {
  fmtBytes, fmtNum, fmtUsd, useAdminAiUsage, useAdminAnalytics, useAdminSystem, useAdminUsers,
} from './admin/adminData'
import { userStatus } from './admin/UserManageModal'

export type AdminTab = 'overview' | 'users' | 'content' | 'ai' | 'media' | 'library' | 'system' | 'integrations' | 'instance'

export type Ping = { ms: number | null; state: 'ok' | 'slow' | 'error' | 'checking' }

/** Round-trip to the readiness probe every 10 s — the one number that says the API is alive. */
function usePing(): Ping {
  const [ping, setPing] = useState<Ping>({ ms: null, state: 'checking' })
  useEffect(() => {
    let cancelled = false
    const measure = async () => {
      try {
        const t0 = performance.now()
        const r = await fetch(withBase('/api/health/ready'), { cache: 'no-store' })
        const ms = Math.round(performance.now() - t0)
        if (!cancelled) setPing(r.ok ? { ms, state: ms < 150 ? 'ok' : ms < 500 ? 'slow' : 'error' } : { ms: null, state: 'error' })
      } catch {
        if (!cancelled) setPing({ ms: null, state: 'error' })
      }
    }
    measure()
    const id = setInterval(measure, 10_000)
    return () => { cancelled = true; clearInterval(id) }
  }, [])
  return ping
}

export default function AdminPage() {
  const { isAdmin } = useAuthStore()
  const navigate = useNavigate()
  useEffect(() => { if (!isAdmin) navigate('/') }, [isAdmin, navigate])
  return isAdmin ? <AdminConsole /> : null
}

function AdminConsole() {
  const [params, setParams] = useSearchParams()
  const go = (next: AdminTab) => setParams(next === 'overview' ? {} : { tab: next }, { replace: true })

  const ping = usePing()
  const { data: instance } = useInstance()
  const { data: modules = [] } = useQuery({ queryKey: queryKeys.modules(), queryFn: instanceApi.modules })
  const { data: update } = useQuery({ queryKey: queryKeys.update(), queryFn: updatesApi.state })
  const unfinished = modules.filter(m => m.enabled && !m.ready).length
  const slot = useTopBarSlot()
  const { data: users = [] } = useAdminUsers()
  const { data: analytics } = useAdminAnalytics()
  const { data: ai } = useAdminAiUsage()
  const { data: system } = useAdminSystem()

  const pending = users.filter(u => userStatus(u) === 'pending').length
  const awaiting = users.filter(u => userStatus(u) === 'awaiting_activation').length
  const storageTotal = system?.storage.reduce((s, x) => s + x.bytes, 0)

  const all: { id: AdminTab; label: string; icon: React.ElementType; meta?: string; alert?: number; hidden?: boolean }[] = [
    { id: 'overview', label: 'Przegląd', icon: LayoutDashboard },
    { id: 'users', label: 'Konta', icon: Users, meta: users.length ? fmtNum(users.length) : undefined, alert: pending + awaiting, hidden: instance?.mode === 'solo' },
    { id: 'content', label: 'Treści', icon: Globe, meta: analytics ? `${fmtNum(analytics.content.travels)} podr.` : undefined },
    { id: 'ai', label: 'Zużycie AI', icon: Bot, meta: ai ? fmtUsd(ai.month.usd) : undefined, hidden: !instance?.modules?.ai },
    { id: 'media', label: 'Media', icon: Images },
    { id: 'library', label: 'Biblioteka', icon: FolderTree, hidden: !instance?.modules?.library },
    { id: 'system', label: 'System', icon: Gauge, meta: ping.ms !== null ? `${ping.ms} ms` : ping.state === 'error' ? 'błąd' : undefined },
    { id: 'integrations', label: 'Integracje', icon: Link2, alert: unfinished, hidden: !modules.some(m => (m.id === 'ai' || m.id === 'mail') && m.enabled) },
    { id: 'instance', label: 'Moduły i serwer', icon: Settings, alert: update?.newer.length ? 1 : 0 },
  ]
  const nav = all.filter(item => !item.hidden)
  const tab: AdminTab = nav.find(item => item.id === params.get('tab'))?.id ?? 'overview'

  const stats = (
    <BarStats
      label="Najważniejsze liczby"
      stats={[
        ...(instance?.mode === 'solo' ? [] : [{ icon: 'people' as const, label: 'Konta', value: analytics ? fmtNum(analytics.users.total) : '—' }]),
        { icon: 'trips', label: 'Podróże', value: analytics ? fmtNum(analytics.content.travels) : '—' },
        { icon: 'photo', label: 'Zdjęcia', value: analytics ? fmtNum(analytics.content.photos) : '—' },
        ...(instance?.modules?.ai ? [{ icon: 'ai' as const, label: 'AI w miesiącu', value: ai ? fmtUsd(ai.month.usd) : '—' }] : []),
        { icon: 'folder', label: 'Dysk', value: storageTotal !== undefined ? fmtBytes(storageTotal) : '—' },
        { icon: 'wifi', label: 'API', value: <span className={`adm-ping adm-ping--${ping.state}`}>{ping.ms !== null ? `${ping.ms} ms` : ping.state === 'error' ? 'niedostępne' : '…'}</span> },
      ]}
    />
  )

  return (
    <div className="adm">
      {slot ? createPortal(stats, slot) : <div className="adm-stats-inline">{stats}</div>}

      <nav className="adm-nav" aria-label="Zakładki panelu">
        {nav.map(({ id, label, icon: Icon, meta, alert }) => (
          <button
            key={id}
            type="button"
            className="adm-nav-item"
            aria-current={tab === id ? 'page' : undefined}
            onClick={() => go(id)}
          >
            <Icon size={16} aria-hidden="true" />
            <span className="adm-nav-label">{label}</span>
            {meta && <span className="adm-nav-meta num">{meta}</span>}
            {!!alert && <span className="adm-nav-alert" aria-label={`${alert} wymaga uwagi`}>{alert}</span>}
          </button>
        ))}
      </nav>

      <main className="adm-main">
        {tab === 'overview' && <OverviewTab go={go} ping={ping} />}
        {tab === 'users' && <UsersTab />}
        {tab === 'content' && <ContentTab />}
        {tab === 'ai' && <AiTab />}
        {tab === 'media' && <MediaManager />}
        {tab === 'library' && <LibraryTab />}
        {tab === 'system' && <SystemTab ping={ping} />}
        {tab === 'integrations' && <IntegrationsTab />}
        {tab === 'instance' && <InstanceTab />}
      </main>
    </div>
  )
}
