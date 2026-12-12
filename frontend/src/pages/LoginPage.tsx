import { useState, useEffect } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { MapContainer, TileLayer, Marker, Polyline } from '../lib/leaflet-react'
import L from 'leaflet'
import { authApi } from '../api/auth'
import { useAuthStore } from '../stores/authStore'
import { useInstance } from '../hooks/useInstance'
import { errorText } from '../features/instance/options'
import { t } from '../i18n'
import { Eye, EyeOff } from '../components/icons/symbols'
import BrandLogo from '../components/brand/BrandLogo'
import { withBase } from '../config/env'

// ─── Decorative map data ──────────────────────────────────────────────────────

const MAP_CITIES: { pos: [number, number]; label: string }[] = [
  { pos: [52.23, 21.01], label: t('Warszawa') },
  { pos: [51.5, -0.1],   label: t('Londyn') },
  { pos: [48.85, 2.35],  label: t('Paryż') },
  { pos: [35.68, 139.69],label: t('Tokio') },
  { pos: [40.71, -74.01],label: t('Nowy Jork') },
  { pos: [-33.87, 151.21],label: t('Sydney') },
  { pos: [13.75, 100.52],label: t('Bangkok') },
  { pos: [-33.92, 18.42],label: t('Kapsztad') },
  { pos: [25.2, 55.27],  label: t('Dubaj') },
  { pos: [-23.55, -46.64],label: t('São Paulo') },
  { pos: [41.01, 28.97], label: t('Stambuł') },
  { pos: [28.63, 77.22], label: t('Delhi') },
  { pos: [1.35, 103.82], label: t('Singapur') },
  { pos: [-34.6, -58.38],label: t('Buenos Aires') },
  { pos: [59.33, 18.07], label: t('Sztokholm') },
]

const MAP_ROUTES: [number, number][][] = [
  [[52.23, 21.01], [51.5, -0.1]],
  [[51.5, -0.1],   [40.71, -74.01]],
  [[40.71, -74.01],[-23.55, -46.64]],
  [[52.23, 21.01], [41.01, 28.97]],
  [[41.01, 28.97], [25.2, 55.27]],
  [[25.2, 55.27],  [28.63, 77.22]],
  [[28.63, 77.22], [13.75, 100.52]],
  [[13.75, 100.52],[1.35, 103.82]],
  [[1.35, 103.82], [35.68, 139.69]],
  [[35.68, 139.69],[-33.87, 151.21]],
  [[51.5, -0.1],   [-33.92, 18.42]],
  [[59.33, 18.07], [52.23, 21.01]],
]

const dotIcon = L.divIcon({
  html: `<div style="width:10px;height:10px;border-radius:50%;background:#e8874f;border:2px solid rgba(255,255,255,0.9);box-shadow:0 0 0 4px rgba(232,135,79,0.25)"></div>`,
  className: '',
  iconSize: [10, 10],
  iconAnchor: [5, 5],
})

// ─── Component ────────────────────────────────────────────────────────────────

export default function LoginPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { setToken, setUserInfo, token } = useAuthStore()
  const [username, setUsernameInput] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')

  const { data: instance } = useInstance()

  useEffect(() => { if (token) navigate('/', { replace: true }) }, [token, navigate])

  const mutation = useMutation({
    mutationFn: () => authApi.login(username, password),
    onSuccess: async (data) => {
      setToken(data.access_token)
      const me = await authApi.me()
      setUserInfo({ username: me.username, isAdmin: me.is_admin, userId: me.id })
      queryClient.clear()
      navigate('/', { replace: true })
    },
    onError: err => {
      setError(errorText(err, t('Wystąpił błąd')))
    },
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (!username || !password) {
      setError(t('Wypełnij wszystkie pola'))
      return
    }
    mutation.mutate()
  }

  return (
    <>
      <style>{`
        .lp-overlay {
          background:
            radial-gradient(60% 70% at 50% 45%, rgba(14, 34, 53, 0.55), rgba(8, 18, 28, 0.92)),
            linear-gradient(180deg, rgba(14, 34, 53, 0.35), rgba(8, 18, 28, 0.8));
        }
        .lp-card-enter {
          animation: lp-fade-up 0.45s cubic-bezier(0.4, 0, 0.2, 1) both;
        }
        @keyframes lp-fade-up {
          from { opacity: 0; transform: translateY(18px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        .lp-map-wrap .leaflet-container {
          cursor: default !important;
        }
        .lp-map-wrap .leaflet-grab {
          cursor: default !important;
        }
      `}</style>

      <div style={{ position: 'relative', height: '100vh', overflow: 'hidden' }}>

        {/* ── MAP BACKGROUND ── */}
        <div className="lp-map-wrap" style={{ position: 'absolute', inset: 0, zIndex: 0 }}>
          <MapContainer
            center={[25, 15]}
            zoom={2}
            style={{ height: '100%', width: '100%' }}
            zoomControl={false}
            attributionControl={false}
            dragging={false}
            scrollWheelZoom={false}
            doubleClickZoom={false}
            touchZoom={false}
            keyboard={false}
          >
            <TileLayer url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}" />

            {MAP_ROUTES.map((pts, i) => (
              <Polyline
                key={i}
                positions={pts as [number, number][]}
                color="#e8874f"
                weight={1.5}
                opacity={0.7}
                dashArray="6 10"
                interactive={false}
              />
            ))}

            {MAP_CITIES.map((city, i) => (
              <Marker
                key={i}
                position={city.pos}
                icon={dotIcon}
                interactive={false}
              />
            ))}
          </MapContainer>
        </div>

        {/* ── OVERLAY ── */}
        <div className="lp-overlay" style={{ position: 'absolute', inset: 0, zIndex: 1 }} />

        {/* ── CONTENT ── */}
        <div style={{
          position: 'absolute', inset: 0, zIndex: 2,
          display: 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'center',
          padding: '1rem',
        }}>
          <div className="lp-card-enter" style={{ width: '100%', maxWidth: 380 }}>

            {/* Logo */}
            <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
              <BrandLogo className="auth-brand" inverted subtitle={t('Atlas podróży')} />
              <p style={{ fontSize: '0.875rem', color: 'var(--rail-ink-2)', margin: '0.75rem 0 0' }}>
                {t('Zaloguj się, aby kontynuować')}
              </p>
            </div>

            {/* Card */}
            <div className="card" style={{ padding: '1.5rem', boxShadow: 'var(--shadow-xl)' }}>
              <form onSubmit={handleSubmit}>
                <div style={{ marginBottom: '1rem' }}>
                  <label style={{
                    display: 'block', fontSize: '0.875rem',
                    fontWeight: 500, color: 'var(--text-secondary)',
                    marginBottom: 6,
                  }}>
                    {t('Nazwa użytkownika')}
                  </label>
                  <input
                    type="text"
                    value={username}
                    onChange={e => setUsernameInput(e.target.value)}
                    className="input"
                    style={{ width: '100%' }}
                    autoComplete="username"
                    autoFocus
                  />
                </div>

                <div style={{ marginBottom: '1rem' }}>
                  <label style={{
                    display: 'block', fontSize: '0.875rem',
                    fontWeight: 500, color: 'var(--text-secondary)',
                    marginBottom: 6,
                  }}>
                    {t('Hasło')}
                  </label>
                  <div style={{ position: 'relative' }}>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      className="input"
                      style={{ width: '100%', paddingRight: '2.5rem' }}
                      placeholder="••••••••"
                      autoComplete="current-password"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(v => !v)}
                      style={{
                        position: 'absolute', right: 10, top: '50%',
                        transform: 'translateY(-50%)',
                        background: 'none', border: 'none', padding: 0,
                        cursor: 'pointer', color: 'var(--text-muted)',
                        display: 'flex', alignItems: 'center',
                      }}
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                {error && (
                  <div style={{
                    padding: '0.75rem',
                    borderRadius: 12,
                    background: 'rgba(239,68,68,0.08)',
                    border: '1px solid rgba(239,68,68,0.2)',
                    color: 'var(--color-danger)',
                    fontSize: '0.875rem',
                    marginBottom: '1rem',
                  }}>
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={mutation.isPending}
                  className="btn btn-primary"
                  style={{ width: '100%', justifyContent: 'center', padding: '0.625rem 1rem' }}
                >
                  {mutation.isPending ? t('Logowanie…') : t('Zaloguj się')}
                </button>
                {instance?.passwordReset && <p style={{ textAlign: 'center', fontSize: '0.8125rem', margin: '0.75rem 0 0' }}>
                  <Link to="/forgot-password" style={{ color: 'var(--text-muted)', textDecoration: 'none' }}>
                    {t('Nie pamiętasz hasła?')}
                  </Link>
                </p>}
              </form>

              {instance?.registration === 'open' && <p style={{
                textAlign: 'center', fontSize: '0.875rem',
                color: 'var(--text-muted)', marginTop: '1rem', marginBottom: 0,
              }}>
                {t('Nie masz konta?')}{' '}
                <Link
                  to="/register"
                  style={{ color: 'var(--accent-primary)', fontWeight: 500, textDecoration: 'none' }}
                >
                  {t('Zarejestruj się')}
                </Link>
              </p>}
              <p className="tour-link-row" style={{ textAlign: 'center', fontSize: '0.875rem', margin: '1rem 0 0' }}>
                <a className="tour-link" href={withBase('/tour')} style={{ color: 'var(--text-muted)', textDecoration: 'none' }}>
                  {t('Obejrzyj prezentację')} ▸
                </a>
              </p>
            </div>
          </div>
        </div>

      </div>
    </>
  )
}
