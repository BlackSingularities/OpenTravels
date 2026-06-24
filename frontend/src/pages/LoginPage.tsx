import { useState, useEffect } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { MapContainer, TileLayer, Marker, Polyline } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { authApi } from '../api/auth'
import { useAuthStore } from '../stores/authStore'
import { queryKeys } from '../config/queryKeys'
import { Globe, Eye, EyeOff } from 'lucide-react'

// ─── Decorative map data ──────────────────────────────────────────────────────

const DEMO_CITIES: { pos: [number, number]; label: string }[] = [
  { pos: [52.23, 21.01], label: 'Warszawa' },
  { pos: [51.5, -0.1],   label: 'Londyn' },
  { pos: [48.85, 2.35],  label: 'Paryż' },
  { pos: [35.68, 139.69],label: 'Tokio' },
  { pos: [40.71, -74.01],label: 'Nowy Jork' },
  { pos: [-33.87, 151.21],label: 'Sydney' },
  { pos: [13.75, 100.52],label: 'Bangkok' },
  { pos: [-33.92, 18.42],label: 'Kapsztad' },
  { pos: [25.2, 55.27],  label: 'Dubaj' },
  { pos: [-23.55, -46.64],label: 'São Paulo' },
  { pos: [41.01, 28.97], label: 'Stambuł' },
  { pos: [28.63, 77.22], label: 'Delhi' },
  { pos: [1.35, 103.82], label: 'Singapur' },
  { pos: [-34.6, -58.38],label: 'Buenos Aires' },
  { pos: [59.33, 18.07], label: 'Sztokholm' },
]

const DEMO_ROUTES: [number, number][][] = [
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
  html: `<div style="width:10px;height:10px;border-radius:50%;background:#3b82f6;border:2px solid rgba(255,255,255,0.9);box-shadow:0 2px 8px rgba(59,130,246,0.5)"></div>`,
  className: '',
  iconSize: [10, 10],
  iconAnchor: [5, 5],
})

// ─── Component ────────────────────────────────────────────────────────────────

export default function LoginPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { setToken, setUserInfo, token, isDemo } = useAuthStore()
  const [username, setUsernameInput] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')

  const { data: status } = useQuery({
    queryKey: queryKeys.auth.status(),
    queryFn: authApi.status,
    staleTime: Infinity,
  })

  useEffect(() => {
    if (token && !isDemo && !status?.setup_required) {
      navigate('/', { replace: true })
    }
  }, [token, isDemo, status, navigate])

  const mutation = useMutation({
    mutationFn: () => authApi.login(username, password),
    onSuccess: async (data) => {
      setToken(data.access_token)
      const me = await authApi.me()
      setUserInfo({ username: me.username, isAdmin: me.is_admin, userId: me.id, isDemo: false })
      queryClient.clear()
      navigate('/', { replace: true })
    },
    onError: (err: any) => {
      setError(err.response?.data?.detail || err.message || 'Wystąpił błąd')
    },
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (!username || !password) {
      setError('Wypełnij wszystkie pola')
      return
    }
    mutation.mutate()
  }

  return (
    <>
      <style>{`
        .lp-overlay {
          background: rgba(241, 245, 249, 0.72);
          backdrop-filter: blur(1px);
        }
        .dark .lp-overlay {
          background: rgba(10, 18, 38, 0.78);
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
            <TileLayer url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png" />

            {DEMO_ROUTES.map((pts, i) => (
              <Polyline
                key={i}
                positions={pts as [number, number][]}
                color="#3b82f6"
                weight={1.5}
                opacity={0.45}
                dashArray="6 10"
                interactive={false}
              />
            ))}

            {DEMO_CITIES.map((city, i) => (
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
              <div style={{
                display: 'inline-flex',
                width: 60, height: 60,
                borderRadius: 16,
                background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary))',
                alignItems: 'center', justifyContent: 'center',
                marginBottom: 14,
                boxShadow: 'var(--shadow-primary)',
              }}>
                <Globe size={26} color="white" />
              </div>
              <h1 style={{
                fontSize: '1.5rem', fontWeight: 700,
                color: 'var(--text-primary)',
                margin: '0 0 4px',
              }}>Podróżownik</h1>
              <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)', margin: 0 }}>
                Zaloguj się, aby kontynuować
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
                    Nazwa użytkownika
                  </label>
                  <input
                    type="text"
                    value={username}
                    onChange={e => setUsernameInput(e.target.value)}
                    className="input"
                    style={{ width: '100%' }}
                    placeholder="np. adam"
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
                    Hasło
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
                  {mutation.isPending ? 'Logowanie…' : 'Zaloguj się'}
                </button>
              </form>

              <p style={{
                textAlign: 'center', fontSize: '0.875rem',
                color: 'var(--text-muted)', marginTop: '1rem', marginBottom: 0,
              }}>
                Nie masz konta?{' '}
                <Link
                  to="/register"
                  style={{ color: 'var(--accent-primary)', fontWeight: 500, textDecoration: 'none' }}
                >
                  Zarejestruj się
                </Link>
              </p>
            </div>
          </div>
        </div>

      </div>
    </>
  )
}
