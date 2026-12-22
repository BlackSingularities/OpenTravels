import { useEffect, useState } from 'react'
import { useLocation, Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useUIStore } from '../../stores/uiStore'
import { photosApi } from '../../api/index'
import { travelsApi } from '../../api/travels'
import { useAuthStore } from '../../stores/authStore'
import { queryKeys } from '../../config/queryKeys'
import CountryFlag from '../ui/CountryFlag'
import AppIcon, { type AppIconName } from '../icons/AppIcon'
import type { TravelSummary } from '../../types'
import { locale, t } from '../../i18n'

/* Pages from the sidebar carry no title in the top bar while the sidebar is on
   screen (from 1024 px): their name is marked there. The title stays on a trip,
   a new trip and a recording, and on narrow screens, where the sidebar is a drawer;
   elsewhere it is kept for screen readers only. */
const SHOWN_TITLES = ['/travel/new', '/assistant/recordings']

/** [path prefix, title, crumb, where the crumb leads back to] */
const PAGE_TITLES: Array<[string, string, string?, string?]> = [
  ['/statistics', t('Statystyki'), t('Analiza')],
  ['/editor/photos', t('Edytor zdjęć'), t('Ustawienia i edycja')],
  ['/editor/bulk', t('Edytor zbiorczy'), t('Ustawienia i edycja')],
  ['/editor', t('Edytor podróży'), t('Ustawienia i edycja')],
  ['/travel/new', t('Nowa podróż'), t('Ustawienia i edycja')],
  ['/admin', t('Panel administratora')],
  ['/dashboard', t('Pulpit'), t('Podróże')],
  ['/journey', t('Oś czasu'), t('Podróże')],
  ['/account', t('Konto')],
  ['/gallery', t('Galeria'), t('Podróże')],
  ['/map', t('Mapa świata'), t('Podróże')],
  ['/transport', t('Transport'), t('Rejestr')],
  ['/accommodations', t('Noclegi'), t('Rejestr')],
  ['/attractions', t('Aktywności i zakupy'), t('Rejestr')],
  ['/expenses', t('Wydatki'), t('Rejestr')],
  ['/countries', t('Kraje'), t('Rejestr')],
  ['/planner', t('Propozycja planu'), t('Asystent'), '/assistant?panel=threads'],
  ['/reminders', t('Przypomnienia'), t('Plany')],
  ['/documents', t('Dokumenty'), t('Plany')],
  ['/assistant/recordings', t('Nagranie'), t('Skrzynka'), '/assistant?panel=inbox'],
  ['/assistant', t('Asystent')],
]

type Layout = 'grid' | 'table'

function Segmented<T extends string>({ value, onChange, options }: {
  value: T
  onChange: (v: T) => void
  options: Array<{ value: T; icon: AppIconName; label: string }>
}) {
  return (
    <div className="segmented segmented--icons" role="radiogroup" aria-label={t('Układ widoku')}>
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
  { value: 'grid', icon: 'grid', label: t('Kafelki') },
  { value: 'table', icon: 'list', label: t('Tabela') },
]

export default function TopBar() {
  const {
    toggleSidebar, sidebarOpen, darkMode, toggleDarkMode,
    galleryLayout, setGalleryLayout,
    transportLayout, setTransportLayout,
    expensesLayout, setExpensesLayout,
    accommodationsLayout, setAccommodationsLayout,
    attractionsLayout, setAttractionsLayout,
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
    ? (travelDetail?.name ?? t('Podróż'))
    : (page?.[1] ?? 'OpenTravels')
  const crumb = travelIdForTitle && travelIdForTitle !== 'new'
    ? (activeTab === 'edit' ? t('Edycja podróży') : t('Podróże'))
    : page?.[2]

  const crumbHref = travelIdForTitle && travelIdForTitle !== 'new' ? undefined : page?.[3]
  const showTitle = (!!travelIdForTitle && travelIdForTitle !== 'new')
    || SHOWN_TITLES.some(prefix => path.startsWith(prefix))

  const currentIndex = allTravels.findIndex(trip => trip.id === travelId)
  const newer = currentIndex > 0 ? allTravels[currentIndex - 1] : null
  const older = currentIndex >= 0 && currentIndex < allTravels.length - 1 ? allTravels[currentIndex + 1] : null
  const tabSuffix = activeTab ? `/${activeTab}` : ''

  const travelTabLayout: { value: Layout; set: (l: Layout) => void } | null =
    !isTravelDetail ? null
      : activeTab === 'transport' ? { value: transportLayout, set: setTransportLayout }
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
            aria-label={sidebarOpen ? t('Zwiń menu') : t('Pokaż menu')}
          >
            <AppIcon name="menu" size={18} />
          </button>
          <div className={`top-bar-title-stack${showTitle ? '' : ' is-in-sidebar'}`}>
            {crumb && (crumbHref
              ? <Link to={crumbHref} className="top-bar-crumb is-back"><AppIcon name="chevron-left" size={12} />{crumb}</Link>
              : <span className="top-bar-crumb">{crumb}</span>)}
            <h1 className="top-bar-title">
              {title}
              {isTravelDetail && travelDetail?.countries?.length > 0 && (
                <span className="top-bar-title-flags" aria-label={t('Kraje: {x}', { x: travelDetail.countries.join(', ') })}>
                  {travelDetail.countries.map((country: string) => (
                    <CountryFlag key={country} country={country} className="top-bar-title-flag" />
                  ))}
                </span>
              )}
              {isGallery && photoMeta?.total > 0 && (
                <span className="top-bar-count">{photoMeta.total.toLocaleString(locale)} {t('zdjęć')}</span>
              )}
            </h1>
          </div>
        </div>

        {/* pages portal their controls here (PageBar, the journey time ruler) */}
        <div id="topbar-slot" className="top-bar-slot" />

        <div className="top-bar-right">
          {/* … and their actions here */}
          <div id="topbar-actions" className="top-bar-actions" />
          {path === '/dashboard' && (
            <button
              type="button"
              className="btn-quiet"
              onClick={toggleDashboardStatsCollapsed}
              aria-expanded={!dashboardStatsCollapsed}
              title={dashboardStatsCollapsed ? t('Pokaż zestawienia') : t('Zwiń zestawienia')}
            >
              <AppIcon name={dashboardStatsCollapsed ? 'chevron-down' : 'chevron-up'} size={15} />
              <span className="hide-sm">{dashboardStatsCollapsed ? t('Pokaż zestawienia') : t('Zwiń zestawienia')}</span>
            </button>
          )}

          {isGallery && (
            <Segmented
              value={galleryLayout}
              onChange={setGalleryLayout}
              options={[
                { value: 'thumbnails', icon: 'gallery', label: t('Miniatury') },
                { value: 'list', icon: 'list', label: t('Lista') },
              ]}
            />
          )}

          {pageLayout && (
            <Segmented
              value={pageLayout.value}
              onChange={pageLayout.set}
              options={GRID_TABLE}
            />
          )}

          {isTravelDetail && (
            <>
              {(newer || older) && (
                <div className="top-bar-pager" aria-label={t('Sąsiednie podróże')}>
                  {newer
                    ? <Link to={`/travel/${newer.id}${tabSuffix}`} className="icon-btn" title={t('Nowsza: {name}', { name: newer.name })} aria-label={t('Nowsza podróż: {name}', { name: newer.name })}><AppIcon name="chevron-left" size={16} /></Link>
                    : <span className="icon-btn is-disabled" aria-hidden="true"><AppIcon name="chevron-left" size={16} /></span>}
                  <span className="top-bar-pager-pos num">{currentIndex + 1}/{allTravels.length}</span>
                  {older
                    ? <Link to={`/travel/${older.id}${tabSuffix}`} className="icon-btn" title={t('Starsza: {name}', { name: older.name })} aria-label={t('Starsza podróż: {name}', { name: older.name })}><AppIcon name="chevron-right" size={16} /></Link>
                    : <span className="icon-btn is-disabled" aria-hidden="true"><AppIcon name="chevron-right" size={16} /></span>}
                </div>
              )}
            </>
          )}

          <button
            type="button"
            className="icon-btn"
            onClick={toggleDarkMode}
            title={darkMode ? t('Jasny motyw') : t('Ciemny motyw')}
            aria-label={darkMode ? t('Włącz jasny motyw') : t('Włącz ciemny motyw')}
          >
            <AppIcon name={darkMode ? 'sun' : 'moon'} size={16} />
          </button>
        </div>
      </header>

    </>
  )
}
