import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { X, Cookie, ChevronDown, ChevronUp, Shield } from 'lucide-react'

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
    const existing = getConsent()
    if (!existing) {
      const timer = setTimeout(() => setVisible(true), 800)
      return () => clearTimeout(timer)
    }
  }, [])

  if (!visible) return null

  const acceptAll = () => {
    saveConsent({ functional: true, analytics: true })
    setVisible(false)
  }

  const acceptSelected = () => {
    saveConsent({ functional, analytics })
    setVisible(false)
  }

  const rejectAll = () => {
    saveConsent({ functional: false, analytics: false })
    setVisible(false)
  }

  return (
    <div style={{
      position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 9999,
      padding: '1rem',
      display: 'flex', justifyContent: 'center',
    }}>
      <div style={{
        background: 'var(--card-bg, #1e293b)',
        border: '1px solid var(--border-color, rgba(255,255,255,0.1))',
        borderRadius: '16px',
        padding: '1.25rem 1.5rem',
        maxWidth: '780px',
        width: '100%',
        boxShadow: '0 -4px 32px rgba(0,0,0,0.4)',
      }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', marginBottom: '0.75rem' }}>
          <Cookie size={20} style={{ color: '#a78bfa', flexShrink: 0, marginTop: 2 }} />
          <div style={{ flex: 1 }}>
            <p style={{ margin: 0, fontWeight: 600, color: 'var(--text-primary, #f1f5f9)', fontSize: '0.95rem' }}>
              Ta strona używa plików cookie
            </p>
            <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: 'var(--text-secondary, #94a3b8)', lineHeight: 1.5 }}>
              Używamy niezbędnych cookies do działania aplikacji oraz opcjonalnych do zapamiętywania
              Twoich preferencji. Nie sprzedajemy danych i nie używamy reklam.{' '}
              <Link to="/privacy" style={{ color: '#a78bfa', textDecoration: 'underline', textUnderlineOffset: 3 }}>
                Polityka prywatności
              </Link>
            </p>
          </div>
          <button
            onClick={rejectAll}
            aria-label="Odrzuć wszystkie i zamknij"
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary, #94a3b8)', padding: 4, flexShrink: 0 }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Expand/collapse ustawień */}
        <button
          onClick={() => setExpanded(e => !e)}
          style={{
            background: 'none', border: 'none', cursor: 'pointer',
            display: 'flex', alignItems: 'center', gap: 6,
            fontSize: '0.8rem', color: '#a78bfa', padding: '2px 0', marginBottom: '0.75rem',
          }}
        >
          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          {expanded ? 'Ukryj szczegóły' : 'Dostosuj ustawienia'}
        </button>

        {expanded && (
          <div style={{ marginBottom: '0.75rem', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <CookieCategory
              icon={<Shield size={14} />}
              label="Niezbędne"
              description="Logowanie, sesja, bezpieczeństwo. Wymagane do działania aplikacji."
              checked disabled
            />
            <CookieCategory
              icon={<Cookie size={14} />}
              label="Funkcjonalne"
              description="Zapamiętywanie preferencji (np. sidebar, widok listy)."
              checked={functional}
              onChange={setFunctional}
            />
            <CookieCategory
              icon={<Cookie size={14} />}
              label="Analityczne"
              description="Anonimowe statystyki użycia pomagające ulepszać aplikację."
              checked={analytics}
              onChange={setAnalytics}
            />
          </div>
        )}

        {/* Przyciski */}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button onClick={acceptAll} style={btnStyle('primary')}>
            Akceptuj wszystkie
          </button>
          {expanded && (
            <button onClick={acceptSelected} style={btnStyle('secondary')}>
              Zapisz wybrane
            </button>
          )}
          <button onClick={rejectAll} style={btnStyle('ghost')}>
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
    <div style={{
      display: 'flex', alignItems: 'flex-start', gap: 12,
      padding: '10px 12px',
      background: 'rgba(255,255,255,0.04)',
      borderRadius: 10,
      border: '1px solid rgba(255,255,255,0.07)',
    }}>
      <span style={{ color: '#a78bfa', marginTop: 2 }}>{icon}</span>
      <div style={{ flex: 1 }}>
        <p style={{ margin: 0, fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary, #f1f5f9)' }}>{label}</p>
        <p style={{ margin: '2px 0 0', fontSize: '0.78rem', color: 'var(--text-secondary, #94a3b8)' }}>{description}</p>
      </div>
      <label style={{ display: 'flex', alignItems: 'center', cursor: disabled ? 'not-allowed' : 'pointer', flexShrink: 0, marginTop: 2 }}>
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={e => onChange?.(e.target.checked)}
          style={{ width: 16, height: 16, accentColor: '#a78bfa', cursor: disabled ? 'not-allowed' : 'pointer' }}
        />
      </label>
    </div>
  )
}

function btnStyle(variant: 'primary' | 'secondary' | 'ghost'): React.CSSProperties {
  const base: React.CSSProperties = {
    padding: '8px 16px', borderRadius: 8, fontWeight: 500, fontSize: '0.85rem',
    cursor: 'pointer', transition: 'opacity 0.15s', border: '1px solid transparent',
  }
  if (variant === 'primary') return { ...base, background: '#7c3aed', color: '#fff', borderColor: '#7c3aed' }
  if (variant === 'secondary') return { ...base, background: 'rgba(124,58,237,0.15)', color: '#a78bfa', borderColor: 'rgba(124,58,237,0.3)' }
  return { ...base, background: 'none', color: 'var(--text-secondary, #94a3b8)', borderColor: 'rgba(255,255,255,0.1)' }
}
