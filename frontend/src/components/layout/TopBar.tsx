import { Menu, LayoutGrid, Rows3, List } from 'lucide-react'
import { useUIStore } from '../../stores/uiStore'
import { useLocation } from 'react-router-dom'

const pageTitles: Record<string, string> = {
  '/admin': 'Panel administratora',
  '/': 'Dashboard',
  '/gallery': 'Galeria',
  '/map': 'Mapa świata',
  '/transport': 'Transport',
  '/accommodations': 'Noclegi',
  '/attractions': 'Atrakcje',
  '/souvenirs': 'Pamiątki',
  '/expenses': 'Wydatki',
  '/countries': 'Kraje',
  '/statistics/airports': 'Statystyki lotnisk',
  '/statistics': 'Statystyki',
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
  const { toggleSidebar, galleryLayout, setGalleryLayout, transportLayout, setTransportLayout } = useUIStore()
  const location = useLocation()

  const title = Object.entries(pageTitles)
    .sort(([a], [b]) => b.length - a.length)
    .find(([path]) =>
      path === '/' ? location.pathname === '/' : location.pathname.startsWith(path)
    )?.[1] ?? 'Podróżownik'

  const isGallery = location.pathname === '/gallery'
  const isTransport = location.pathname === '/transport'

  return (
    <header className="top-bar">
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
        <button onClick={toggleSidebar} className="mobile-menu-btn" aria-label="Menu">
          <Menu size={18} />
        </button>
        <h1 className="top-bar-title">{title}</h1>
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
