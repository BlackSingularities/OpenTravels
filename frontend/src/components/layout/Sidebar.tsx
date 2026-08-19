import { useState, useEffect } from 'react'
import { NavLink, useNavigate, Link, useLocation } from 'react-router-dom'
import { useUIStore } from '../../stores/uiStore'
import { useAuthStore } from '../../stores/authStore'
import { MAP_PROVIDERS, type MapProviderKey } from '../../config/mapProviders'
import { useSubscription } from '../premium/PremiumGate'
import type { FeatureKey } from '../../api/subscription'
import BrandLogo from '../brand/BrandLogo'
import AppIcon, { type AppIconName } from '../icons/AppIcon'

const navItems: { to: string; icon: AppIconName; label: string; end?: boolean; feature?: FeatureKey }[] = [
  { to: '/dashboard', icon: 'dashboard', label: 'Dashboard', end: true },
  { to: '/gallery', icon: 'gallery', label: 'Galeria' },
  { to: '/map', icon: 'map', label: 'Mapa' },
  { to: '/transport', icon: 'plane', label: 'Transport' },
  { to: '/accommodations', icon: 'hotel', label: 'Noclegi' },
  { to: '/attractions', icon: 'attraction', label: 'Aktywności i zakupy' },
  { to: '/expenses', icon: 'expense', label: 'Wydatki' },
  { to: '/countries', icon: 'countries', label: 'Kraje' },
  { to: '/planner', icon: 'planner', label: 'Generator planów', feature: 'planner' },
]

function SettingsModal({ onClose }: { onClose: () => void }) {
  const { darkMode, toggleDarkMode, mapProvider, setMapProvider } = useUIStore()
  const { logout } = useAuthStore()
  const navigate = useNavigate()

  const handleLogout = () => {
    logout()
    navigate('/')
    onClose()
  }

  return (
    <>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 2000, background: 'rgba(0,0,0,0.4)', backdropFilter: 'blur(4px)' }} />
      <div style={{
        position: 'fixed', bottom: 80, left: 16, zIndex: 2001, width: 280,
        background: 'var(--bg-primary)', border: '1px solid var(--glass-border)',
        borderRadius: 'var(--radius-xl)', boxShadow: '0 20px 60px rgba(0,0,0,0.25)', overflow: 'hidden',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px 12px', borderBottom: '1px solid var(--glass-border)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: '0.95rem', color: 'var(--text-primary)' }}>
            <AppIcon name="settings" size={16} style={{ color: 'var(--accent-primary)' }} />
            Ustawienia
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-tertiary)', display: 'flex', padding: 4, borderRadius: 6 }}>
            <AppIcon name="close" size={16} />
          </button>
        </div>
        <div style={{ padding: '8px 8px 12px', display: 'flex', flexDirection: 'column', gap: 2 }}>
          <button
            onClick={toggleDarkMode}
            style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 'var(--radius-lg)', border: 'none', background: 'none', cursor: 'pointer', color: 'var(--text-primary)', fontSize: '0.875rem', fontWeight: 500, width: '100%', textAlign: 'left' }}
            onMouseEnter={e => (e.currentTarget.style.background = 'var(--glass-bg-light)')}
            onMouseLeave={e => (e.currentTarget.style.background = 'none')}
          >
            <AppIcon name={darkMode ? 'sun' : 'moon'} size={18} style={{ color: darkMode ? '#f59e0b' : 'var(--accent-primary)' }} />
            <span>{darkMode ? 'Jasny motyw' : 'Ciemny motyw'}</span>
          </button>
          <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--text-primary)', fontSize: '0.875rem', fontWeight: 600 }}>
              <AppIcon name="map" size={18} style={{ color: 'var(--accent-primary)' }} />
              Dostawca map
            </label>
            <select
              value={mapProvider}
              onChange={e => setMapProvider(e.target.value as MapProviderKey)}
              style={{
                width: '100%',
                padding: '9px 10px',
                borderRadius: 'var(--radius-lg)',
                border: '1px solid var(--glass-border)',
                background: 'var(--bg-secondary)',
                color: 'var(--text-primary)',
                fontSize: '0.875rem',
                outline: 'none',
              }}
            >
              {Object.entries(MAP_PROVIDERS).map(([key, provider]) => (
                <option key={key} value={key}>{provider.name}</option>
              ))}
            </select>
          </div>
          <div style={{ height: 1, background: 'var(--glass-border)', margin: '4px 8px' }} />
          <button
            onClick={handleLogout}
            style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 'var(--radius-lg)', border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-danger)', fontSize: '0.875rem', fontWeight: 500, width: '100%', textAlign: 'left' }}
            onMouseEnter={e => (e.currentTarget.style.background = 'rgba(239,68,68,0.07)')}
            onMouseLeave={e => (e.currentTarget.style.background = 'none')}
          >
            <AppIcon name="logout" size={18} />
            <span>Wyloguj</span>
          </button>
        </div>
      </div>
    </>
  )
}

export default function Sidebar() {
  const { sidebarOpen, setSidebarOpen } = useUIStore()
  const { isAdmin, isDemo } = useAuthStore()
  const [searchQuery, setSearchQuery] = useState('')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const { data: subscription } = useSubscription()
  const location = useLocation()
  const statsOpen = location.pathname.startsWith('/statistics')
  const toolsRoutes = ['/admin', '/editor']
  const toolsOnRoute = toolsRoutes.some(r => location.pathname.startsWith(r))
  const [toolsExpanded, setToolsExpanded] = useState(toolsOnRoute)

  useEffect(() => {
    if (toolsOnRoute) setToolsExpanded(true)
  }, [toolsOnRoute])

  const closeOnMobile = () => window.innerWidth < 1024 && setSidebarOpen(false)

  return (
    <>
      <aside className={`sidebar${sidebarOpen ? ' open' : ''}`}>
        {/* Header */}
        <div className="sidebar-header">
          <BrandLogo to="/" subtitle="ATLAS PODRÓŻY" />
        </div>

        {/* Demo banner */}
        {isDemo && (
          <div style={{
            margin: '0 8px 4px', padding: '10px 12px', borderRadius: 'var(--radius-lg)',
            background: 'linear-gradient(135deg, rgba(224,138,87,0.18), rgba(215,104,61,0.10))',
            border: '1px solid rgba(224,138,87,0.3)', fontSize: '0.75rem',
            color: 'var(--text-secondary)', lineHeight: 1.4,
          }}>
            <div style={{ fontWeight: 700, color: 'var(--text-primary)', marginBottom: 2 }}>Tryb demonstracyjny</div>
            Przeglądasz przykładowe dane. Zarejestruj się, aby dodawać własne podróże.
          </div>
        )}

        {/* Search */}
        <div className="search-container">
          <AppIcon name="search" size={14} className="search-icon" />
          <input
            type="search"
            name="sidebar-travel-search"
            role="searchbox"
            aria-label="Szukaj podróży"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            data-1p-ignore="true"
            data-lpignore="true"
            placeholder="Szukaj podróży..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
          />
        </div>

        {/* Navigation */}
        <nav className="sidebar-nav">
          {navItems.map(({ to, icon, label, end, feature }) => {
            const locked = feature ? !subscription?.features?.[feature] : false
            return (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
              onClick={closeOnMobile}
            >
              <AppIcon name={icon} size={18} />
              <span>{label}</span>
              {locked && <span title="Premium"><AppIcon name="lock" size={13} className="nav-premium-lock" /></span>}
            </NavLink>
          )})}
          <div className={`nav-group${statsOpen ? ' open' : ''}`}>
            <NavLink
              to="/statistics"
              className={({ isActive }) => `nav-item nav-group-trigger${statsOpen || isActive ? ' active' : ''}`}
              onClick={closeOnMobile}
            >
              <AppIcon name="statistics" size={18} />
              <span>Statystyki</span>
              {!subscription?.features?.statistics && <span title="Wymaga konta"><AppIcon name="lock" size={13} className="nav-premium-lock" /></span>}
              <AppIcon name="chevron-down" size={14} className="nav-group-chevron" />
            </NavLink>
            <div className="nav-subitems">
              <div>
                <NavLink
                  to="/statistics"
                  end
                  className={({ isActive }) => `nav-subitem${isActive ? ' active' : ''}`}
                  onClick={closeOnMobile}
                >
                  <AppIcon name="statistics" size={15} />
                  <span>Ogólne</span>
                </NavLink>
                <NavLink
                  to="/statistics/transport"
                  className={({ isActive }) => `nav-subitem${isActive ? ' active' : ''}`}
                  onClick={closeOnMobile}
                >
                  <AppIcon name="distance" size={15} />
                  <span>Transport</span>
                </NavLink>
              </div>
            </div>
          </div>
        </nav>

        {/* Footer */}
        <div className="sidebar-footer">
          {isDemo ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <Link
                to="/register"
                onClick={closeOnMobile}
                style={{
                  display: 'flex', alignItems: 'center', gap: 10,
                  padding: '10px 12px', borderRadius: 'var(--radius-lg)',
                  background: 'linear-gradient(135deg, #d76f3f, #e69a67)',
                  color: 'white', fontWeight: 600, fontSize: '0.875rem',
                  textDecoration: 'none',
                }}
              >
                <AppIcon name="user-plus" size={18} />
                <span>Zarejestruj się</span>
              </Link>
              <Link
                to="/login"
                onClick={closeOnMobile}
                className="nav-item"
                style={{ textDecoration: 'none' }}
              >
                <AppIcon name="login" size={18} />
                <span>Zaloguj się</span>
              </Link>
              <button
                onClick={() => setSettingsOpen(o => !o)}
                className={`nav-item${settingsOpen ? ' active' : ''}`}
                style={{ width: '100%', border: 'none', cursor: 'pointer', textAlign: 'left' }}
              >
                <AppIcon name="settings" size={18} />
                <span>Ustawienia</span>
              </button>
              <Link to="/account" onClick={closeOnMobile} className="nav-item" style={{ textDecoration: 'none' }}>
                <AppIcon name="crown" size={18} />
                <span>Plany Premium</span>
                <span className="nav-plan-pill">DEMO</span>
              </Link>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div className={`nav-group${toolsExpanded ? ' open' : ''}`}>
                <button
                  onClick={() => setToolsExpanded(v => !v)}
                  className={`nav-item nav-group-trigger${toolsOnRoute ? ' active' : ''}`}
                  style={{ width: '100%', border: 'none', cursor: 'pointer', textAlign: 'left' }}
                >
                  <AppIcon name="folder" size={18} />
                  <span>Narzędzia</span>
                  <AppIcon name="chevron-down" size={14} className="nav-group-chevron" />
                </button>
                <div className="nav-subitems">
                  <div>
                    {isAdmin && (
                      <NavLink
                        to="/admin"
                        className={({ isActive }) => `nav-subitem${isActive ? ' active' : ''}`}
                        onClick={closeOnMobile}
                      >
                        <AppIcon name="shield" size={15} />
                        <span>Admin</span>
                      </NavLink>
                    )}
                    <NavLink
                      to="/editor"
                      end
                      className={({ isActive }) => `nav-subitem${isActive ? ' active' : ''}`}
                      onClick={closeOnMobile}
                    >
                      <AppIcon name="folder" size={15} />
                      <span>Edytor</span>
                    </NavLink>
                    <NavLink
                      to="/editor/ai"
                      className={({ isActive }) => `nav-subitem${isActive ? ' active' : ''}`}
                      onClick={closeOnMobile}
                    >
                      <AppIcon name="ai" size={15} />
                      <span>Edytor AI</span>
                      {!subscription?.features?.ai_editor && <span title="Premium"><AppIcon name="lock" size={13} className="nav-premium-lock" /></span>}
                    </NavLink>
                    <NavLink
                      to="/editor/bulk"
                      className={({ isActive }) => `nav-subitem${isActive ? ' active' : ''}`}
                      onClick={closeOnMobile}
                    >
                      <AppIcon name="folder" size={15} />
                      <span>Edytor zbiorczy</span>
                      {!subscription?.features?.bulk_editor && <span title="Premium"><AppIcon name="lock" size={13} className="nav-premium-lock" /></span>}
                    </NavLink>
                    <NavLink
                      to="/editor/photos"
                      className={({ isActive }) => `nav-subitem${isActive ? ' active' : ''}`}
                      onClick={closeOnMobile}
                    >
                      <AppIcon name="photo" size={15} />
                      <span>Edytor zdjęć</span>
                      {!subscription?.features?.bulk_editor && <span title="Premium"><AppIcon name="lock" size={13} className="nav-premium-lock" /></span>}
                    </NavLink>
                  </div>
                </div>
              </div>
              <button
                onClick={() => setSettingsOpen(o => !o)}
                className={`nav-item${settingsOpen ? ' active' : ''}`}
                style={{ width: '100%', border: 'none', cursor: 'pointer', textAlign: 'left' }}
              >
                <AppIcon name="settings" size={18} />
                <span>Ustawienia</span>
              </button>
              <Link to="/account" onClick={closeOnMobile} className="nav-item" style={{ textDecoration: 'none' }}>
                <AppIcon name="crown" size={18} />
                <span>Plan i limit AI</span>
                <span className="nav-plan-pill">{subscription?.isAdmin ? 'ADMIN' : subscription?.isPremium ? 'PREMIUM' : 'FREE'}</span>
              </Link>
            </div>
          )}
        </div>
      </aside>

      {settingsOpen && <SettingsModal onClose={() => setSettingsOpen(false)} />}
    </>
  )
}
