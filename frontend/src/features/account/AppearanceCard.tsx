import { MAP_PROVIDERS, type MapProviderKey } from '../../config/mapProviders'
import AppIcon from '../../components/icons/AppIcon'
import { t } from '../../i18n'
import { useUIStore } from '../../stores/uiStore'

/** Theme, icon animations and the map basemap: kept in this browser, not on the account. */
export default function AppearanceCard() {
  const { darkMode, toggleDarkMode, iconMotion, setIconMotion, mapProvider, setMapProvider } = useUIStore()
  return (
    <section className="account-card">
      <h2>{t('Wygląd')}</h2>
      <p>{t('Zapisywane w tej przeglądarce.')}</p>
      <div className="pref-list">
        <div className="pref-row">
          <span className="pref-label">{t('Motyw')}</span>
          <div className="segmented" role="radiogroup" aria-label={t('Motyw')}>
            <button type="button" role="radio" aria-checked={!darkMode} className={!darkMode ? 'is-active' : ''} onClick={() => darkMode && toggleDarkMode()}>
              <AppIcon name="sun" size={14} /> {t('Jasny')}
            </button>
            <button type="button" role="radio" aria-checked={darkMode} className={darkMode ? 'is-active' : ''} onClick={() => !darkMode && toggleDarkMode()}>
              <AppIcon name="moon" size={14} /> {t('Ciemny')}
            </button>
          </div>
        </div>
        <label className="pref-row">
          <span className="pref-label">
            {t('Animacje')}
            <small>{t('Wyłącza wszystkie animacje ikon. Przy systemowym ograniczeniu ruchu są wyłączone zawsze.')}</small>
          </span>
          <input type="checkbox" role="switch" className="switch" checked={iconMotion} onChange={e => setIconMotion(e.currentTarget.checked)} />
        </label>
        <label className="pref-row">
          <span className="pref-label">{t('Podkład mapy')}</span>
          <select className="field-select" value={mapProvider} onChange={e => setMapProvider(e.target.value as MapProviderKey)}>
            {Object.entries(MAP_PROVIDERS).map(([key, provider]) => (
              <option key={key} value={key}>{provider.name}</option>
            ))}
          </select>
        </label>
      </div>
    </section>
  )
}
