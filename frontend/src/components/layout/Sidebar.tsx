import { useState, useEffect, useMemo, useRef, useDeferredValue } from 'react'
import { NavLink, useNavigate, Link, useLocation } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useUIStore } from '../../stores/uiStore'
import { useAuthStore } from '../../stores/authStore'
import { MAP_PROVIDERS, type MapProviderKey } from '../../config/mapProviders'
import { useSubscription } from '../premium/PremiumGate'
import type { FeatureKey } from '../../api/subscription'
import { travelsApi } from '../../api/travels'
import { queryKeys } from '../../config/queryKeys'
import type { TravelSummary } from '../../types'
import BrandLogo from '../brand/BrandLogo'
import CountryFlag from '../ui/CountryFlag'
import AppIcon, { type AppIconName } from '../icons/AppIcon'

type NavEntry = { to: string; icon: AppIconName; label: string; end?: boolean; feature?: FeatureKey; badge?: string }

const NAV_GROUPS: { title: string; items: NavEntry[] }[] = [
  {
    title: 'Podróże',
    items: [
      { to: '/dashboard', icon: 'dashboard', label: 'Pulpit', end: true },
      { to: '/journey', icon: 'route', label: 'Oś czasu' },
      { to: '/recorder', icon: 'recorder', label: 'Rejestrator' },
      { to: '/map', icon: 'map', label: 'Mapa świata' },
      { to: '/gallery', icon: 'gallery', label: 'Galeria' },
    ],
  },
  {
    title: 'Rejestr',
    items: [
      { to: '/transport', icon: 'plane', label: 'Transport' },
      { to: '/accommodations', icon: 'hotel', label: 'Noclegi' },
      { to: '/attractions', icon: 'attraction', label: 'Aktywności i zakupy' },
      { to: '/expenses', icon: 'expense', label: 'Wydatki' },
      { to: '/countries', icon: 'countries', label: 'Kraje' },
    ],
  },
]

const isMobile = () => window.innerWidth < 1024

function SettingsPopover({ onClose }: { onClose: () => void }) {
  const { darkMode, toggleDarkMode, iconMotion, setIconMotion, mapProvider, setMapProvider } = useUIStore()
  const { logout, isDemo } = useAuthStore()
  const navigate = useNavigate()
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    ref.current?.querySelector<HTMLElement>('button, select')?.focus()
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const handleLogout = () => {
    logout()
    navigate('/')
    onClose()
  }

  return (
    <>
      <div className="settings-scrim" onClick={onClose} />
      <div className="settings-popover" role="dialog" aria-label="Ustawienia" ref={ref}>
        <header className="settings-popover-head">
          <span>Ustawienia</span>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Zamknij ustawienia">
            <AppIcon name="close" size={16} />
          </button>
        </header>

        <div className="settings-popover-row">
          <span className="settings-popover-label">Motyw</span>
          <div className="segmented" role="radiogroup" aria-label="Motyw">
            <button type="button" role="radio" aria-checked={!darkMode} className={!darkMode ? 'is-active' : ''} onClick={() => darkMode && toggleDarkMode()}>
              <AppIcon name="sun" size={14} /> Jasny
            </button>
            <button type="button" role="radio" aria-checked={darkMode} className={darkMode ? 'is-active' : ''} onClick={() => !darkMode && toggleDarkMode()}>
              <AppIcon name="moon" size={14} /> Ciemny
            </button>
          </div>
        </div>

        <label className="icon-motion-toggle">
          <span className="settings-popover-label">Animacje ikon</span>
          <input type="checkbox" role="switch" checked={iconMotion} onChange={(event) => setIconMotion(event.currentTarget.checked)} />
        </label>
        <label className="settings-popover-row">
          <span className="settings-popover-label">Podkład mapy</span>
          <select className="field-select" value={mapProvider} onChange={e => setMapProvider(e.target.value as MapProviderKey)}>
            {Object.entries(MAP_PROVIDERS).map(([key, provider]) => (
              <option key={key} value={key}>{provider.name}</option>
            ))}
          </select>
        </label>

        {!isDemo && (
          <button type="button" className="settings-popover-logout" onClick={handleLogout}>
            <AppIcon name="logout" size={16} /> Wyloguj
          </button>
        )}
      </div>
    </>
  )
}

/** Quick jump to a travel. Filters the cached travel list as you type;
 *  ↑/↓ move the highlight, Enter opens it. Ctrl/⌘+K focuses the field. */
function TravelJump({ onNavigate }: { onNavigate: () => void }) {
  const { token } = useAuthStore()
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [cursor, setCursor] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const deferred = useDeferredValue(query)

  const { data: travels = [] } = useQuery<TravelSummary[]>({
    queryKey: queryKeys.travels.all(),
    queryFn: () => travelsApi.list(),
    enabled: !!token,
  })

  const results = useMemo(() => {
    const q = deferred.trim().toLocaleLowerCase('pl-PL')
    if (!q) return []
    return travels
      .filter(t =>
        t.name.toLocaleLowerCase('pl-PL').includes(q) ||
        t.countries.some(c => c.toLocaleLowerCase('pl-PL').includes(q)) ||
        (t.startDate ?? '').startsWith(q),
      )
      .slice(0, 7)
  }, [travels, deferred])

  useEffect(() => { setCursor(0) }, [deferred])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        inputRef.current?.focus()
        inputRef.current?.select()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const go = (travel: TravelSummary) => {
    navigate(`/travel/${travel.id}`)
    setQuery('')
    setOpen(false)
    inputRef.current?.blur()
    onNavigate()
  }

  return (
    <div className="travel-jump" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}>
      <AppIcon name="search" size={15} className="travel-jump-icon" />
      <input
        ref={inputRef}
        type="search"
        name="sidebar-travel-search"
        role="combobox"
        aria-expanded={open && results.length > 0}
        aria-controls="travel-jump-list"
        aria-label="Szukaj podróży"
        autoComplete="off"
        spellCheck={false}
        data-1p-ignore="true"
        data-lpignore="true"
        placeholder="Szukaj podróży"
        value={query}
        onFocus={() => setOpen(true)}
        onChange={e => { setQuery(e.target.value); setOpen(true) }}
        onKeyDown={e => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setCursor(c => Math.min(c + 1, results.length - 1)) }
          if (e.key === 'ArrowUp') { e.preventDefault(); setCursor(c => Math.max(c - 1, 0)) }
          if (e.key === 'Enter' && results[cursor]) { e.preventDefault(); go(results[cursor]) }
          if (e.key === 'Escape') { setQuery(''); setOpen(false) }
        }}
      />
      <kbd className="travel-jump-kbd" aria-hidden="true">Ctrl K</kbd>
      {open && deferred.trim() && (
        <ul className="travel-jump-list" id="travel-jump-list" role="listbox">
          {results.length === 0 && <li className="travel-jump-empty">Brak podróży pasujących do „{deferred.trim()}”</li>}
          {results.map((travel, i) => (
            <li key={travel.id} role="option" aria-selected={i === cursor}>
              <button
                type="button"
                className={`travel-jump-item${i === cursor ? ' is-active' : ''}`}
                onMouseEnter={() => setCursor(i)}
                onClick={() => go(travel)}
              >
                <span className="travel-jump-flags">
                  {travel.countries.slice(0, 2).map(c => <CountryFlag key={c} country={c} />)}
                </span>
                <span className="travel-jump-name">{travel.name}</span>
                <span className="travel-jump-year">{travel.startDate?.slice(0, 4)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function NavItem({ entry, locked, onClick }: { entry: NavEntry; locked?: boolean; onClick: () => void }) {
  return (
    <NavLink
      to={entry.to}
      end={entry.end}
      className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
      onClick={onClick}
      title={entry.label}
    >
      <AppIcon name={entry.icon} size={18} />
      <span className="nav-item-label">{entry.label}</span>
      {entry.badge && <span className="nav-item-badge">{entry.badge}</span>}
      {locked && <span className="nav-item-lock" title="Wymaga planu Premium"><AppIcon name="lock" size={12} /></span>}
    </NavLink>
  )
}

export default function Sidebar() {
  const { sidebarOpen, setSidebarOpen, toggleSidebar } = useUIStore()
  const { isAdmin, isDemo } = useAuthStore()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const { data: subscription } = useSubscription()
  const location = useLocation()
  const statsOnRoute = location.pathname.startsWith('/statistics')
  const toolsOnRoute = ['/admin', '/editor'].some(r => location.pathname.startsWith(r))
  const [statsExpanded, setStatsExpanded] = useState(statsOnRoute)
  const [toolsExpanded, setToolsExpanded] = useState(toolsOnRoute)

  useEffect(() => { if (toolsOnRoute) setToolsExpanded(true) }, [toolsOnRoute])
  useEffect(() => { if (statsOnRoute) setStatsExpanded(true) }, [statsOnRoute])

  const closeOnMobile = () => { if (isMobile()) setSidebarOpen(false) }
  const features = subscription?.features
  const planLabel = isDemo ? 'Demo' : subscription?.isAdmin ? 'Admin' : subscription?.isPremium ? 'Premium' : 'Free'

  return (
    <>
      <aside className={`sidebar${sidebarOpen ? ' open' : ''}`} aria-label="Nawigacja główna">
        <div className="sidebar-header">
          <BrandLogo to="/" subtitle="Atlas podróży" inverted />
          <button
            type="button"
            className="sidebar-collapse-btn"
            onClick={toggleSidebar}
            aria-label={sidebarOpen ? 'Zwiń menu' : 'Rozwiń menu'}
            title={sidebarOpen ? 'Zwiń menu' : 'Rozwiń menu'}
          >
            <AppIcon name={sidebarOpen ? 'chevron-left' : 'chevron-right'} size={16} />
          </button>
        </div>

        {isDemo && (
          <div className="sidebar-demo-note">
            <strong>Tryb demonstracyjny</strong>
            <span>Przeglądasz przykładowe podróże. Załóż konto, żeby dodać własne.</span>
          </div>
        )}

        <TravelJump onNavigate={closeOnMobile} />

        <nav className="sidebar-nav">
          {NAV_GROUPS.map(group => (
            <div className="nav-section" key={group.title}>
              <div className="nav-section-title">{group.title}</div>
              {group.items.map(entry => (
                <NavItem
                  key={entry.to}
                  entry={entry}
                  locked={entry.feature ? !features?.[entry.feature] : false}
                  onClick={closeOnMobile}
                />
              ))}
            </div>
          ))}

          <div className="nav-section">
            <div className="nav-section-title">Analiza i plany</div>
            <div className={`nav-group${statsExpanded ? ' open' : ''}`}>
              <button
                type="button"
                className={`nav-item nav-group-trigger${statsOnRoute ? ' active' : ''}`}
                onClick={() => setStatsExpanded(v => !v)}
                aria-expanded={statsExpanded}
                title="Statystyki"
              >
                <AppIcon name="statistics" size={18} />
                <span className="nav-item-label">Statystyki</span>
                {!features?.statistics && <span className="nav-item-lock" title="Wymaga konta"><AppIcon name="lock" size={12} /></span>}
                <AppIcon name="chevron-down" size={14} className="nav-group-chevron" />
              </button>
              <div className="nav-subitems">
                <div>
                  <NavLink to="/statistics" end className={({ isActive }) => `nav-subitem${isActive ? ' active' : ''}`} onClick={closeOnMobile}>
                    <span>Ogólne</span>
                  </NavLink>
                  <NavLink to="/statistics/transport" className={({ isActive }) => `nav-subitem${isActive ? ' active' : ''}`} onClick={closeOnMobile}>
                    <span>Transport i lotniska</span>
                  </NavLink>
                </div>
              </div>
            </div>
            <NavItem
              entry={{ to: '/planner', icon: 'planner', label: 'Generator planów', feature: 'planner' }}
              locked={!features?.planner}
              onClick={closeOnMobile}
            />
          </div>
        </nav>

        <div className="sidebar-footer">
          {isDemo ? (
            <>
              <Link to="/register" onClick={closeOnMobile} className="sidebar-cta" title="Zarejestruj się">
                <AppIcon name="user-plus" size={18} />
                <span className="nav-item-label">Załóż konto</span>
              </Link>
              <Link to="/login" onClick={closeOnMobile} className="nav-item" title="Zaloguj się">
                <AppIcon name="login" size={18} />
                <span className="nav-item-label">Zaloguj się</span>
              </Link>
            </>
          ) : (
            <div className={`nav-group${toolsExpanded ? ' open' : ''}`}>
              <button
                type="button"
                onClick={() => setToolsExpanded(v => !v)}
                className={`nav-item nav-group-trigger${toolsOnRoute ? ' active' : ''}`}
                aria-expanded={toolsExpanded}
                title="Ustawienia i edycja"
              >
                <AppIcon name="edit" size={18} />
                <span className="nav-item-label">Ustawienia i edycja</span>
                <AppIcon name="chevron-down" size={14} className="nav-group-chevron" />
              </button>
              <div className="nav-subitems">
                <div>
                  <NavLink to="/editor" end className={({ isActive }) => `nav-subitem${isActive ? ' active' : ''}`} onClick={closeOnMobile}>
                    <span>Edytor podróży</span>
                  </NavLink>
                  <NavLink to="/editor/ai" className={({ isActive }) => `nav-subitem${isActive ? ' active' : ''}`} onClick={closeOnMobile}>
                    <span>Edytor AI</span>
                    {!features?.ai_editor && <AppIcon name="lock" size={11} className="nav-item-lock" />}
                  </NavLink>
                  <NavLink to="/editor/bulk" className={({ isActive }) => `nav-subitem${isActive ? ' active' : ''}`} onClick={closeOnMobile}>
                    <span>Edytor zbiorczy</span>
                    {!features?.bulk_editor && <AppIcon name="lock" size={11} className="nav-item-lock" />}
                  </NavLink>
                  <NavLink to="/editor/photos" className={({ isActive }) => `nav-subitem${isActive ? ' active' : ''}`} onClick={closeOnMobile}>
                    <span>Edytor zdjęć</span>
                    {!features?.bulk_editor && <AppIcon name="lock" size={11} className="nav-item-lock" />}
                  </NavLink>
                  {isAdmin && (
                    <NavLink to="/admin" className={({ isActive }) => `nav-subitem${isActive ? ' active' : ''}`} onClick={closeOnMobile}>
                      <span>Panel administratora</span>
                    </NavLink>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="sidebar-footer-row">
            <Link to="/account" onClick={closeOnMobile} className="nav-item sidebar-plan" title="Plan i limit AI">
              <AppIcon name="crown" size={18} />
              <span className="nav-item-label">{isDemo ? 'Plany Premium' : 'Plan i limit AI'}</span>
              <span className="nav-plan-pill">{planLabel}</span>
            </Link>
            <button
              type="button"
              onClick={() => setSettingsOpen(o => !o)}
              className={`sidebar-settings-btn${settingsOpen ? ' active' : ''}`}
              aria-label="Ustawienia"
              title="Ustawienia"
            >
              <AppIcon name="settings" size={18} />
            </button>
          </div>
        </div>
      </aside>

      {settingsOpen && <SettingsPopover onClose={() => setSettingsOpen(false)} />}
    </>
  )
}
