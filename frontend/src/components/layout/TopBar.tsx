import { Menu } from 'lucide-react'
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

export default function TopBar() {
  const toggleSidebar = useUIStore((s) => s.toggleSidebar)
  const location = useLocation()

  const title = Object.entries(pageTitles)
    .sort(([a], [b]) => b.length - a.length)
    .find(([path]) =>
      path === '/' ? location.pathname === '/' : location.pathname.startsWith(path)
    )?.[1] ?? 'Podróżownik'

  return (
    <header className="top-bar">
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
        <button
          onClick={toggleSidebar}
          className="mobile-menu-btn"
          aria-label="Menu"
        >
          <Menu size={18} />
        </button>
        <h1 className="top-bar-title">{title}</h1>
      </div>
    </header>
  )
}
