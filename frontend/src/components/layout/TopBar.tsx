import { PanelLeftOpen, PanelLeftClose, LayoutGrid, Rows3, List, Table2, ChevronDown, ChevronUp, Share2, ChevronLeft, ChevronRight } from 'lucide-react'
import { useUIStore } from '../../stores/uiStore'
import { useLocation, Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { photosApi } from '../../api/index'
import { travelsApi } from '../../api/travels'
import { useAuthStore } from '../../stores/authStore'
import { queryKeys } from '../../config/queryKeys'
import ShareModal from '../travel/ShareModal'

const pageTitles: Record<string, string> = {
  '/admin': 'Panel administratora',
  '/': 'Dashboard',
  '/gallery': 'Galeria',
  '/map': 'Mapa świata',
  '/transport': 'Transport',
  '/accommodations': 'Noclegi',
  '/attractions': 'Aktywności',
  '/souvenirs': 'Pamiątki',
  '/expenses': 'Wydatki',
  '/countries': 'Kraje',
  '/statistics/airports': 'Statystyki transportu',
  '/statistics/transport': 'Statystyki transportu',
  '/statistics': 'Statystyki ogólne',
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

function NavBtn({ to, onClick, children }: {
  to: string; onClick?: () => void; children: React.ReactNode
}) {
  return (
    <Link
      to={to}
      onClick={onClick}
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
    souvenirsLayout, setSouvenirsLayout,
    expensesLayout, setExpensesLayout,
    accommodationsLayout, setAccommodationsLayout,
    attractionsLayout, setAttractionsLayout,
    heroCollapsed, setHeroCollapsed,
    travelShareOpen, setTravelShareOpen,
  } = useUIStore()
  const { token } = useAuthStore()
  const location = useLocation()

  const isGallery = location.pathname === '/gallery'
  const isTransport = location.pathname === '/transport'
  const isAccommodationsPage = location.pathname === '/accommodations'
  const isAttractionsPage = location.pathname === '/attractions'
  const isSouvenirsPage = location.pathname === '/souvenirs'
  const isExpensesPage = location.pathname === '/expenses'

  // Tylko strona szczegółów podróży (nie edycja, nie /new) — obsługuje /travel/:id i /travel/:id/:tab
  const travelDetailMatch = location.pathname.match(/^\/travel\/([^/]+)(?:\/([^/]+))?$/)
  const travelId = travelDetailMatch?.[1] ?? null
  const activeTab = travelDetailMatch?.[2] ?? null
  const isTravelDetail = !!travelId && travelId !== 'new' && !location.pathname.endsWith('/edit')

  // Pasek tytułu dla innych tras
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

  const title = travelIdForTitle
    ? (travelDetail?.name ?? '…')
    : (Object.entries(pageTitles)
        .sort(([a], [b]) => b.length - a.length)
        .find(([path]) =>
          path === '/' ? location.pathname === '/' : location.pathname.startsWith(path)
        )?.[1] ?? 'Podróżownik')

  const currentIndex = (allTravels as any[]).findIndex((t: any) => t.id === travelId)
  const nextTravel = currentIndex > 0 ? (allTravels as any[])[currentIndex - 1] : null
  const prevTravel = currentIndex < (allTravels as any[]).length - 1 ? (allTravels as any[])[currentIndex + 1] : null

  const resetTab = () => {
    // Resetuje heroCollapsed przy nawigacji między podróżami
    setHeroCollapsed(false)
  }

  return (
    <>
      <header className="top-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <button onClick={toggleSidebar} className="sidebar-toggle-btn" aria-label={sidebarOpen ? 'Schowaj menu' : 'Pokaż menu'}>
            {sidebarOpen ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}
          </button>
          <h1 className="top-bar-title">{title}</h1>
          {isGallery && photoMeta?.total > 0 && (
            <span style={{
              fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-tertiary)',
              background: 'var(--glass-bg-light)', padding: '2px 8px',
              borderRadius: 99,
            }}>
              {photoMeta.total.toLocaleString('pl-PL')} zdjęć
            </span>
          )}
        </div>

        <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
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

          {isSouvenirsPage && (
            <>
              <ToggleBtn active={souvenirsLayout === 'grid'} onClick={() => setSouvenirsLayout('grid')} title="Kafelki">
                <LayoutGrid size={15} />
              </ToggleBtn>
              <ToggleBtn active={souvenirsLayout === 'table'} onClick={() => setSouvenirsLayout('table')} title="Tabela">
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

          {isTravelDetail && activeTab === 'souvenirs' && (
            <>
              <ToggleBtn active={souvenirsLayout === 'grid'} onClick={() => setSouvenirsLayout('grid')} title="Kafelki">
                <LayoutGrid size={15} />
              </ToggleBtn>
              <ToggleBtn active={souvenirsLayout === 'table'} onClick={() => setSouvenirsLayout('table')} title="Tabela">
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
              <IconBtn onClick={() => setHeroCollapsed(!heroCollapsed)} title={heroCollapsed ? 'Rozwiń zdjęcie' : 'Zwiń zdjęcie'}>
                {heroCollapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
              </IconBtn>
              {(nextTravel || prevTravel) && (
                <div style={{ width: 1, height: 18, background: 'var(--glass-border)', margin: '0 2px' }} />
              )}
              {nextTravel && (
                <NavBtn to={activeTab ? `/travel/${nextTravel.id}/${activeTab}` : `/travel/${nextTravel.id}`} onClick={resetTab}>
                  <ChevronLeft size={13} />
                  Nowsza
                </NavBtn>
              )}
              {prevTravel && (
                <NavBtn to={activeTab ? `/travel/${prevTravel.id}/${activeTab}` : `/travel/${prevTravel.id}`} onClick={resetTab}>
                  Starsza
                  <ChevronRight size={13} />
                </NavBtn>
              )}
            </>
          )}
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
