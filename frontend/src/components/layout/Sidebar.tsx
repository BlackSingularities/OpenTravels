import { useState, useEffect, useMemo, useRef, useDeferredValue } from 'react'
import { NavLink, useNavigate, Link, useLocation } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useUIStore } from '../../stores/uiStore'
import { useAuthStore } from '../../stores/authStore'
import { MAP_PROVIDERS, type MapProviderKey } from '../../config/mapProviders'
import type { ModuleId } from '../../api/instance'
import { useInstance } from '../../hooks/useInstance'
import { usePendingChanges } from '../../hooks/usePendingChanges'
import { useReminders } from '../../hooks/useReminders'
import { t } from '../../i18n'
import { travelsApi } from '../../api/travels'
import { queryKeys } from '../../config/queryKeys'
import type { TravelSummary } from '../../types'
import BrandLogo from '../brand/BrandLogo'
import CountryFlag from '../ui/CountryFlag'
import AppIcon, { type AppIconName } from '../icons/AppIcon'

type NavEntry = { to: string; icon: AppIconName; label: string; end?: boolean; module?: ModuleId }

const NAV_GROUPS: { title: string; items: NavEntry[] }[] = [
  {
    title: t('Podróże'),
    items: [
      { to: '/dashboard', icon: 'dashboard', label: t('Pulpit'), end: true },
      { to: '/journey', icon: 'route', label: t('Oś czasu') },
      { to: '/recorder', icon: 'recorder', label: t('Rejestrator'), module: 'recorder' },
      { to: '/map', icon: 'map', label: t('Mapa świata') },
      { to: '/gallery', icon: 'gallery', label: t('Galeria') },
    ],
  },
  {
    title: t('Rejestr'),
    items: [
      { to: '/transport', icon: 'plane', label: t('Transport') },
      { to: '/accommodations', icon: 'hotel', label: t('Noclegi') },
      { to: '/attractions', icon: 'attraction', label: t('Aktywności i zakupy') },
      { to: '/expenses', icon: 'expense', label: t('Wydatki') },
      { to: '/countries', icon: 'countries', label: t('Kraje') },
    ],
  },
]

const isMobile = () => window.innerWidth < 1024

function SettingsPopover({ onClose }: { onClose: () => void }) {
  const { darkMode, toggleDarkMode, iconMotion, setIconMotion, mapProvider, setMapProvider } = useUIStore()
  const { logout } = useAuthStore()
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
      <div className="settings-popover" role="dialog" aria-label={t('Ustawienia')} ref={ref}>
        <header className="settings-popover-head">
          <span>{t('Ustawienia')}</span>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('Zamknij ustawienia')}>
            <AppIcon name="close" size={16} />
          </button>
        </header>

        <div className="settings-popover-row">
          <span className="settings-popover-label">{t('Motyw')}</span>
          <div className="segmented" role="radiogroup" aria-label={t('Motyw')}>
            <button type="button" role="radio" aria-checked={!darkMode} className={!darkMode ? 'is-active' : ''} onClick={() => darkMode && toggleDarkMode()}>
              <AppIcon name="sun" size={14} /> {t('Jasny')}
            </button>
            <button type="button" role="radio" aria-checked={darkMode} className={darkMode ? 'is-active' : ''} onClick={() => !darkMode && toggleDarkMode()}>
              <AppIcon name="moon" size={14} /> {t('Ciemny')}
            </button>
          </div>
        </div>

        <label className="icon-motion-toggle" title={t('Wyłącza wszystkie animacje ikon. Przy systemowym ograniczeniu ruchu są wyłączone zawsze.')}>
          <span className="settings-popover-label">{t('Animacje')}</span>
          <input type="checkbox" role="switch" checked={iconMotion} onChange={(event) => setIconMotion(event.currentTarget.checked)} />
        </label>
        <label className="settings-popover-row">
          <span className="settings-popover-label">{t('Podkład mapy')}</span>
          <select className="field-select" value={mapProvider} onChange={e => setMapProvider(e.target.value as MapProviderKey)}>
            {Object.entries(MAP_PROVIDERS).map(([key, provider]) => (
              <option key={key} value={key}>{provider.name}</option>
            ))}
          </select>
        </label>

        <button type="button" className="settings-popover-logout" onClick={handleLogout}>
          <AppIcon name="logout" size={16} /> {t('Wyloguj')}
        </button>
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
      .filter(trip =>
        trip.name.toLocaleLowerCase('pl-PL').includes(q) ||
        trip.countries.some(c => c.toLocaleLowerCase('pl-PL').includes(q)) ||
        (trip.startDate ?? '').startsWith(q),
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
        aria-label={t('Szukaj podróży')}
        autoComplete="off"
        spellCheck={false}
        data-1p-ignore="true"
        data-lpignore="true"
        placeholder={t('Szukaj podróży')}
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
      <kbd className="travel-jump-kbd" aria-hidden="true">{t('Ctrl K')}</kbd>
      {open && deferred.trim() && (
        <ul className="travel-jump-list" id="travel-jump-list" role="listbox">
          {results.length === 0 && <li className="travel-jump-empty">{t('Brak podróży pasujących do „')}{deferred.trim()}”</li>}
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

function NavItem({ entry, count, onClick }: { entry: NavEntry; count?: number; onClick: () => void }) {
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
      {!!count && <span className="nav-item-count">{count}</span>}
    </NavLink>
  )
}

export default function Sidebar() {
  const { sidebarOpen, setSidebarOpen, toggleSidebar } = useUIStore()
  const { isAdmin, username } = useAuthStore()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const modules = useInstance().data?.modules
  const pending = usePendingChanges()
  const reminders = useReminders().data
  const location = useLocation()
  const statsOnRoute = location.pathname.startsWith('/statistics')
  const toolsOnRoute = ['/admin', '/editor'].some(r => location.pathname.startsWith(r))
  const [statsExpanded, setStatsExpanded] = useState(statsOnRoute)
  const [toolsExpanded, setToolsExpanded] = useState(toolsOnRoute)

  useEffect(() => { if (toolsOnRoute) setToolsExpanded(true) }, [toolsOnRoute])
  useEffect(() => { if (statsOnRoute) setStatsExpanded(true) }, [statsOnRoute])

  const closeOnMobile = () => { if (isMobile()) setSidebarOpen(false) }

  return (
    <>
      <aside className={`sidebar${sidebarOpen ? ' open' : ''}`} aria-label={t('Nawigacja główna')}>
        <div className="sidebar-header">
          <BrandLogo to="/" subtitle={t('Atlas podróży')} inverted />
          <button
            type="button"
            className="sidebar-collapse-btn"
            onClick={toggleSidebar}
            aria-label={sidebarOpen ? t('Zwiń menu') : t('Rozwiń menu')}
            title={sidebarOpen ? t('Zwiń menu') : t('Rozwiń menu')}
          >
            <AppIcon name={sidebarOpen ? 'chevron-left' : 'chevron-right'} size={16} />
          </button>
        </div>

        <TravelJump onNavigate={closeOnMobile} />

        <nav className="sidebar-nav">
          {NAV_GROUPS.map(group => (
            <div className="nav-section" key={group.title}>
              <div className="nav-section-title">{group.title}</div>
              {group.items.filter(entry => !entry.module || modules?.[entry.module]).map(entry => (
                <NavItem key={entry.to} entry={entry} onClick={closeOnMobile} />
              ))}
            </div>
          ))}

          <div className="nav-section">
            <div className="nav-section-title">{t('Analiza i plany')}</div>
            <div className={`nav-group${statsExpanded ? ' open' : ''}`}>
              <button
                type="button"
                className={`nav-item nav-group-trigger${statsOnRoute ? ' active' : ''}`}
                onClick={() => setStatsExpanded(v => !v)}
                aria-expanded={statsExpanded}
                title={t('Statystyki')}
              >
                <AppIcon name="statistics" size={18} />
                <span className="nav-item-label">{t('Statystyki')}</span>
                <AppIcon name="chevron-down" size={14} className="nav-group-chevron" />
              </button>
              <div className="nav-subitems">
                <div>
                  <NavLink to="/statistics" end className={({ isActive }) => `nav-subitem${isActive ? ' active' : ''}`} onClick={closeOnMobile}>
                    <span>{t('Ogólne')}</span>
                  </NavLink>
                  <NavLink to="/statistics/transport" className={({ isActive }) => `nav-subitem${isActive ? ' active' : ''}`} onClick={closeOnMobile}>
                    <span>{t('Transport i lotniska')}</span>
                  </NavLink>
                </div>
              </div>
            </div>
            {modules?.reminders && <NavItem entry={{ to: '/reminders', icon: 'clock', label: t('Przypomnienia') }} count={reminders?.due} onClick={closeOnMobile} />}
            {modules?.documents && <NavItem entry={{ to: '/documents', icon: 'folder', label: t('Dokumenty') }} onClick={closeOnMobile} />}
            {modules?.ai && <NavItem entry={{ to: '/planner', icon: 'planner', label: t('Generator planów') }} onClick={closeOnMobile} />}
            {modules?.ai && <NavItem entry={{ to: '/changes', icon: 'check', label: t('Do zatwierdzenia') }} count={pending.total} onClick={closeOnMobile} />}
          </div>
        </nav>

        <div className="sidebar-footer">
          <div className={`nav-group${toolsExpanded ? ' open' : ''}`}>
            <button
              type="button"
              onClick={() => setToolsExpanded(v => !v)}
              className={`nav-item nav-group-trigger${toolsOnRoute ? ' active' : ''}`}
              aria-expanded={toolsExpanded}
              title={t('Edycja danych')}
            >
              <AppIcon name="edit" size={18} />
              <span className="nav-item-label">{t('Edycja danych')}</span>
              <AppIcon name="chevron-down" size={14} className="nav-group-chevron" />
            </button>
            <div className="nav-subitems">
              <div>
                <NavLink to="/editor" end className={({ isActive }) => `nav-subitem${isActive ? ' active' : ''}`} onClick={closeOnMobile}>
                  <span>{t('Edytor podróży')}</span>
                </NavLink>
                {modules?.ai && (
                  <NavLink to="/editor/ai" className={({ isActive }) => `nav-subitem${isActive ? ' active' : ''}`} onClick={closeOnMobile}>
                    <span>{t('Edytor AI')}</span>
                  </NavLink>
                )}
                <NavLink to="/editor/bulk" className={({ isActive }) => `nav-subitem${isActive ? ' active' : ''}`} onClick={closeOnMobile}>
                  <span>{t('Edytor zbiorczy')}</span>
                </NavLink>
                <NavLink to="/editor/photos" className={({ isActive }) => `nav-subitem${isActive ? ' active' : ''}`} onClick={closeOnMobile}>
                  <span>{t('Edytor zdjęć')}</span>
                </NavLink>
                {isAdmin && (
                  <NavLink to="/admin" className={({ isActive }) => `nav-subitem${isActive ? ' active' : ''}`} onClick={closeOnMobile}>
                    <span>{t('Panel administratora')}</span>
                  </NavLink>
                )}
              </div>
            </div>
          </div>

          <div className="sidebar-footer-row">
            <Link to="/account" onClick={closeOnMobile} className="nav-item sidebar-plan" title={t('Konto')}>
              <AppIcon name="people" size={18} />
              <span className="nav-item-label">{username ?? t('Konto')}</span>
            </Link>
            <button
              type="button"
              onClick={() => setSettingsOpen(o => !o)}
              className={`sidebar-settings-btn${settingsOpen ? ' active' : ''}`}
              aria-label={t('Ustawienia')}
              title={t('Ustawienia')}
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
