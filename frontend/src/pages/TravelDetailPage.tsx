import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTopBarSlot } from '../hooks/useTopBarSlot'
import { useParams, useNavigate, useLocation, Link, Navigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { travelsApi } from '../api/travels'
import { queryKeys } from '../config/queryKeys'
import { usePendingChanges } from '../hooks/usePendingChanges'
import { t, tn } from '../i18n'
import { formatCurrency, formatDate, formatDistance, pluralize } from '../utils/formatters'
import { getTransportIcon } from '../utils/transportIcons'
import { TRANSPORT_CONFIG } from '../config/constants'
import AppIcon, { type AppIconName } from '../components/icons/AppIcon'
import TravelPlanTab from '../components/travel/TravelPlanTab'
import TripCalendar, { type DayWindowMode } from '../components/travel/TripCalendar'
import OverviewTab from './travel-detail/OverviewTab'
import PhotosTab from './travel-detail/PhotosTab'
import TransportTab from './travel-detail/TransportTab'
import ExpensesTab from './travel-detail/ExpensesTab'
import MapTab from './travel-detail/MapTab'
import SummaryTab from './travel-detail/SummaryTab'
import type { Travel } from '../types'

const JourneyView = lazy(() => import('../features/journey/JourneyView'))

const TABS: Array<{ id: string; label: string; icon: AppIconName }> = [
  { id: 'overview', label: t('Przegląd'), icon: 'dashboard' },
  { id: 'plan', label: t('Plan'), icon: 'file' },
  { id: 'map', label: t('Mapa'), icon: 'map' },
  { id: 'journey', label: t('Oś czasu'), icon: 'route' },
  { id: 'photos', label: t('Zdjęcia'), icon: 'camera' },
  { id: 'transport', label: t('Transport'), icon: 'plane' },
  { id: 'expenses', label: t('Wydatki'), icon: 'wallet' },
  { id: 'summary', label: t('Podsumowanie'), icon: 'file' },
]

const VALID_TABS = new Set(TABS.map(entry => entry.id))

const META = new Set(['generatedAt', 'generatedBy', 'editedAt', 'coverage', 'sources'])
function emptyTabs(travel: Travel): Set<string> {
  const out = new Set<string>()
  const view = (travel as { planView?: { modules?: { days?: unknown[] } } }).planView
  if (!view?.modules?.days?.length) out.add('plan')
  const summary = ((travel as { summary?: Record<string, unknown> }).summary ?? {})
  if (!Object.entries(summary).some(([k, v]) => !META.has(k) && v != null && v !== '' && !(Array.isArray(v) && !v.length))) out.add('summary')
  return out
}

/** What the day windows at the top of each tab hold (Przegląd places its own below the trip summary). */
const DAY_WINDOWS: Record<string, DayWindowMode> = {
  plan: 'plan', journey: 'all', summary: 'all', photos: 'photos', transport: 'transport', expenses: 'expenses', map: 'all',
}

/** Tabs whose day windows filter the list below instead of scrolling to a day. */
const FILTER_TABS = new Set(['photos', 'transport', 'expenses'])

const dayEl = (date: string) => document.getElementById(`day-${date}`) ?? document.getElementById(`tpv-day-${date}`)

/** `bar` = compact strip rendered inside the app top bar (wide screens). */
function Manifest({ travel, travelId, variant = 'panel', actions }: { travel: Travel; travelId: string; variant?: 'panel' | 'bar'; actions?: React.ReactNode }) {
  const { data: photos = [] } = useQuery<unknown[]>({ queryKey: queryKeys.travels.photos(travelId), queryFn: () => travelsApi.photos(travelId) })
  const { data: expenses = [] } = useQuery<Array<{ amountPln?: number }>>({ queryKey: queryKeys.travels.expenses(travelId), queryFn: () => travelsApi.expenses(travelId) })
  const { data: transport } = useQuery<{ flights: Array<{ distance?: number }>; carTrips: Array<{ distance?: number }>; other: Array<{ type?: string; distance?: number }> }>({
    queryKey: queryKeys.travels.transport(travelId), queryFn: () => travelsApi.transport(travelId),
  })
  const { data: items = [] } = useQuery<Array<{ kind?: string }>>({ queryKey: queryKeys.travels.expenseItems(travelId), queryFn: () => travelsApi.expenseItems(travelId) })

  const days = travel.startDate && travel.endDate
    ? Math.max(0, Math.round((new Date(travel.endDate).getTime() - new Date(travel.startDate).getTime()) / 86400000) + 1)
    : 0
  const cities = travel.visitedCities?.length ?? travel.odwiedzone_miasta?.length ?? 0
  const totalPln = expenses.reduce((s, e) => s + (e.amountPln ?? 0), 0)
  const km = [...(transport?.flights ?? []), ...(transport?.carTrips ?? []), ...(transport?.other ?? [])]
    .reduce((s, v) => s + (Number(v.distance) || 0), 0)
  const modeCounts: Record<string, number> = {}
  if (transport?.flights?.length) modeCounts.flight = transport.flights.length
  if (transport?.carTrips?.length) modeCounts.car = transport.carTrips.length
  for (const o of transport?.other ?? []) { const k = o.type || 'other'; modeCounts[k] = (modeCounts[k] ?? 0) + 1 }
  const activities = items.filter(i => i.kind === 'activity').length
  const purchases = items.filter(i => i.kind === 'purchase').length

  // prio: 1 always shown in the top bar, higher numbers drop out first when it gets narrow
  const cells: Array<{ label: string; value: React.ReactNode; wide?: boolean; prio: number }> = [
    { label: t('Termin'), value: <>{formatDate(travel.startDate, 'd MMM')} – {formatDate(travel.endDate, 'd MMM yyyy')}</>, wide: true, prio: 1 },
    { label: t('Czas trwania'), value: pluralize(days, 'dzień', 'dni', 'dni'), prio: 1 },
    { label: t('Kraje i miasta'), value: <>{travel.countries?.length ?? 0} / {cities}</>, prio: 3 },
    { label: t('Noclegi'), value: travel.accommodation?.length ?? 0, prio: 3 },
    ...(km > 0 ? [{ label: t('Dystans'), value: formatDistance(km), prio: 2 }] : []),
    ...(totalPln > 0 ? [{ label: t('Wydatki'), value: formatCurrency(Math.round(totalPln)), prio: 1 }] : []),
    ...(totalPln > 0 && days > 0 ? [{ label: t('Na dzień'), value: formatCurrency(Math.round(totalPln / days)), prio: 2 }] : []),
    { label: t('Aktywności'), value: activities, prio: 4 },
    { label: t('Zakupy'), value: purchases, prio: 4 },
    { label: t('Zdjęcia'), value: photos.length, prio: 3 },
  ]

  if (variant === 'bar') {
    return (
      <section className="td-bar" aria-label={t('Parametry podróży')}>
        <dl className="td-bar-cells">
          {cells.map(c => (
            <div key={c.label} data-prio={c.prio}>
              <dd className="num">{c.value}</dd>
              <dt>{c.label}</dt>
            </div>
          ))}
        </dl>
        {Object.keys(modeCounts).length > 0 && (
          <ul className="td-bar-modes" aria-label={t('Środki transportu')}>
            {Object.entries(modeCounts).map(([mode, count]) => {
              const Icon = getTransportIcon(mode)
              return (
                <li key={mode} title={`${TRANSPORT_CONFIG[mode]?.label ?? mode}: ${count}`} style={{ '--c': TRANSPORT_CONFIG[mode]?.color ?? TRANSPORT_CONFIG.other.color } as React.CSSProperties}>
                  <Icon size={14} />
                  <strong className="num">{count}</strong>
                </li>
              )
            })}
          </ul>
        )}
        {actions && <div className="td-bar-actions">{actions}</div>}
      </section>
    )
  }

  return (
    <section className="td-manifest" aria-label={t('Parametry podróży')}>
      <dl className="td-manifest-cells">
        {cells.map(c => (
          <div key={c.label} className={c.wide ? 'is-wide' : undefined}>
            <dt>{c.label}</dt>
            <dd className="num">{c.value}</dd>
          </div>
        ))}
      </dl>
      {Object.keys(modeCounts).length > 0 && (
        <ul className="td-manifest-modes" aria-label={t('Środki transportu')}>
          {Object.entries(modeCounts).map(([mode, count]) => {
            const Icon = getTransportIcon(mode)
            return (
              <li key={mode} style={{ '--c': TRANSPORT_CONFIG[mode]?.color ?? TRANSPORT_CONFIG.other.color } as React.CSSProperties}>
                <Icon size={14} />
                <span>{TRANSPORT_CONFIG[mode]?.label ?? mode}</span>
                <strong className="num">{count}</strong>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

function Tabs({ active, onSelect, hidden }: { active: string; onSelect: (id: string) => void; hidden: Set<string> }) {
  const listRef = useRef<HTMLDivElement>(null)
  const [indicator, setIndicator] = useState<{ x: number; w: number } | null>(null)

  // slide the underline to the active tab; re-measure on resize (fonts, viewport)
  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    const measure = () => {
      const btn = list.querySelector<HTMLElement>(`[data-tab="${active}"]`)
      if (btn) setIndicator({ x: btn.offsetLeft, w: btn.offsetWidth })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(list)
    list.querySelector<HTMLElement>(`[data-tab="${active}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    return () => ro.disconnect()
  }, [active])

  return (
    <div className="travel-detail-tabs">
      <div className="travel-tabs" role="tablist" ref={listRef}>
        {TABS.filter(tab => !hidden.has(tab.id)).map(tab => (
          <button
            key={tab.id}
            data-tab={tab.id}
            role="tab"
            aria-selected={active === tab.id}
            className={`tab-button${active === tab.id ? ' active' : ''}`}
            onClick={() => onSelect(tab.id)}
            type="button"
          >
            <AppIcon name={tab.icon} size={15} />
            {tab.label}
          </button>
        ))}
        {indicator && <span className="travel-tabs-indicator" style={{ transform: `translateX(${indicator.x}px)`, width: indicator.w }} aria-hidden="true" />}
      </div>
    </div>
  )
}

export default function TravelDetailPage() {
  const { travelId, tab } = useParams<{ travelId: string; tab?: string }>()
  const navigate = useNavigate()
  const activeTab = VALID_TABS.has(tab ?? '') ? tab! : 'overview'
  // wide screens: manifest moves into the app top bar (TopBar renders #topbar-slot)
  const slot = useTopBarSlot()
  const inBar = !!slot
  const waiting = usePendingChanges().pools[travelId ?? ''] ?? 0

  const setActiveTab = (id: string) => navigate(`/travel/${travelId}/${id}`, { replace: true })
  const location = useLocation()

  // tabs that list records: a day window filters them to that day, an entry in it scrolls to the record
  const filters = FILTER_TABS.has(activeTab)
  const [dayFilter, setDayFilter] = useState<string | null>(null)
  useEffect(() => { setDayFilter(null) }, [activeTab, travelId])
  const focusRecord = (id: string, date: string) => {
    setDayFilter(date)
    let tries = 0
    const timer = window.setInterval(() => {
      const el = document.getElementById(`rec-${id}`)
      if (el || ++tries > 30) {
        window.clearInterval(timer)
        if (!el) return
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        el.classList.add('is-flash')
        window.setTimeout(() => el.classList.remove('is-flash'), 1600)
      }
    }, 80)
  }

  /** A day window: tabs laid out day by day scroll to it, the others open it in „Oś czasu”. */
  const pickDay = (date: string) => {
    if (filters) { setDayFilter(d => (d === date ? null : date)); return }
    const el = dayEl(date)
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    else navigate(`/travel/${travelId}/journey#day-${date}`, { replace: true })
  }
  // arriving with #day-… — wait for the day section to render, then go there
  useEffect(() => {
    const m = /^#day-(\d{4}-\d{2}-\d{2})$/.exec(location.hash)
    if (!m) return
    let tries = 0
    const timer = window.setInterval(() => {
      const el = dayEl(m[1])
      if (el || ++tries > 40) {
        window.clearInterval(timer)
        el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
    }, 100)
    return () => window.clearInterval(timer)
  }, [location.hash, activeTab])

  const { data: travel, isLoading } = useQuery<Travel>({
    queryKey: queryKeys.travels.detail(travelId!),
    queryFn: () => travelsApi.get(travelId!),
    enabled: !!travelId,
  })

  if (isLoading) {
    return (
      <div className="travel-detail-view">
        <div className="td-head">
          <div className="skeleton" style={{ height: 76, borderRadius: 12 }} />
          <div className="skeleton" style={{ height: 40, width: 640, maxWidth: '100%' }} />
        </div>
        <div className="tab-content-area"><div className="skeleton" style={{ height: 320 }} /></div>
      </div>
    )
  }

  if (!travel) return null

  // The Plan and the summary come from the Assistant; until they exist their tabs stay out of the way.
  const hidden = emptyTabs(travel)
  if (hidden.has(activeTab)) return <Navigate to={`/travel/${travelId}/overview`} replace />

  const actions = (
    <>
      <Link to={`/journey/${travelId}`} className={inBar ? 'icon-btn' : 'btn-secondary'} title={t('Prezentacja na osi czasu')}>
        <AppIcon name="present" size={16} />{!inBar && ` ${t('Prezentacja')}`}
      </Link>
      <Link to={`/travel/${travelId}/edit`} className={inBar ? 'icon-btn' : 'btn-primary'} title={t('Edytuj podróż')}>
        <AppIcon name="edit-square" size={16} />{!inBar && ` ${t('Edytuj')}`}
      </Link>
    </>
  )

  return (
    <div className="travel-detail-view">
      <div className="td-head">
        {inBar
          ? createPortal(<Manifest travel={travel} travelId={travelId!} variant="bar" actions={actions} />, slot!)
          : (
            <div className="td-head-row">
              <Manifest travel={travel} travelId={travelId!} />
              <div className="td-head-actions">{actions}</div>
            </div>
          )}
        <Tabs active={activeTab} onSelect={setActiveTab} hidden={hidden} />
        {waiting > 0 && (
          <p className="changes-banner">
            <span>{t('Na zatwierdzenie czeka')}: {waiting} {tn(waiting, 'zmiana', 'zmiany', 'zmian')}</span>
            <Link to={`/assistant?panel=inbox&inbox=${travelId}&travel=${travelId}`} className="btn-quiet">{t('Przejrzyj')}</Link>
          </p>
        )}
      </div>

      <div className="tab-content-area" key={activeTab}>
        {DAY_WINDOWS[activeTab] && (
          <TripCalendar
            travel={travel}
            travelId={travelId!}
            mode={DAY_WINDOWS[activeTab]}
            onPick={pickDay}
            selected={filters ? dayFilter : undefined}
            onItem={filters ? focusRecord : undefined}
          />
        )}
        {filters && dayFilter && (
          <p className="td-day-filter">
            {t('Tylko')} {formatDate(dayFilter, 'EEEE, d MMMM')}
            <button type="button" onClick={() => setDayFilter(null)}>{t('Pokaż wszystkie dni')}</button>
          </p>
        )}
        {activeTab === 'plan' && <TravelPlanTab key={travelId} travelId={travelId!} />}
        {activeTab === 'overview' && <OverviewTab travel={travel} travelId={travelId!} onOpenPhotos={() => setActiveTab('photos')} onPickDay={pickDay} />}
        {activeTab === 'journey' && (
          <Suspense fallback={<div className="skeleton" style={{ height: 420 }} />}>
            <JourneyView travelId={travelId!} hero={false} dayNav={false} sideMap />
          </Suspense>
        )}
        {activeTab === 'summary' && <SummaryTab travel={travel} travelId={travelId!} />}
        {activeTab === 'photos' && <PhotosTab travelId={travelId!} day={dayFilter} />}
        {activeTab === 'transport' && <TransportTab travelId={travelId!} day={dayFilter} />}
        {activeTab === 'expenses' && <ExpensesTab travelId={travelId!} day={dayFilter} />}
        {activeTab === 'map' && <MapTab travelId={travelId!} />}
      </div>
    </div>
  )
}
