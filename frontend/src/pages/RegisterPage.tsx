import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, Check, CheckCircle, Eye, EyeOff, LockKeyhole, Mail, Map, Route, Sparkles, UserPlus } from 'lucide-react'
import { authApi } from '../api/auth'
import { useAuthStore } from '../stores/authStore'
import { queryKeys } from '../config/queryKeys'
import BrandLogo from '../components/brand/BrandLogo'
import './register.css'

export default function RegisterPage() {
  const navigate = useNavigate()
  const { setToken, setUserInfo, token, isDemo } = useAuthStore()
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  const { data: status } = useQuery({
    queryKey: queryKeys.auth.status(),
    queryFn: authApi.status,
    staleTime: Infinity,
  })

  const isFirstUser = status?.setup_required

  useEffect(() => {
    if (token && !isDemo && !isFirstUser) navigate('/dashboard', { replace: true })
  }, [token, isDemo, isFirstUser, navigate])

  const mutation = useMutation({
    mutationFn: () => authApi.register(username, email, password),
    onSuccess: async (data) => {
      if (data.access_token) {
        setToken(data.access_token)
        const me = await authApi.me()
        setUserInfo({ username: me.username, isAdmin: me.is_admin, userId: me.id })
        navigate('/dashboard', { replace: true })
      } else {
        setPending(true)
      }
    },
    onError: (err: any) => {
      setError(err.response?.data?.detail || err.message || 'Nie udało się utworzyć konta')
    },
  })

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    setError('')
    if (!username || !email || !password || !confirmPassword) {
      setError('Wypełnij wszystkie pola')
      return
    }
    if (password !== confirmPassword) {
      setError('Hasła nie są identyczne')
      return
    }
    if (password.length < 6) {
      setError('Hasło musi mieć co najmniej 6 znaków')
      return
    }
    mutation.mutate()
  }

  if (pending) {
    return (
      <main className="register-page register-page-success">
        <div className="register-success-card">
          <span className="register-success-icon"><CheckCircle /></span>
          <span className="register-eyebrow">KONTO UTWORZONE</span>
          <h1>Jeszcze jeden krok.</h1>
          <p>Twoje konto czeka na zatwierdzenie. Po aktywacji otrzymasz wiadomość z linkiem i od razu zaczniesz zapisywać swoje podróże.</p>
          <Link to="/login" className="register-submit">Przejdź do logowania <ArrowRight /></Link>
          <Link to="/" className="register-back"><ArrowLeft /> Wróć na stronę główną</Link>
        </div>
      </main>
    )
  }

  return (
    <main className="register-page">
      <div className="register-atmosphere" aria-hidden="true"><i /><i /><i /><i /><i /></div>
      <section className="register-story">
        <Link to="/" className="register-brand"><BrandLogo inverted subtitle="TWÓJ ATLAS PODRÓŻY" /></Link>
        <div className="register-story-copy">
          <span className="register-eyebrow"><Sparkles /> BEZPŁATNY START</span>
          <h1>Twoje podróże.<br /><em>Wreszcie połączone.</em></h1>
          <p>Od pierwszego biletu po ostatnie zdjęcie — zachowuj trasy, miejsca, koszty i wspomnienia w jednym spójnym atlasie.</p>
          <div className="register-benefits">
            <div><span><Route /></span><p><strong>Jedna chronologia</strong><small>Transport, noclegi i aktywności zawsze we właściwym dniu.</small></p></div>
            <div><span><Map /></span><p><strong>Mapa całej podróży</strong><small>Punkty, trasy GPX i odwiedzone miejsca w jednym widoku.</small></p></div>
            <div><span><LockKeyhole /></span><p><strong>Pełna kontrola</strong><small>Zacznij bez karty i wybierz dodatkowe narzędzia, kiedy będą potrzebne.</small></p></div>
          </div>
        </div>
        <div className="register-story-foot"><i /><span>ZAPISUJ</span><i /><span>ANALIZUJ</span><i /><span>PLANUJ</span></div>
      </section>

      <section className="register-form-side">
        <div className="register-mobile-head"><Link to="/"><BrandLogo /></Link></div>
        <div className="register-form-card">
          <Link to="/" className="register-back"><ArrowLeft /> Wróć</Link>
          <span className="register-eyebrow">{isFirstUser ? 'KONFIGURACJA APLIKACJI' : 'NOWE KONTO'}</span>
          <h2>{isFirstUser ? 'Utwórz konto administratora' : 'Zacznij od własnej podróży.'}</h2>
          <p className="register-lead">Bezpłatne konto daje dostęp do klasycznego edytora, mapy, galerii i pełnego zapisu podróży.</p>

          {isFirstUser && <div className="register-setup-note"><Sparkles /><span><strong>Pierwsze uruchomienie</strong>To konto otrzyma uprawnienia administratora.</span></div>}

          <form onSubmit={handleSubmit} className="register-form">
            <label>
              <span>Nazwa użytkownika</span>
              <div className="register-input"><UserPlus /><input type="text" value={username} onChange={event => setUsername(event.target.value)} placeholder="np. adam" autoComplete="username" autoFocus /></div>
            </label>
            <label>
              <span>Adres e-mail</span>
              <div className="register-input"><Mail /><input type="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="adres@email.pl" autoComplete="email" /></div>
            </label>
            <div className="register-password-grid">
              <label>
                <span>Hasło</span>
                <div className="register-input"><LockKeyhole /><input type={showPassword ? 'text' : 'password'} value={password} onChange={event => setPassword(event.target.value)} placeholder="Min. 6 znaków" autoComplete="new-password" /><button type="button" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? 'Ukryj hasło' : 'Pokaż hasło'}>{showPassword ? <EyeOff /> : <Eye />}</button></div>
              </label>
              <label>
                <span>Powtórz hasło</span>
                <div className="register-input"><Check /><input type={showPassword ? 'text' : 'password'} value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} placeholder="Powtórz hasło" autoComplete="new-password" /></div>
              </label>
            </div>

            {error && <div className="register-error" role="alert">{error}</div>}

            <button type="submit" disabled={mutation.isPending} className="register-submit">
              {mutation.isPending ? 'Tworzenie konta…' : 'Utwórz bezpłatne konto'} <ArrowRight />
            </button>
          </form>

          <p className="register-login">Masz już konto? <Link to="/login">Zaloguj się</Link></p>
          <small className="register-legal">Tworząc konto, akceptujesz zasady korzystania z aplikacji i <Link to="/privacy">politykę prywatności</Link>.</small>
        </div>
      </section>
    </main>
  )
}
