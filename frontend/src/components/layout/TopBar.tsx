import {
  PanelLeftOpen, PanelLeftClose, LayoutGrid, Rows3, List, Table2,
  Share2, ChevronLeft, ChevronRight, ChevronUp, ChevronDown, Calendar, Clock, MapPin, Globe,
  Building2, Plane, Camera, Hotel, Gift, TrendingUp,
} from 'lucide-react'
import { useUIStore } from '../../stores/uiStore'
import { useLocation, Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { photosApi } from '../../api/index'
import { travelsApi } from '../../api/travels'
import { useAuthStore } from '../../stores/authStore'
import { queryKeys } from '../../config/queryKeys'
import ShareModal from '../travel/ShareModal'
import { formatCurrency, formatDateRange, formatDistance, pluralize } from '../../utils/formatters'
import { getTransportIcon } from '../../utils/transportIcons'
import CountryFlag from '../ui/CountryFlag'

const pageTitles: Record<string, string> = {
  '/admin': 'Panel administratora',
  '/dashboard': 'Dashboard',
  '/account': 'Plan i limit AI',
  '/gallery': 'Galeria',
  '/map': 'Mapa świata',
  '/transport': 'Transport',
  '/accommodations': 'Noclegi',
  '/attractions': 'Aktywności i zakupy',
  '/expenses': 'Wydatki',
  '/countries': 'Kraje',
  '/statistics/airports': 'Statystyki transportu',
  '/statistics/transport': 'Statystyki transportu',
  '/statistics': 'Statystyki ogólne',
  '/planner': 'Generator planów',
  '/editor/ai': 'Edytor AI',
  '/editor/bulk': 'Edytor zbiorczy',
  '/editor': 'Edytor podróży',
  '/travel/new': 'Nowa podróż',
  '/travel': 'Edycja podróży',
}

function ToggleBtn({ active, onClick, title, children }: {
  active: boolean; onClick: () => void; title: string; children: React.ReactNode
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        width: 30, height: 30, borderRadius: 'var(--radius-md)',
        border: 'none', cursor: 'pointer', transition: 'all 0.15s',
        background: active ? 'var(--accent-primary)' : 'transparent',
        color: active ? 'white' : 'var(--text-tertiary)',
      }}
    >
      {children}
    </button>
  )
}

function IconBtn({ onClick, title, children }: {
  onClick?: () => void; title: string; children: React.ReactNode
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        width: 30, height: 30, borderRadius: 'var(--radius-md)',
        border: 'none', cursor: 'pointer', transition: 'all 0.15s',
        background: 'transparent', color: 'var(--text-tertiary)',
      }}
      onMouseEnter={e => (e.currentTarget.style.background = 'var(--glass-bg-light)')}
      onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
    >
      {children}
    </button>
  )
}

function NavBtn({ to, children }: {
  to: string; children: React.ReactNode
}) {
  return (
    <Link
      to={to}
      style={{
        display: 'flex', alignItems: 'center', gap: 4,
        padding: '4px 10px', borderRadius: 'var(--radius-md)',
        border: '1px solid var(--glass-border)', textDecoration: 'none',
        color: 'var(--text-secondary)', fontSize: '0.8rem', fontWeight: 600,
        background: 'transparent', transition: 'all 0.15s',
      }}
      onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = 'var(--glass-bg-light)'; (e.currentTarget as HTMLElement).style.color = 'var(--text-primary)' }}
      onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = 'transparent'; (e.currentTarget as HTMLElement).style.color = 'var(--text-secondary)' }}
    >
      {children}
    </Link>
  )
}

export default function TopBar() {
  const {
    toggleSidebar, sidebarOpen,
    galleryLayout, setGalleryLayout,
    transportLayout, setTransportLayout,
    timelineLayout, setTimelineLayout,
    expensesLayout, setExpensesLayout,
    accommodationsLayout, setAccommodationsLayout,
    attractionsLayout, setAttractionsLayout,
    travelShareOpen, setTravelShareOpen,
    dashboardStatsCollapsed, toggleDashboardStatsCollapsed,
  } = useUIStore()
  const { token } = useAuthStore()
  const location = useLocation()

  const isDashboard = location.pathname === '/dashboard'
  const isGallery = location.pathname === '/gallery'
  const isTransport = location.pathname === '/transport'
  const isAccommodationsPage = location.pathname === '/accommodations'
  const isAttractionsPage = location.pathname === '/attractions'
  const isExpensesPage = location.pathname === '/expenses'

  const travelDetailMatch = location.pathname.match(/^\/travel\/([^/]+)(?:\/([^/]+))?$/)
  const travelId = travelDetailMatch?.[1] ?? null
  const activeTab = travelDetailMatch?.[2] ?? null
  const isTravelDetail = !!travelId && travelId !== 'new' && !location.pathname.endsWith('/edit')

  const travelRouteMatch = location.pathname.match(/^\/travel\/([^/]+)/)
  const travelIdForTitle = travelRouteMatch?.[1] ?? null

  const { data: photoMeta } = useQuery({
    queryKey: ['photos', 'meta'],
    queryFn: photosApi.meta,
    enabled: isGallery && !!token,
    staleTime: 10 * 60 * 1000,
  })

  const { data: travelDetail } = useQuery({
    queryKey: queryKeys.travels.detail(travelIdForTitle!),
    queryFn: () => travelsApi.get(travelIdForTitle!),
    enabled: !!travelIdForTitle && !!token,
    staleTime: 5 * 60 * 1000,
  })

  const { data: allTravels = [] } = useQuery({
    queryKey: queryKeys.travels.all(),
    queryFn: () => travelsApi.list(),
    enabled: isTravelDetail && !!token,
    staleTime: 5 * 60 * 1000,
  })

  const { data: travelPhotos = [] } = useQuery({
    queryKey: queryKeys.travels.photos(travelId!),
    queryFn: () => travelsApi.photos(travelId!),
    enabled: isTravelDetail && !!travelId && !!token,
  })
  const { data: travelExpenses = [] } = useQuery({
    queryKey: queryKeys.travels.expenses(travelId!),
    queryFn: () => travelsApi.expenses(travelId!),
    enabled: isTravelDetail && !!travelId && !!token,
  })
  const { data: travelTransport } = useQuery({
    queryKey: queryKeys.travels.transport(travelId!),
    queryFn: () => travelsApi.transport(travelId!),
    enabled: isTravelDetail && !!travelId && !!token,
  })
  const { data: travelExpenseItems = [] } = useQuery({
    queryKey: queryKeys.travels.expenseItems(travelId!),
    queryFn: () => travelsApi.expenseItems(travelId!),
    enabled: isTravelDetail && !!travelId && !!token,
  })
  const { data: travelTimeline = [] } = useQuery({
    queryKey: queryKeys.travels.timeline(travelId!),
    queryFn: () => travelsApi.timeline(travelId!),
    enabled: isTravelDetail && !!travelId && !!token,
  })

  const title = travelIdForTitle
    ? (travelDetail?.name ?? '...')
    : (Object.entries(pageTitles)
        .sort(([a], [b]) => b.length - a.length)
        .find(([path]) =>
          path === '/' ? location.pathname === '/' : location.pathname.startsWith(path)
        )?.[1] ?? 'Podróżownik')

  const currentIndex = (allTravels as any[]).findIndex((t: any) => t.id === travelId)
  const nextTravel = currentIndex > 0 ? (allTravels as any[])[currentIndex - 1] : null
  const prevTravel = currentIndex < (allTravels as any[]).length - 1 ? (allTravels as any[])[currentIndex + 1] : null

  const durationDays = (travelDetail?.endDate && travelDetail?.startDate)
    ? Math.max(0, Math.floor((new Date(travelDetail.endDate).getTime() - new Date(travelDetail.startDate).getTime()) / 86400000) + 1)
    : 0
  const flightsCount = travelTransport?.flights?.length ?? 0
  const carTripsCount = travelTransport?.carTrips?.length ?? 0
  const activitiesCount = (travelTimeline as any[]).filter((e: any) => e.type === 'activity').length
  const totalExpPln = (travelExpenses as any[]).reduce((s: number, e: any) => s + (e.amountPln ?? 0), 0)
  const totalTransportKm = [
    ...(travelTransport?.flights ?? []),
    ...(travelTransport?.carTrips ?? []),
    ...(travelTransport?.other ?? []),
  ].reduce((s: number, item: any) => s + (item.distance ?? 0), 0)
  const otherTransportCounts = (travelTransport?.other ?? []).reduce((acc: Record<string, number>, item: any) => {
    const type = item.type || 'inne'
    acc[type] = (acc[type] ?? 0) + 1
    return acc
  }, {})
  return (
    <>
      <header className={isTravelDetail ? 'top-bar top-bar-travel-detail' : 'top-bar'}>
        <div className="top-bar-main">
          <button onClick={toggleSidebar} className="sidebar-toggle-btn" aria-label={sidebarOpen ? 'Schowaj menu' : 'Pokaż menu'}>
            {sidebarOpen ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}
          </button>
          <div className="top-bar-title-stack">
            <h1 className="top-bar-title">{title}</h1>
            {isTravelDetail && travelDetail?.countries?.length > 0 && (
              <div
                className="top-bar-title-flags"
                title={travelDetail.countries.join(', ')}
                aria-label={`Kraje podróży: ${travelDetail.countries.join(', ')}`}
              >
                {travelDetail.countries.map((country: string) => (
                  <CountryFlag key={country} country={country} className="top-bar-title-flag" />
                ))}
              </div>
            )}
            {isTravelDetail && travelDetail && (
              <div className="top-bar-travel-meta">
                <span><Calendar size={13} /> {formatDateRange(travelDetail.startDate, travelDetail.endDate)}</span>
                {durationDays > 0 && <span><Clock size={13} /> {pluralize(durationDays, 'dzień', 'dni', 'dni')}</span>}
              </div>
            )}
            {isGallery && photoMeta?.total > 0 && (
              <span className="top-bar-gallery-count">
                {photoMeta.total.toLocaleString('pl-PL')} zdjęć
              </span>
            )}
          </div>
        </div>

        <div className="top-bar-right">
          {isTravelDetail && travelDetail && (
            <div className="top-bar-travel-stats" aria-label="Parametry podróży">
              {travelDetail.countries?.length > 0 && <span title={travelDetail.countries.join(', ')}><Globe size={12} /> {travelDetail.countries.length}</span>}
              {(travelDetail.visitedCities?.length ?? travelDetail.odwiedzone_miasta?.length ?? 0) > 0 && <span title="Odwiedzone miasta"><Building2 size={12} /> {travelDetail.visitedCities?.length ?? travelDetail.odwiedzone_miasta?.length}</span>}
              {flightsCount > 0 && <span title={`${flightsCount} lotów`}><Plane size={12} /> {flightsCount}</span>}
              {carTripsCount > 0 && <span title={`${carTripsCount} przejazdów samochodem`}>{(() => { const Icon = getTransportIcon('car'); return <Icon size={12} /> })()} {carTripsCount}</span>}
              {Object.entries(otherTransportCounts).map(([type, count]) => {
                const Icon = getTransportIcon(type)
                return <span key={type} className="optional" title={`${type}: ${Number(count)}`}><Icon size={12} /> {Number(count)}</span>
              })}
              {totalTransportKm > 0 && <span className="wide" title="Łączny dystans transportu"><MapPin size={12} /> {formatDistance(totalTransportKm)}</span>}
              {travelDetail.accommodation?.length > 0 && <span className="optional" title="Noclegi"><Hotel size={12} /> {travelDetail.accommodation.length}</span>}
              {(travelPhotos as any[]).length > 0 && <span title="Zdjęcia"><Camera size={12} /> {(travelPhotos as any[]).length}</span>}
              {activitiesCount > 0 && <span className="optional" title="Aktywności"><MapPin size={12} /> {activitiesCount}</span>}
              {(travelExpenseItems as any[]).filter((e: any) => e.kind === 'purchase').length > 0 && (
                <span className="optional" title="Zakupy"><Gift size={12} /> {(travelExpenseItems as any[]).filter((e: any) => e.kind === 'purchase').length}</span>
              )}
              {totalExpPln > 0 && <span className="wide" title="Wydatki"><TrendingUp size={12} /> {formatCurrency(totalExpPln)}</span>}
            </div>
          )}

          <div className="top-bar-actions-inline">
            {isDashboard && (
              <IconBtn
                onClick={toggleDashboardStatsCollapsed}
                title={dashboardStatsCollapsed ? 'Pokaż statystyki' : 'Zwiń statystyki'}
              >
                {dashboardStatsCollapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
              </IconBtn>
            )}

            {isGallery && (
              <>
                <ToggleBtn active={galleryLayout === 'thumbnails'} onClick={() => setGalleryLayout('thumbnails')} title="Miniatury">
                  <Rows3 size={15} />
                </ToggleBtn>
                <ToggleBtn active={galleryLayout === 'list'} onClick={() => setGalleryLayout('list')} title="Lista">
                  <List size={15} />
                </ToggleBtn>
              </>
            )}

            {isTransport && (
              <>
                <ToggleBtn active={transportLayout === 'grid'} onClick={() => setTransportLayout('grid')} title="Kafelki">
                  <LayoutGrid size={15} />
                </ToggleBtn>
                <ToggleBtn active={transportLayout === 'table'} onClick={() => setTransportLayout('table')} title="Tabela">
                  <Table2 size={15} />
                </ToggleBtn>
              </>
            )}

            {isAccommodationsPage && (
              <>
                <ToggleBtn active={accommodationsLayout === 'grid'} onClick={() => setAccommodationsLayout('grid')} title="Kafelki">
                  <LayoutGrid size={15} />
                </ToggleBtn>
                <ToggleBtn active={accommodationsLayout === 'table'} onClick={() => setAccommodationsLayout('table')} title="Tabela">
                  <Table2 size={15} />
                </ToggleBtn>
              </>
            )}

            {isAttractionsPage && (
              <>
                <ToggleBtn active={attractionsLayout === 'grid'} onClick={() => setAttractionsLayout('grid')} title="Kafelki">
                  <LayoutGrid size={15} />
                </ToggleBtn>
                <ToggleBtn active={attractionsLayout === 'table'} onClick={() => setAttractionsLayout('table')} title="Tabela">
                  <Table2 size={15} />
                </ToggleBtn>
              </>
            )}

            {isExpensesPage && (
              <>
                <ToggleBtn active={expensesLayout === 'grid'} onClick={() => setExpensesLayout('grid')} title="Kafelki">
                  <LayoutGrid size={15} />
                </ToggleBtn>
                <ToggleBtn active={expensesLayout === 'table'} onClick={() => setExpensesLayout('table')} title="Tabela">
                  <Table2 size={15} />
                </ToggleBtn>
              </>
            )}

            {isTravelDetail && activeTab === 'transport' && (
              <>
                <ToggleBtn active={transportLayout === 'grid'} onClick={() => setTransportLayout('grid')} title="Kafelki">
                  <LayoutGrid size={15} />
                </ToggleBtn>
                <ToggleBtn active={transportLayout === 'table'} onClick={() => setTransportLayout('table')} title="Tabela">
                  <Table2 size={15} />
                </ToggleBtn>
              </>
            )}

            {isTravelDetail && activeTab === 'timeline' && (
              <>
                <ToggleBtn active={timelineLayout === 'grid'} onClick={() => setTimelineLayout('grid')} title="Oś czasu">
                  <LayoutGrid size={15} />
                </ToggleBtn>
                <ToggleBtn active={timelineLayout === 'table'} onClick={() => setTimelineLayout('table')} title="Tabela">
                  <Table2 size={15} />
                </ToggleBtn>
              </>
            )}

            {isTravelDetail && activeTab === 'expenses' && (
              <>
                <ToggleBtn active={expensesLayout === 'grid'} onClick={() => setExpensesLayout('grid')} title="Kafelki">
                  <LayoutGrid size={15} />
                </ToggleBtn>
                <ToggleBtn active={expensesLayout === 'table'} onClick={() => setExpensesLayout('table')} title="Tabela">
                  <Table2 size={15} />
                </ToggleBtn>
              </>
            )}

            {isTravelDetail && (
              <>
                <IconBtn onClick={() => setTravelShareOpen(true)} title="Udostępnij podróż">
                  <Share2 size={15} />
                </IconBtn>
                {(nextTravel || prevTravel) && (
                  <div style={{ width: 1, height: 18, background: 'var(--glass-border)', margin: '0 2px' }} />
                )}
                {nextTravel && (
                  <NavBtn to={activeTab ? `/travel/${nextTravel.id}/${activeTab}` : `/travel/${nextTravel.id}`}>
                    <ChevronLeft size={13} />
                    Nowsza
                  </NavBtn>
                )}
                {prevTravel && (
                  <NavBtn to={activeTab ? `/travel/${prevTravel.id}/${activeTab}` : `/travel/${prevTravel.id}`}>
                    Starsza
                    <ChevronRight size={13} />
                  </NavBtn>
                )}
              </>
            )}
          </div>
        </div>
      </header>

      {isTravelDetail && travelShareOpen && travelDetail && (
        <ShareModal
          travelId={travelId!}
          travelName={travelDetail.name}
          onClose={() => setTravelShareOpen(false)}
        />
      )}
    </>
  )
}
