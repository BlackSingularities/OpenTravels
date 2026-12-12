import { useLocation } from 'react-router-dom'
import { useUIStore } from '../../stores/uiStore'
import Sidebar from './Sidebar'
import TopBar from './TopBar'
import Lightbox from '../ui/Lightbox'
import ErrorBoundary from '../ui/ErrorBoundary'
import EntityModalHost from '../entities/EntityModalHost'
import AppIcon from '../icons/AppIcon'
import { t } from '../../i18n'

const FULLWIDTH_ROUTES = ['/map']
// Exact match only — the fixed-height "wizard panel" layout (internal
// scrolling per pane, no page scroll) is specific to EditorIndexPage itself.
// /editor/bulk, /editor/photos and /editor/ai are independent full pages
// under the same URL prefix and need normal page scrolling like any other route.
const PANEL_ROUTES = ['/editor']

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { sidebarOpen, setSidebarOpen } = useUIStore()
  const lightboxKey = useUIStore(st => st.lightboxPhotoId) ?? 'closed'
  const location = useLocation()
  const isFullWidth = FULLWIDTH_ROUTES.includes(location.pathname)
  const isPanel = PANEL_ROUTES.includes(location.pathname)

  return (
    <div className={`app-layout${sidebarOpen ? '' : ` ${t('sidebar-collapsed')}`}`}>
      <div className="sidebar-overlay" onClick={() => setSidebarOpen(false)} aria-hidden="true" />

      <Sidebar />

      <div className="main-area">
        {!isFullWidth && <TopBar />}
        {isFullWidth && (
          <button type="button" className="map-menu-btn" onClick={() => setSidebarOpen(true)} aria-label={t('Pokaż menu')}>
            <AppIcon name="menu" size={18} />
          </button>
        )}
        <main className={isFullWidth ? 'main-content main-content-map' : isPanel ? 'main-content main-content-panel' : 'main-content'}>
          {children}
        </main>
      </div>

      <EntityModalHost />
      {/* A preview that fails to render must not take the whole page down —
          the boundary resets for every photo opened. */}
      <ErrorBoundary key={lightboxKey} fallback={<LightboxFallback />}>
        <Lightbox />
      </ErrorBoundary>
    </div>
  )
}


function LightboxFallback() {
  const { lightboxPhotoId, closeLightbox } = useUIStore()
  if (!lightboxPhotoId) return null
  return (
    <div className="photo-lightbox" onClick={closeLightbox}>
      <div className="photo-lightbox-fallback" onClick={e => e.stopPropagation()}>
        <strong>{t('Nie udało się otworzyć podglądu')}</strong>
        <span>{t('Spróbuj ponownie albo otwórz inne zdjęcie.')}</span>
        <button type="button" className="btn-secondary" onClick={closeLightbox}>{t('Zamknij')}</button>
      </div>
    </div>
  )
}
