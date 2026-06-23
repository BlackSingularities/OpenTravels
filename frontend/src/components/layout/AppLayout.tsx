import { useLocation } from 'react-router-dom'
import { useUIStore } from '../../stores/uiStore'
import Sidebar from './Sidebar'
import TopBar from './TopBar'
import Lightbox from '../ui/Lightbox'

const FULLWIDTH_ROUTES = ['/map']
const PANEL_ROUTES = ['/editor', '/editor/ai']

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { sidebarOpen, setSidebarOpen } = useUIStore()
  const location = useLocation()
  const isFullWidth = FULLWIDTH_ROUTES.includes(location.pathname)
  const isPanel = PANEL_ROUTES.some(r => location.pathname === r || location.pathname.startsWith(r + '/'))

  return (
    <div className={`app-layout${sidebarOpen ? '' : ' sidebar-collapsed'}`}>
      {sidebarOpen && (
        <div
          className="sidebar-overlay lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <Sidebar />

      <div className="main-area">
        {!isFullWidth && <TopBar />}
        <main className={isFullWidth ? 'main-content main-content-map' : isPanel ? 'main-content main-content-panel' : 'main-content'}>
          {children}
        </main>
      </div>

      <Lightbox />
    </div>
  )
}
