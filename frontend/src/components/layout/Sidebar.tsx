import { useState } from 'react'
import { NavLink, useNavigate, Link } from 'react-router-dom'
import {
  LayoutDashboard, Images, Map, Globe, Plane, CreditCard, Gift,
  Building2, Star, BarChart3, X, Trophy,
  Search, Settings, Moon, Sun, LogOut, Shield, UserPlus, LogIn
} from 'lucide-react'
import { useUIStore } from '../../stores/uiStore'
import { useAuthStore } from '../../stores/authStore'

const navItems = [
  { to: '/', icon: LayoutDashboard, label: 'Dashboard', end: true },
  { to: '/gallery', icon: Images, label: 'Galeria' },
  { to: '/map', icon: Map, label: 'Mapa 2D' },
  { to: '/map3d', icon: Globe, label: 'Mapa 3D' },
  { to: '/transport', icon: Plane, label: 'Transport' },
  { to: '/accommodations', icon: Building2, label: 'Noclegi' },
  { to: '/attractions', icon: Star, label: 'Atrakcje' },
  { to: '/souvenirs', icon: Gift, label: 'Pamiątki' },
  { to: '/expenses', icon: CreditCard, label: 'Wydatki' },
  { to: '/countries', icon: Globe, label: 'Kraje' },
  { to: '/statistics', icon: BarChart3, label: 'Statystyki' },
  { to: '/statistics/airports', icon: Trophy, label: 'Lotniska' },
]

function SettingsModal({ onClose }: { onClose: () => void }) {
  const { darkMode, toggleDarkMode } = useUIStore()
  const { logout } = useAuthStore()
  const navigate = useNavigate()

  const handleLogout = () => {
    logout()
    navigate('/')
    onClose()
  }

  return (
    <>
      <div
        onClick={onClose}
        style={{
          position: 'fixed', inset: 0, zIndex: 2000,
          background: 'rgba(0,0,0,0.4)', backdropFilter: 'blur(4px)',
        }}
      />
      <div style={{
        position: 'fixed', bottom: 80, left: 16, zIndex: 2001,
        width: 280,
        background: 'var(--bg-primary)',
        border: '1px solid var(--glass-border)',
        borderRadius: 'var(--radius-xl)',
        boxShadow: '0 20px 60px rgba(0,0,0,0.25)',
        overflow: 'hidden',
      }}>
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '14px 16px 12px',
          borderBottom: '1px solid var(--glass-border)',
        }}>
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
            style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 'var(--radius-lg)', border: 'none', background: 'none', cursor: 'pointer', color: 'var(--text-primary)', fontSize: '0.875rem', fontWeight: 500, width: '100%', textAlign: 'left', transition: 'background 0.15s' }}
            onMouseEnter={e => (e.currentTarget.style.background = 'var(--glass-bg-light)')}
            onMouseLeave={e => (e.currentTarget.style.background = 'none')}
          >
            {darkMode
              ? <Sun size={18} strokeWidth={1.8} style={{ color: '#f59e0b' }} />
              : <Moon size={18} strokeWidth={1.8} style={{ color: '#6366f1' }} />
            }
            <span>{darkMode ? 'Jasny motyw' : 'Ciemny motyw'}</span>
          </button>

          <div style={{ height: 1, background: 'var(--glass-border)', margin: '4px 8px' }} />

          <button
            onClick={handleLogout}
            style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 'var(--radius-lg)', border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-danger)', fontSize: '0.875rem', fontWeight: 500, width: '100%', textAlign: 'left', transition: 'background 0.15s' }}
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

  const closeOnMobile = () => window.innerWidth < 1024 && setSidebarOpen(false)

  return (
    <>
      <aside className={`sidebar${sidebarOpen ? ' open' : ''}`}>
        {/* Header */}
        <div className="sidebar-header">
          <div className="sidebar-logo">
            <div className="sidebar-logo-icon">✈️</div>
            <div>
              <div className="sidebar-logo-text">Podróżownik</div>
              <div className="sidebar-logo-version">v2.0</div>
            </div>
          </div>
          <button onClick={() => setSidebarOpen(false)} className="sidebar-toggle" aria-label="Zamknij menu">
            <X size={16} />
          </button>
        </div>

        {/* Demo banner */}
        {isDemo && (
          <div style={{
            margin: '0 8px 4px',
            padding: '10px 12px',
            borderRadius: 'var(--radius-lg)',
            background: 'linear-gradient(135deg, rgba(99,102,241,0.18), rgba(139,92,246,0.18))',
            border: '1px solid rgba(99,102,241,0.3)',
            fontSize: '0.75rem',
            color: 'var(--text-secondary)',
            lineHeight: 1.4,
          }}>
            <div style={{ fontWeight: 700, color: 'var(--text-primary)', marginBottom: 2 }}>🎯 Tryb demonstracyjny</div>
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
          {navItems.map(({ to, icon: Icon, label, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
              onClick={closeOnMobile}
            >
              <Icon size={18} strokeWidth={1.8} />
              <span>{label}</span>
            </NavLink>
          ))}
          {isAdmin && (
            <NavLink
              to="/admin"
              className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
              onClick={closeOnMobile}
            >
              <Shield size={18} strokeWidth={1.8} />
              <span>Admin</span>
            </NavLink>
          )}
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
                  textDecoration: 'none', transition: 'opacity 0.15s',
                }}
              >
                <UserPlus size={18} strokeWidth={1.8} />
                <span>Zarejestruj się</span>
              </Link>
              <Link
                to="/login"
                onClick={closeOnMobile}
                style={{
                  display: 'flex', alignItems: 'center', gap: 10,
                  padding: '10px 12px', borderRadius: 'var(--radius-lg)',
                  color: 'var(--text-secondary)', fontWeight: 500, fontSize: '0.875rem',
                  textDecoration: 'none', transition: 'background 0.15s',
                }}
                onMouseEnter={e => (e.currentTarget.style.background = 'var(--glass-bg-light)')}
                onMouseLeave={e => (e.currentTarget.style.background = 'none')}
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
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {isAdmin && (
                <NavLink
                  to="/admin"
                  className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
                  onClick={closeOnMobile}
                  style={{ display: 'none' }}
                >
                  <Shield size={18} strokeWidth={1.8} />
                  <span>Admin</span>
                </NavLink>
              )}
              <button
                onClick={() => setSettingsOpen(o => !o)}
                className={`nav-item${settingsOpen ? ' active' : ''}`}
                style={{ width: '100%', border: 'none', cursor: 'pointer', textAlign: 'left' }}
              >
                <Settings size={18} strokeWidth={1.8} />
                <span>Ustawienia</span>
              </button>
            </div>
          )}
        </div>
      </aside>

      {settingsOpen && <SettingsModal onClose={() => setSettingsOpen(false)} />}
    </>
  )
}
