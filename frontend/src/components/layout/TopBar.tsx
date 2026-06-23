import { PanelLeftOpen, PanelLeftClose, LayoutGrid, Rows3, List } from 'lucide-react'
import { useUIStore } from '../../stores/uiStore'
import { useLocation } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { photosApi } from '../../api/index'
import { travelsApi } from '../../api/travels'
import { useAuthStore } from '../../stores/authStore'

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

export default function TopBar() {
  const { toggleSidebar, sidebarOpen, galleryLayout, setGalleryLayout, transportLayout, setTransportLayout } = useUIStore()
  const { token } = useAuthStore()
  const location = useLocation()

  const isGallery = location.pathname === '/gallery'
  const isTransport = location.pathname === '/transport'

  const travelRouteMatch = location.pathname.match(/^\/travel\/([^/]+)/)
  const travelId = travelRouteMatch?.[1] ?? null

  const { data: photoMeta } = useQuery({
    queryKey: ['photos', 'meta'],
    queryFn: photosApi.meta,
    enabled: isGallery && !!token,
    staleTime: 10 * 60 * 1000,
  })

  const { data: travelDetail } = useQuery({
    queryKey: ['travels', travelId],
    queryFn: () => travelsApi.get(travelId!),
    enabled: !!travelId && !!token,
    staleTime: 5 * 60 * 1000,
  })

  const title = travelId
    ? (travelDetail?.name ?? '…')
    : (Object.entries(pageTitles)
        .sort(([a], [b]) => b.length - a.length)
        .find(([path]) =>
          path === '/' ? location.pathname === '/' : location.pathname.startsWith(path)
        )?.[1] ?? 'Podróżownik')

  return (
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

      {isGallery && (
        <div style={{ display: 'flex', gap: 4 }}>
          <ToggleBtn active={galleryLayout === 'thumbnails'} onClick={() => setGalleryLayout('thumbnails')} title="Miniatury">
            <Rows3 size={15} />
          </ToggleBtn>
          <ToggleBtn active={galleryLayout === 'list'} onClick={() => setGalleryLayout('list')} title="Lista">
            <List size={15} />
          </ToggleBtn>
        </div>
      )}

      {isTransport && (
        <div style={{ display: 'flex', gap: 4 }}>
          <ToggleBtn active={transportLayout === 'grid'} onClick={() => setTransportLayout('grid')} title="Kafelki">
            <LayoutGrid size={15} />
          </ToggleBtn>
          <ToggleBtn active={transportLayout === 'table'} onClick={() => setTransportLayout('table')} title="Tabela">
            <List size={15} />
          </ToggleBtn>
        </div>
      )}
    </header>
  )
}
