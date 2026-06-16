import { useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard, Images, Map, Globe, Plane, CreditCard, Gift,
  Building2, Star, BarChart3, X, Trophy,
  Search, Settings, Moon, Sun, LogOut, UserPlus, AlertTriangle
} from 'lucide-react'
import { useUIStore } from '../../stores/uiStore'
import { useAuthStore } from '../../stores/authStore'
import { authApi } from '../../api/auth'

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
  const [confirmReset, setConfirmReset] = useState(false)

  const handleLogout = () => {
    logout()
    navigate('/login')
    onClose()
  }

  const handleNewAccount = async () => {
    if (!confirmReset) { setConfirmReset(true); return }
    try { await authApi.deleteAccount() } catch {}
    logout()
    navigate('/login')
    onClose()
  }

  return (
    <>
      {/* Backdrop */}
      <div
        onClick={onClose}
        style={{
          position: 'fixed', inset: 0, zIndex: 2000,
          background: 'rgba(0,0,0,0.4)', backdropFilter: 'blur(4px)',
        }}
      />

      {/* Modal */}
      <div style={{
        position: 'fixed', bottom: 80, left: 16, zIndex: 2001,
        width: 280,
        background: 'var(--bg-primary)',
        border: '1px solid var(--glass-border)',
        borderRadius: 'var(--radius-xl)',
        boxShadow: '0 20px 60px rgba(0,0,0,0.25)',
        overflow: 'hidden',
      }}>
        {/* Header */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '14px 16px 12px',
          borderBottom: '1px solid var(--glass-border)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: '0.95rem', color: 'var(--text-primary)' }}>
            <Settings size={16} strokeWidth={2} style={{ color: 'var(--color-accent)' }} />
            Ustawienia
          </div>
          <button
            onClick={onClose}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-tertiary)', display: 'flex', padding: 4, borderRadius: 6 }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Options */}
        <div style={{ padding: '8px 8px 12px', display: 'flex', flexDirection: 'column', gap: 2 }}>

          {/* Dark mode */}
          <button
            onClick={toggleDarkMode}
            style={{
              display: 'flex', alignItems: 'center', gap: 10,
              padding: '10px 12px', borderRadius: 'var(--radius-lg)',
              border: 'none', background: 'none', cursor: 'pointer',
              color: 'var(--text-primary)', fontSize: '0.875rem', fontWeight: 500,
              width: '100%', textAlign: 'left',
              transition: 'background 0.15s',
            }}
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

          {/* Logout */}
          <button
            onClick={handleLogout}
            style={{
              display: 'flex', alignItems: 'center', gap: 10,
              padding: '10px 12px', borderRadius: 'var(--radius-lg)',
              border: 'none', background: 'none', cursor: 'pointer',
              color: 'var(--color-danger)', fontSize: '0.875rem', fontWeight: 500,
              width: '100%', textAlign: 'left',
              transition: 'background 0.15s',
            }}
            onMouseEnter={e => (e.currentTarget.style.background = 'rgba(239,68,68,0.07)')}
            onMouseLeave={e => (e.currentTarget.style.background = 'none')}
          >
            <LogOut size={18} strokeWidth={1.8} />
            <span>Wyloguj</span>
          </button>

          <div style={{ height: 1, background: 'var(--glass-border)', margin: '4px 8px' }} />

          {/* New account */}
          {confirmReset ? (
            <div style={{ padding: '8px 12px' }}>
              <p style={{ fontSize: '0.75rem', color: 'var(--color-danger)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4, marginBottom: 8 }}>
                <AlertTriangle size={12} /> Konto zostanie usunięte!
              </p>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  onClick={handleNewAccount}
                  style={{ flex: 1, padding: '0.4rem', borderRadius: 'var(--radius-md)', background: 'var(--color-danger)', border: 'none', color: 'white', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer' }}
                >
                  Potwierdź
                </button>
                <button
                  onClick={() => setConfirmReset(false)}
                  style={{ flex: 1, padding: '0.4rem', borderRadius: 'var(--radius-md)', background: 'var(--glass-bg-medium)', border: '1px solid var(--glass-border)', color: 'var(--text-secondary)', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer' }}
                >
                  Anuluj
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={handleNewAccount}
              style={{
                display: 'flex', alignItems: 'center', gap: 10,
                padding: '10px 12px', borderRadius: 'var(--radius-lg)',
                border: 'none', background: 'none', cursor: 'pointer',
                color: 'var(--text-secondary)', fontSize: '0.875rem', fontWeight: 500,
                width: '100%', textAlign: 'left',
                transition: 'background 0.15s',
              }}
              onMouseEnter={e => (e.currentTarget.style.background = 'var(--glass-bg-light)')}
              onMouseLeave={e => (e.currentTarget.style.background = 'none')}
            >
              <UserPlus size={18} strokeWidth={1.8} />
              <span>Utwórz nowe konto</span>
            </button>
          )}
        </div>
      </div>
    </>
  )
}

export default function Sidebar() {
  const { sidebarOpen, setSidebarOpen } = useUIStore()
  const [searchQuery, setSearchQuery] = useState('')
  const [settingsOpen, setSettingsOpen] = useState(false)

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
          <button
            onClick={() => setSidebarOpen(false)}
            className="sidebar-toggle"
            aria-label="Zamknij menu"
          >
            <X size={16} />
          </button>
        </div>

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
              onClick={() => window.innerWidth < 1024 && setSidebarOpen(false)}
            >
              <Icon size={18} strokeWidth={1.8} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        {/* Footer — single settings button */}
        <div className="sidebar-footer">
          <button
            onClick={() => setSettingsOpen(o => !o)}
            className={`nav-item${settingsOpen ? ' active' : ''}`}
            style={{ width: '100%', border: 'none', cursor: 'pointer', textAlign: 'left' }}
          >
            <Settings size={18} strokeWidth={1.8} />
            <span>Ustawienia</span>
          </button>
        </div>
      </aside>

      {settingsOpen && <SettingsModal onClose={() => setSettingsOpen(false)} />}
    </>
  )
}
