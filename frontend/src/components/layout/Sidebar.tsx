import { useState, useEffect } from 'react'
import { NavLink, useNavigate, Link, useLocation } from 'react-router-dom'
import {
  LayoutDashboard, Images, Map, Globe, Plane, CreditCard,
  Building2, Star, BarChart3, Trophy, X, ChevronDown,
  Search, Settings, Moon, Sun, LogOut, Shield, UserPlus, LogIn, FolderEdit, Bot, Wand2, LockKeyhole, Crown
} from 'lucide-react'
import { useUIStore } from '../../stores/uiStore'
import { useAuthStore } from '../../stores/authStore'
import { MAP_PROVIDERS, type MapProviderKey } from '../../config/mapProviders'
import { useSubscription } from '../premium/PremiumGate'
import type { FeatureKey } from '../../api/subscription'
import BrandLogo from '../brand/BrandLogo'

const navItems: { to: string; icon: typeof LayoutDashboard; label: string; end?: boolean; feature?: FeatureKey }[] = [
  { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard', end: true },
  { to: '/gallery', icon: Images, label: 'Galeria' },
  { to: '/map', icon: Map, label: 'Mapa' },
  { to: '/transport', icon: Plane, label: 'Transport' },
  { to: '/accommodations', icon: Building2, label: 'Noclegi' },
  { to: '/attractions', icon: Star, label: 'Aktywności i zakupy' },
  { to: '/expenses', icon: CreditCard, label: 'Wydatki' },
  { to: '/countries', icon: Globe, label: 'Kraje' },
  { to: '/planner', icon: Wand2, label: 'Generator planów', feature: 'planner' },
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
            <Settings size={16} strokeWidth={2} style={{ color: 'var(--color-accent)' }} />
            Ustawienia
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-tertiary)', display: 'flex', padding: 4, borderRadius: 6 }}>
            <X size={16} />
          </button>
        </div>
        <div style={{ padding: '8px 8px 12px', display: 'flex', flexDirection: 'column', gap: 2 }}>
          <button
            onClick={toggleDarkMode}
            style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 'var(--radius-lg)', border: 'none', background: 'none', cursor: 'pointer', color: 'var(--text-primary)', fontSize: '0.875rem', fontWeight: 500, width: '100%', textAlign: 'left' }}
            onMouseEnter={e => (e.currentTarget.style.background = 'var(--glass-bg-light)')}
            onMouseLeave={e => (e.currentTarget.style.background = 'none')}
          >
            {darkMode ? <Sun size={18} strokeWidth={1.8} style={{ color: '#f59e0b' }} /> : <Moon size={18} strokeWidth={1.8} style={{ color: '#6366f1' }} />}
            <span>{darkMode ? 'Jasny motyw' : 'Ciemny motyw'}</span>
          </button>
          <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--text-primary)', fontSize: '0.875rem', fontWeight: 600 }}>
              <Map size={18} strokeWidth={1.8} style={{ color: 'var(--color-accent)' }} />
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
            <LogOut size={18} strokeWidth={1.8} />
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
          <BrandLogo to="/" inverted subtitle="ATLAS PODRÓŻY" />
        </div>

        {/* Demo banner */}
        {isDemo && (
          <div style={{
            margin: '0 8px 4px', padding: '10px 12px', borderRadius: 'var(--radius-lg)',
            background: 'linear-gradient(135deg, rgba(99,102,241,0.18), rgba(139,92,246,0.18))',
            border: '1px solid rgba(99,102,241,0.3)', fontSize: '0.75rem',
            color: 'var(--text-secondary)', lineHeight: 1.4,
          }}>
            <div style={{ fontWeight: 700, color: 'var(--text-primary)', marginBottom: 2 }}>Tryb demonstracyjny</div>
            Przeglądasz przykładowe dane. Zarejestruj się, aby dodawać własne podróże.
          </div>
        )}

        {/* Search */}
        <div className="search-container">
          <Search size={14} className="search-icon" />
          <input
            type="text"
            placeholder="Szukaj podróży..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
          />
        </div>

        {/* Navigation */}
        <nav className="sidebar-nav">
          {navItems.map(({ to, icon: Icon, label, end, feature }) => {
            const locked = feature ? !subscription?.features?.[feature] : false
            return (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
              onClick={closeOnMobile}
            >
              <Icon size={18} strokeWidth={1.8} />
              <span>{label}</span>
              {locked && <span title="Premium"><LockKeyhole className="nav-premium-lock" /></span>}
            </NavLink>
          )})}
          <div className={`nav-group${statsOpen ? ' open' : ''}`}>
            <NavLink
              to="/statistics"
              className={({ isActive }) => `nav-item nav-group-trigger${statsOpen || isActive ? ' active' : ''}`}
              onClick={closeOnMobile}
            >
              <BarChart3 size={18} strokeWidth={1.8} />
              <span>Statystyki</span>
              {!subscription?.features?.statistics && <span title="Wymaga konta"><LockKeyhole className="nav-premium-lock" /></span>}
              <ChevronDown size={14} className="nav-group-chevron" />
            </NavLink>
            <div className="nav-subitems">
              <div>
                <NavLink
                  to="/statistics"
                  end
                  className={({ isActive }) => `nav-subitem${isActive ? ' active' : ''}`}
                  onClick={closeOnMobile}
                >
                  <BarChart3 size={15} strokeWidth={1.8} />
                  <span>Ogólne</span>
                </NavLink>
                <NavLink
                  to="/statistics/transport"
                  className={({ isActive }) => `nav-subitem${isActive ? ' active' : ''}`}
                  onClick={closeOnMobile}
                >
                  <Trophy size={15} strokeWidth={1.8} />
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
                  background: 'linear-gradient(135deg, #6366f1, #8b5cf6)',
                  color: 'white', fontWeight: 600, fontSize: '0.875rem',
                  textDecoration: 'none',
                }}
              >
                <UserPlus size={18} strokeWidth={1.8} />
                <span>Zarejestruj się</span>
              </Link>
              <Link
                to="/login"
                onClick={closeOnMobile}
                className="nav-item"
                style={{ textDecoration: 'none' }}
              >
                <LogIn size={18} strokeWidth={1.8} />
                <span>Zaloguj się</span>
              </Link>
              <button
                onClick={() => setSettingsOpen(o => !o)}
                className={`nav-item${settingsOpen ? ' active' : ''}`}
                style={{ width: '100%', border: 'none', cursor: 'pointer', textAlign: 'left' }}
              >
                <Settings size={18} strokeWidth={1.8} />
                <span>Ustawienia</span>
              </button>
              <Link to="/account" onClick={closeOnMobile} className="nav-item" style={{ textDecoration: 'none' }}>
                <Crown size={18} />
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
                  <FolderEdit size={18} strokeWidth={1.8} />
                  <span>Narzędzia</span>
                  <ChevronDown size={14} className="nav-group-chevron" />
                </button>
                <div className="nav-subitems">
                  <div>
                    {isAdmin && (
                      <NavLink
                        to="/admin"
                        className={({ isActive }) => `nav-subitem${isActive ? ' active' : ''}`}
                        onClick={closeOnMobile}
                      >
                        <Shield size={15} strokeWidth={1.8} />
                        <span>Admin</span>
                      </NavLink>
                    )}
                    <NavLink
                      to="/editor"
                      end
                      className={({ isActive }) => `nav-subitem${isActive ? ' active' : ''}`}
                      onClick={closeOnMobile}
                    >
                      <FolderEdit size={15} strokeWidth={1.8} />
                      <span>Edytor</span>
                    </NavLink>
                    <NavLink
                      to="/editor/ai"
                      className={({ isActive }) => `nav-subitem${isActive ? ' active' : ''}`}
                      onClick={closeOnMobile}
                    >
                      <Bot size={15} strokeWidth={1.8} />
                      <span>Edytor AI</span>
                      {!subscription?.features?.ai_editor && <span title="Premium"><LockKeyhole className="nav-premium-lock" /></span>}
                    </NavLink>
                    <NavLink
                      to="/editor/bulk"
                      className={({ isActive }) => `nav-subitem${isActive ? ' active' : ''}`}
                      onClick={closeOnMobile}
                    >
                      <FolderEdit size={15} strokeWidth={1.8} />
                      <span>Edytor zbiorczy</span>
                      {!subscription?.features?.bulk_editor && <span title="Premium"><LockKeyhole className="nav-premium-lock" /></span>}
                    </NavLink>
                  </div>
                </div>
              </div>
              <button
                onClick={() => setSettingsOpen(o => !o)}
                className={`nav-item${settingsOpen ? ' active' : ''}`}
                style={{ width: '100%', border: 'none', cursor: 'pointer', textAlign: 'left' }}
              >
                <Settings size={18} strokeWidth={1.8} />
                <span>Ustawienia</span>
              </button>
              <Link to="/account" onClick={closeOnMobile} className="nav-item" style={{ textDecoration: 'none' }}>
                <Crown size={18} />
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
