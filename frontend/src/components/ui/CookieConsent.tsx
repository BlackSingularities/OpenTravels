import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Cookie, ChevronDown, ChevronUp, Shield, X } from 'lucide-react'

const STORAGE_KEY = 'travels_cookie_consent'
const CONSENT_VERSION = '1'

export interface CookiePreferences {
  necessary: true
  functional: boolean
  analytics: boolean
  version: string
  timestamp: string
}

export function getConsent(): CookiePreferences | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (parsed.version !== CONSENT_VERSION) return null
    return parsed
  } catch {
    return null
  }
}

export function saveConsent(prefs: Omit<CookiePreferences, 'necessary' | 'version' | 'timestamp'>): CookiePreferences {
  const consent: CookiePreferences = {
    necessary: true,
    functional: prefs.functional,
    analytics: prefs.analytics,
    version: CONSENT_VERSION,
    timestamp: new Date().toISOString(),
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(consent))
  return consent
}

export function revokeConsent() {
  localStorage.removeItem(STORAGE_KEY)
}

export default function CookieConsent() {
  const [visible, setVisible] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [functional, setFunctional] = useState(true)
  const [analytics, setAnalytics] = useState(false)

  useEffect(() => {
    if (!getConsent()) {
      const t = setTimeout(() => setVisible(true), 800)
      return () => clearTimeout(t)
    }
  }, [])

  if (!visible) return null

  const acceptAll = () => { saveConsent({ functional: true, analytics: true }); setVisible(false) }
  const acceptSelected = () => { saveConsent({ functional, analytics }); setVisible(false) }
  const rejectAll = () => { saveConsent({ functional: false, analytics: false }); setVisible(false) }

  return (
    <div className="cookie-banner-backdrop">
      <div className="cookie-banner">

        {/* Header row */}
        <div className="cookie-banner-header">
          <div className="cookie-banner-icon">
            <Cookie size={16} strokeWidth={2} />
          </div>
          <p className="cookie-banner-title">Ta strona używa plików cookie</p>
          <button className="cookie-banner-close" onClick={rejectAll} aria-label="Odrzuć i zamknij">
            <X size={15} />
          </button>
        </div>

        {/* Description */}
        <p className="cookie-banner-desc">
          Używamy niezbędnych cookies do działania aplikacji oraz opcjonalnych do zapamiętywania
          Twoich preferencji. Nie sprzedajemy danych i nie wyświetlamy reklam.{' '}
          <Link to="/privacy" className="cookie-banner-link">Polityka prywatności →</Link>
        </p>

        {/* Customize toggle */}
        <button className="cookie-banner-toggle" onClick={() => setExpanded(e => !e)}>
          {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          {expanded ? 'Ukryj szczegóły' : 'Dostosuj ustawienia'}
        </button>

        {/* Categories */}
        {expanded && (
          <div className="cookie-categories">
            <CookieCategory
              icon={<Shield size={13} />}
              label="Niezbędne"
              description="Logowanie, sesja, bezpieczeństwo — wymagane do działania."
              checked disabled
            />
            <CookieCategory
              icon={<Cookie size={13} />}
              label="Funkcjonalne"
              description="Zapamiętywanie ustawień interfejsu."
              checked={functional}
              onChange={setFunctional}
            />
            <CookieCategory
              icon={<Cookie size={13} />}
              label="Analityczne"
              description="Anonimowe statystyki użycia."
              checked={analytics}
              onChange={setAnalytics}
            />
          </div>
        )}

        {/* Actions */}
        <div className="cookie-banner-actions">
          <button className="btn-cookie-primary" onClick={acceptAll}>
            Akceptuj wszystkie
          </button>
          {expanded && (
            <button className="btn-cookie-secondary" onClick={acceptSelected}>
              Zapisz wybrane
            </button>
          )}
          <button className="btn-cookie-ghost" onClick={rejectAll}>
            Tylko niezbędne
          </button>
        </div>
      </div>
    </div>
  )
}

function CookieCategory({
  icon, label, description, checked, disabled, onChange,
}: {
  icon: React.ReactNode
  label: string
  description: string
  checked: boolean
  disabled?: boolean
  onChange?: (v: boolean) => void
}) {
  return (
    <label className={`cookie-category${disabled ? ' cookie-category--disabled' : ''}`}>
      <span className="cookie-category-icon">{icon}</span>
      <span className="cookie-category-text">
        <span className="cookie-category-label">{label}</span>
        <span className="cookie-category-desc">{description}</span>
      </span>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={e => onChange?.(e.target.checked)}
        className="cookie-category-check"
      />
    </label>
  )
}
