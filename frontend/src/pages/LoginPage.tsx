import { useState, useEffect } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { authApi } from '../api/auth'
import { useAuthStore } from '../stores/authStore'
import { queryKeys } from '../config/queryKeys'
import { Eye, EyeOff } from 'lucide-react'

const CITIES = [
  { id: 'nyc', label: 'Nowy Jork',  x: 172, y: 248 },
  { id: 'lon', label: 'Londyn',     x: 408, y: 228 },
  { id: 'dxb', label: 'Dubaj',      x: 562, y: 298 },
  { id: 'bkk', label: 'Bangkok',    x: 648, y: 332 },
  { id: 'tyo', label: 'Tokio',      x: 722, y: 252 },
  { id: 'syd', label: 'Sydney',     x: 742, y: 462 },
  { id: 'gru', label: 'São Paulo',  x: 252, y: 418 },
  { id: 'cpt', label: 'Kapsztad',   x: 448, y: 492 },
]

const ROUTES = [
  { from: 'nyc', to: 'lon',  cpx: 280,  cpy: 150 },
  { from: 'lon', to: 'dxb',  cpx: 480,  cpy: 175 },
  { from: 'dxb', to: 'bkk',  cpx: 608,  cpy: 232 },
  { from: 'bkk', to: 'tyo',  cpx: 698,  cpy: 248 },
  { from: 'tyo', to: 'syd',  cpx: 778,  cpy: 360 },
  { from: 'nyc', to: 'gru',  cpx: 158,  cpy: 362 },
  { from: 'lon', to: 'cpt',  cpx: 390,  cpy: 420 },
]

export default function LoginPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { setToken, setUserInfo, token, isDemo } = useAuthStore()
  const [username, setUsernameInput] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,300;0,600;1,300&family=DM+Sans:opsz,wght@9..40,300;9..40,400;9..40,500&display=swap'
    document.head.appendChild(link)
    return () => { document.head.removeChild(link) }
  }, [])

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

  const cityById = Object.fromEntries(CITIES.map(c => [c.id, c]))

  return (
    <>
      <style>{`
        .lp-root {
          min-height: 100vh;
          display: flex;
          font-family: 'DM Sans', system-ui, sans-serif;
        }

        /* ── LEFT PANEL ── */
        .lp-left {
          flex: 1;
          position: relative;
          overflow: hidden;
          background: #07111f;
          display: flex;
          flex-direction: column;
          padding: 2.5rem 3rem 3rem;
        }
        .lp-left-orb1 {
          position: absolute;
          width: 520px; height: 520px;
          top: -160px; right: -120px;
          border-radius: 50%;
          background: radial-gradient(circle, rgba(201,168,76,0.09) 0%, transparent 68%);
          pointer-events: none;
        }
        .lp-left-orb2 {
          position: absolute;
          width: 680px; height: 680px;
          bottom: -280px; left: -200px;
          border-radius: 50%;
          background: radial-gradient(circle, rgba(22,78,155,0.18) 0%, transparent 68%);
          pointer-events: none;
        }
        .lp-logo {
          display: flex;
          align-items: center;
          gap: 0.7rem;
          position: relative;
          z-index: 10;
          animation: lp-up 0.6s ease-out both;
        }
        .lp-logo-mark {
          width: 34px; height: 34px;
          border-radius: 9px;
          background: linear-gradient(135deg, #c9a84c 0%, #e4c96a 100%);
          display: flex; align-items: center; justify-content: center;
          font-size: 1rem;
          box-shadow: 0 4px 18px rgba(201,168,76,0.38);
          color: #07111f;
          font-weight: 700;
        }
        .lp-logo-text {
          font-size: 0.9rem;
          font-weight: 500;
          color: rgba(240,235,222,0.88);
          letter-spacing: 0.02em;
        }

        /* ── MAP SVG ── */
        .lp-map-wrap {
          position: absolute;
          inset: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 5rem 2rem 10rem;
          pointer-events: none;
          z-index: 5;
        }
        .lp-map-wrap svg {
          width: 100%;
          height: 100%;
          max-height: 460px;
          overflow: visible;
        }
        @keyframes lp-route {
          from { stroke-dashoffset: 700; opacity: 0; }
          to   { stroke-dashoffset: 0;   opacity: 1; }
        }
        @keyframes lp-pulse {
          0%, 100% { opacity: 0.65; r: 8; }
          50%       { opacity: 1;    r: 11; }
        }
        @keyframes lp-up {
          from { opacity: 0; transform: translateY(14px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        @keyframes lp-in {
          from { opacity: 0; transform: translateX(22px); }
          to   { opacity: 1; transform: translateX(0); }
        }
        .lp-route {
          stroke-dasharray: 700;
          stroke-dashoffset: 700;
          animation: lp-route 1.8s cubic-bezier(0.4,0,0.2,1) forwards;
        }
        .lp-city-ring { animation: lp-pulse 3.2s ease-in-out infinite; }

        /* ── BOTTOM TEXT ── */
        .lp-headline {
          font-family: 'Cormorant Garamond', Georgia, serif;
          font-size: clamp(2.2rem, 3.2vw, 3.6rem);
          font-weight: 300;
          color: #f0ebe0;
          line-height: 1.08;
          letter-spacing: -0.02em;
          margin-bottom: 1.6rem;
          position: relative;
          z-index: 10;
          animation: lp-up 0.8s ease-out 0.25s both;
        }
        .lp-headline em {
          font-style: italic;
          color: #c9a84c;
        }
        .lp-stats {
          display: flex;
          gap: 0;
          position: relative;
          z-index: 10;
          animation: lp-up 0.8s ease-out 0.45s both;
        }
        .lp-stat {
          padding: 0 1.6rem 0 0;
          margin-right: 1.6rem;
          border-right: 1px solid rgba(201,168,76,0.22);
        }
        .lp-stat:last-child { border-right: none; padding: 0; margin: 0; }
        .lp-stat-val {
          font-family: 'Cormorant Garamond', serif;
          font-size: 1.75rem;
          font-weight: 600;
          color: #c9a84c;
          line-height: 1;
          display: block;
        }
        .lp-stat-lbl {
          font-size: 0.68rem;
          color: rgba(240,235,222,0.42);
          text-transform: uppercase;
          letter-spacing: 0.1em;
          margin-top: 3px;
          display: block;
        }

        /* ── RIGHT PANEL ── */
        .lp-right {
          width: 440px;
          flex-shrink: 0;
          background: #f8f6f1;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 3rem 2.75rem;
          animation: lp-in 0.7s ease-out 0.15s both;
        }
        .lp-form-wrap {
          width: 100%;
          max-width: 340px;
        }
        .lp-form-title {
          font-family: 'Cormorant Garamond', Georgia, serif;
          font-size: 2.4rem;
          font-weight: 300;
          color: #19140d;
          line-height: 1.05;
          letter-spacing: -0.02em;
          margin-bottom: 0.35rem;
        }
        .lp-form-sub {
          font-size: 0.83rem;
          color: #96907f;
          margin-bottom: 2.25rem;
          font-weight: 400;
        }
        .lp-field {
          margin-bottom: 1.15rem;
        }
        .lp-label {
          display: block;
          font-size: 0.68rem;
          font-weight: 500;
          color: #7a7465;
          text-transform: uppercase;
          letter-spacing: 0.09em;
          margin-bottom: 0.45rem;
        }
        .lp-input {
          width: 100%;
          padding: 0.78rem 1rem;
          border: 1.5px solid #e4dfd4;
          border-radius: 10px;
          background: #ffffff;
          color: #19140d;
          font-size: 0.88rem;
          font-family: 'DM Sans', sans-serif;
          outline: none;
          transition: border-color 0.18s ease, box-shadow 0.18s ease;
        }
        .lp-input:focus {
          border-color: #c9a84c;
          box-shadow: 0 0 0 3px rgba(201,168,76,0.13);
        }
        .lp-input::placeholder { color: #c4bfb3; }
        .lp-pw-wrap { position: relative; }
        .lp-pw-wrap .lp-input { padding-right: 2.8rem; }
        .lp-eye {
          position: absolute;
          right: 0.85rem;
          top: 50%;
          transform: translateY(-50%);
          background: none;
          border: none;
          color: #c4bfb3;
          cursor: pointer;
          display: flex;
          padding: 0;
          transition: color 0.14s;
        }
        .lp-eye:hover { color: #7a7465; }
        .lp-error {
          padding: 0.7rem 0.9rem;
          background: #fff6f6;
          border: 1px solid #fecaca;
          border-radius: 9px;
          font-size: 0.81rem;
          color: #dc2626;
          margin-bottom: 0.9rem;
        }
        .lp-btn {
          width: 100%;
          padding: 0.88rem;
          background: linear-gradient(135deg, #c9a84c 0%, #e0c265 100%);
          color: #19140d;
          border: none;
          border-radius: 10px;
          font-size: 0.88rem;
          font-weight: 600;
          font-family: 'DM Sans', sans-serif;
          cursor: pointer;
          transition: transform 0.14s ease, box-shadow 0.14s ease, opacity 0.14s;
          box-shadow: 0 4px 18px rgba(201,168,76,0.32);
          letter-spacing: 0.025em;
          margin-top: 0.4rem;
        }
        .lp-btn:hover:not(:disabled) {
          transform: translateY(-2px);
          box-shadow: 0 8px 28px rgba(201,168,76,0.38);
        }
        .lp-btn:active:not(:disabled) { transform: translateY(0); }
        .lp-btn:disabled { opacity: 0.68; cursor: not-allowed; }
        .lp-footer-txt {
          text-align: center;
          font-size: 0.81rem;
          color: #96907f;
          margin-top: 1.5rem;
        }
        .lp-footer-txt a {
          color: #a88232;
          text-decoration: none;
          font-weight: 500;
        }
        .lp-footer-txt a:hover { text-decoration: underline; }
        .lp-divider {
          display: flex;
          align-items: center;
          gap: 0.75rem;
          margin: 1.5rem 0;
        }
        .lp-divider-line {
          flex: 1;
          height: 1px;
          background: #e4dfd4;
        }
        .lp-divider-text {
          font-size: 0.72rem;
          color: #bfb9aa;
          white-space: nowrap;
        }

        @media (max-width: 880px) {
          .lp-root { flex-direction: column; }
          .lp-left { min-height: 38vh; flex: none; padding: 2rem; }
          .lp-headline { font-size: 2rem; margin-bottom: 1rem; }
          .lp-right { width: 100%; flex: 1; }
          .lp-map-wrap { padding: 4rem 1.5rem 7rem; }
        }
        @media (max-width: 500px) {
          .lp-right { padding: 2.25rem 1.5rem; }
          .lp-left { padding: 1.75rem; }
        }
      `}</style>

      <div className="lp-root">

        {/* ── LEFT: decorative travel panel ── */}
        <div className="lp-left">
          <div className="lp-left-orb1" />
          <div className="lp-left-orb2" />

          {/* Logo */}
          <div className="lp-logo">
            <div className="lp-logo-mark">✦</div>
            <span className="lp-logo-text">Podróżownik</span>
          </div>

          {/* Animated world map */}
          <div className="lp-map-wrap">
            <svg viewBox="0 0 900 560" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
              <defs>
                <pattern id="lp-dots" x="0" y="0" width="28" height="28" patternUnits="userSpaceOnUse">
                  <circle cx="1" cy="1" r="0.9" fill="rgba(201,168,76,0.14)" />
                </pattern>
                <filter id="lp-glow">
                  <feGaussianBlur stdDeviation="2.5" result="blur" />
                  <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
                </filter>
              </defs>

              {/* dot grid */}
              <rect width="900" height="560" fill="url(#lp-dots)" />

              {/* flight routes */}
              {ROUTES.map((r, i) => {
                const f = cityById[r.from]
                const t = cityById[r.to]
                if (!f || !t) return null
                return (
                  <path
                    key={i}
                    d={`M ${f.x} ${f.y} Q ${r.cpx} ${r.cpy} ${t.x} ${t.y}`}
                    fill="none"
                    stroke="rgba(201,168,76,0.48)"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                    className="lp-route"
                    style={{ animationDelay: `${i * 0.28}s` }}
                    filter="url(#lp-glow)"
                  />
                )
              })}

              {/* city nodes */}
              {CITIES.map((city, i) => (
                <g key={city.id} style={{ animation: `lp-up 0.55s ease-out ${0.4 + i * 0.09}s both` }}>
                  <circle
                    cx={city.x} cy={city.y} r="8"
                    fill="none"
                    stroke="rgba(201,168,76,0.28)"
                    strokeWidth="1"
                    className="lp-city-ring"
                    style={{ animationDelay: `${i * 0.38}s` }}
                  />
                  <circle cx={city.x} cy={city.y} r="3.2" fill="#c9a84c" opacity="0.92" filter="url(#lp-glow)" />
                  <text
                    x={city.x}
                    y={city.y - 14}
                    textAnchor="middle"
                    fill="rgba(240,235,222,0.52)"
                    fontSize="8.5"
                    fontFamily="DM Sans, sans-serif"
                    fontWeight="400"
                    letterSpacing="0.06em"
                  >
                    {city.label.toUpperCase()}
                  </text>
                </g>
              ))}
            </svg>
          </div>

          {/* Headline + stats */}
          <div style={{ position: 'relative', zIndex: 10, marginTop: 'auto' }}>
            <p className="lp-headline">
              Świat jest<br /><em>zbyt piękny,</em><br />by siedzieć w miejscu.
            </p>
            <div className="lp-stats">
              <div className="lp-stat">
                <span className="lp-stat-val">58</span>
                <span className="lp-stat-lbl">Krajów</span>
              </div>
              <div className="lp-stat">
                <span className="lp-stat-val">143</span>
                <span className="lp-stat-lbl">Podróży</span>
              </div>
              <div className="lp-stat">
                <span className="lp-stat-val">89k</span>
                <span className="lp-stat-lbl">km</span>
              </div>
            </div>
          </div>
        </div>

        {/* ── RIGHT: login form ── */}
        <div className="lp-right">
          <div className="lp-form-wrap">
            <h1 className="lp-form-title">Zaloguj się</h1>
            <p className="lp-form-sub">Witaj z powrotem, podróżniku.</p>

            <form onSubmit={handleSubmit}>
              <div className="lp-field">
                <label className="lp-label" htmlFor="lp-username">Nazwa użytkownika</label>
                <input
                  id="lp-username"
                  type="text"
                  value={username}
                  onChange={e => setUsernameInput(e.target.value)}
                  className="lp-input"
                  placeholder="np. adam"
                  autoComplete="username"
                  autoFocus
                />
              </div>

              <div className="lp-field">
                <label className="lp-label" htmlFor="lp-password">Hasło</label>
                <div className="lp-pw-wrap">
                  <input
                    id="lp-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    className="lp-input"
                    placeholder="••••••••"
                    autoComplete="current-password"
                  />
                  <button type="button" className="lp-eye" onClick={() => setShowPassword(v => !v)} aria-label="Pokaż/ukryj hasło">
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              {error && <div className="lp-error">{error}</div>}

              <button type="submit" className="lp-btn" disabled={mutation.isPending}>
                {mutation.isPending ? 'Logowanie…' : 'Zaloguj się →'}
              </button>
            </form>

            <div className="lp-divider">
              <div className="lp-divider-line" />
              <span className="lp-divider-text">lub</span>
              <div className="lp-divider-line" />
            </div>

            <p className="lp-footer-txt">
              Nie masz konta?{' '}
              <Link to="/register">Zarejestruj się</Link>
            </p>
          </div>
        </div>

      </div>
    </>
  )
}
