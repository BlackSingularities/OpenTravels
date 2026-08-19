import { useLocation } from 'react-router-dom'
import { useUIStore } from '../../stores/uiStore'
import Sidebar from './Sidebar'
import TopBar from './TopBar'
import Lightbox from '../ui/Lightbox'

const FULLWIDTH_ROUTES = ['/map']
// Exact match only — the fixed-height "wizard panel" layout (internal
// scrolling per pane, no page scroll) is specific to EditorIndexPage itself.
// /editor/bulk, /editor/photos and /editor/ai are independent full pages
// under the same URL prefix and need normal page scrolling like any other route.
const PANEL_ROUTES = ['/editor']

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { sidebarOpen, setSidebarOpen } = useUIStore()
  const location = useLocation()
  const isFullWidth = FULLWIDTH_ROUTES.includes(location.pathname)
  const isPanel = PANEL_ROUTES.includes(location.pathname)

  return (
    <div className={`app-layout${sidebarOpen ? '' : ' sidebar-collapsed'}`}>
      {sidebarOpen && (
        <div
          className="sidebar-overlay"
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
