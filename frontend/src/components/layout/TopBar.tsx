import { useEffect, useState } from 'react'
import { useLocation, Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useUIStore } from '../../stores/uiStore'
import { photosApi } from '../../api/index'
import { travelsApi } from '../../api/travels'
import { useAuthStore } from '../../stores/authStore'
import { queryKeys } from '../../config/queryKeys'
import ShareModal from '../travel/ShareModal'
import CountryFlag from '../ui/CountryFlag'
import AppIcon, { type AppIconName } from '../icons/AppIcon'
import type { TravelSummary } from '../../types'

const PAGE_TITLES: Array<[string, string, string?]> = [
  ['/statistics/transport', 'Statystyki transportu', 'Analiza'],
  ['/statistics/airports', 'Statystyki transportu', 'Analiza'],
  ['/statistics', 'Statystyki ogólne', 'Analiza'],
  ['/editor/photos', 'Edytor zdjęć', 'Edycja danych'],
  ['/editor/ai', 'Edytor AI', 'Edycja danych'],
  ['/editor/bulk', 'Edytor zbiorczy', 'Edycja danych'],
  ['/editor', 'Edytor podróży', 'Edycja danych'],
  ['/travel/new', 'Nowa podróż', 'Edycja danych'],
  ['/admin', 'Panel administratora', 'Edycja danych'],
  ['/dashboard', 'Pulpit', 'Podróże'],
  ['/journey', 'Oś podróży', 'Podróże'],
  ['/account', 'Plan i limit AI'],
  ['/gallery', 'Galeria', 'Podróże'],
  ['/map', 'Mapa świata', 'Podróże'],
  ['/transport', 'Transport', 'Rejestr'],
  ['/accommodations', 'Noclegi', 'Rejestr'],
  ['/attractions', 'Aktywności i zakupy', 'Rejestr'],
  ['/expenses', 'Wydatki', 'Rejestr'],
  ['/countries', 'Kraje', 'Rejestr'],
  ['/planner', 'Generator planów', 'Plany'],
]

type Layout = 'grid' | 'table'

function Segmented<T extends string>({ value, onChange, options }: {
  value: T
  onChange: (v: T) => void
  options: Array<{ value: T; icon: AppIconName; label: string }>
}) {
  return (
    <div className="segmented segmented--icons" role="radiogroup" aria-label="Układ widoku">
      {options.map(o => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          className={value === o.value ? 'is-active' : ''}
          onClick={() => onChange(o.value)}
          title={o.label}
        >
          <AppIcon name={o.icon} size={15} />
          <span className="segmented-label">{o.label}</span>
        </button>
      ))}
    </div>
  )
}

const GRID_TABLE: Array<{ value: Layout; icon: AppIconName; label: string }> = [
  { value: 'grid', icon: 'grid', label: 'Kafelki' },
  { value: 'table', icon: 'list', label: 'Tabela' },
]

export default function TopBar() {
  const {
    toggleSidebar, sidebarOpen, darkMode, toggleDarkMode,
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
  const path = location.pathname
  const [scrolled, setScrolled] = useState(false)

  // The page scrolls inside <main>, not the window.
  useEffect(() => {
    const main = document.querySelector('.main-content')
    if (!main) return
    const onScroll = () => setScrolled(main.scrollTop > 4)
    onScroll()
    main.addEventListener('scroll', onScroll, { passive: true })
    return () => main.removeEventListener('scroll', onScroll)
  }, [path])

  const travelMatch = path.match(/^\/travel\/([^/]+)(?:\/([^/]+))?$/)
  const travelId = travelMatch?.[1] ?? null
  const activeTab = travelMatch?.[2] ?? null
  const isTravelDetail = !!travelId && travelId !== 'new' && activeTab !== 'edit'
  const travelIdForTitle = path.match(/^\/travel\/([^/]+)/)?.[1] ?? null
  const isGallery = path === '/gallery'

  const { data: photoMeta } = useQuery({
    queryKey: ['photos', 'meta'],
    queryFn: photosApi.meta,
    enabled: isGallery && !!token,
    staleTime: 10 * 60 * 1000,
  })

  const { data: travelDetail } = useQuery({
    queryKey: queryKeys.travels.detail(travelIdForTitle!),
    queryFn: () => travelsApi.get(travelIdForTitle!),
    enabled: !!travelIdForTitle && travelIdForTitle !== 'new' && !!token,
    staleTime: 5 * 60 * 1000,
  })

  const { data: allTravels = [] } = useQuery<TravelSummary[]>({
    queryKey: queryKeys.travels.all(),
    queryFn: () => travelsApi.list(),
    enabled: isTravelDetail && !!token,
    staleTime: 5 * 60 * 1000,
  })

  const page = PAGE_TITLES.find(([prefix]) => path.startsWith(prefix))
  const title = travelIdForTitle && travelIdForTitle !== 'new'
    ? (travelDetail?.name ?? 'Podróż')
    : (page?.[1] ?? 'Podróżownik')
  const crumb = travelIdForTitle && travelIdForTitle !== 'new'
    ? (activeTab === 'edit' ? 'Edycja podróży' : 'Podróże')
    : page?.[2]

  const currentIndex = allTravels.findIndex(t => t.id === travelId)
  const newer = currentIndex > 0 ? allTravels[currentIndex - 1] : null
  const older = currentIndex >= 0 && currentIndex < allTravels.length - 1 ? allTravels[currentIndex + 1] : null
  const tabSuffix = activeTab ? `/${activeTab}` : ''

  const travelTabLayout: { value: Layout; set: (l: Layout) => void } | null =
    !isTravelDetail ? null
      : activeTab === 'transport' ? { value: transportLayout, set: setTransportLayout }
      : activeTab === 'timeline' ? { value: timelineLayout, set: setTimelineLayout }
      : activeTab === 'expenses' ? { value: expensesLayout, set: setExpensesLayout }
      : null

  const pageLayout: { value: Layout; set: (l: Layout) => void } | null =
    path === '/transport' ? { value: transportLayout, set: setTransportLayout }
      : path === '/accommodations' ? { value: accommodationsLayout, set: setAccommodationsLayout }
      : path === '/attractions' ? { value: attractionsLayout, set: setAttractionsLayout }
      : path === '/expenses' ? { value: expensesLayout, set: setExpensesLayout }
      : travelTabLayout

  return (
    <>
      <header className={`top-bar${scrolled ? ' is-scrolled' : ''}${isTravelDetail ? ' top-bar-travel-detail' : ''}`}>
        <div className="top-bar-main">
          <button
            type="button"
            onClick={toggleSidebar}
            className="sidebar-toggle-btn"
            aria-label={sidebarOpen ? 'Zwiń menu' : 'Pokaż menu'}
          >
            <AppIcon name="menu" size={18} />
          </button>
          <div className="top-bar-title-stack">
            {crumb && <span className="top-bar-crumb">{crumb}</span>}
            <h1 className="top-bar-title">
              {title}
              {isTravelDetail && travelDetail?.countries?.length > 0 && (
                <span className="top-bar-title-flags" aria-label={`Kraje: ${travelDetail.countries.join(', ')}`}>
                  {travelDetail.countries.map((country: string) => (
                    <CountryFlag key={country} country={country} className="top-bar-title-flag" />
                  ))}
                </span>
              )}
              {isGallery && photoMeta?.total > 0 && (
                <span className="top-bar-count">{photoMeta.total.toLocaleString('pl-PL')} zdjęć</span>
              )}
            </h1>
          </div>
        </div>

        {/* pages can portal their own controls here (e.g. the journey time ruler) */}
        <div id="topbar-slot" className="top-bar-slot" />

        <div className="top-bar-right">
          {path === '/dashboard' && (
            <button
              type="button"
              className="btn-quiet"
              onClick={toggleDashboardStatsCollapsed}
              aria-expanded={!dashboardStatsCollapsed}
            >
              <AppIcon name={dashboardStatsCollapsed ? 'chevron-down' : 'chevron-up'} size={15} />
              <span className="hide-sm">{dashboardStatsCollapsed ? 'Pokaż podsumowanie' : 'Zwiń podsumowanie'}</span>
            </button>
          )}

          {isGallery && (
            <Segmented
              value={galleryLayout}
              onChange={setGalleryLayout}
              options={[
                { value: 'thumbnails', icon: 'gallery', label: 'Miniatury' },
                { value: 'list', icon: 'list', label: 'Lista' },
              ]}
            />
          )}

          {pageLayout && (
            <Segmented
              value={pageLayout.value}
              onChange={pageLayout.set}
              options={activeTab === 'timeline'
                ? [{ value: 'grid', icon: 'route', label: 'Oś czasu' }, GRID_TABLE[1]]
                : GRID_TABLE}
            />
          )}

          {isTravelDetail && (
            <>
              <button type="button" className="icon-btn" onClick={() => setTravelShareOpen(true)} title="Udostępnij podróż" aria-label="Udostępnij podróż">
                <AppIcon name="share" size={16} />
              </button>
              {(newer || older) && (
                <div className="top-bar-pager" aria-label="Sąsiednie podróże">
                  {newer
                    ? <Link to={`/travel/${newer.id}${tabSuffix}`} className="icon-btn" title={`Nowsza: ${newer.name}`} aria-label={`Nowsza podróż: ${newer.name}`}><AppIcon name="chevron-left" size={16} /></Link>
                    : <span className="icon-btn is-disabled" aria-hidden="true"><AppIcon name="chevron-left" size={16} /></span>}
                  <span className="top-bar-pager-pos num">{currentIndex + 1}/{allTravels.length}</span>
                  {older
                    ? <Link to={`/travel/${older.id}${tabSuffix}`} className="icon-btn" title={`Starsza: ${older.name}`} aria-label={`Starsza podróż: ${older.name}`}><AppIcon name="chevron-right" size={16} /></Link>
                    : <span className="icon-btn is-disabled" aria-hidden="true"><AppIcon name="chevron-right" size={16} /></span>}
                </div>
              )}
            </>
          )}

          <button
            type="button"
            className="icon-btn"
            onClick={toggleDarkMode}
            title={darkMode ? 'Jasny motyw' : 'Ciemny motyw'}
            aria-label={darkMode ? 'Włącz jasny motyw' : 'Włącz ciemny motyw'}
          >
            <AppIcon name={darkMode ? 'sun' : 'moon'} size={16} />
          </button>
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
