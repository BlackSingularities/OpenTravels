import { useEffect, useState } from 'react'
import { useSearchParams, useNavigate, Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { authApi } from '../api/auth'
import { useAuthStore } from '../stores/authStore'
import { CheckCircle, XCircle, Loader, KeyRound, Mail, Eye, EyeOff } from '../components/icons/symbols'
import BrandLogo from '../components/brand/BrandLogo'
import { t } from '../i18n'

type State = 'request' | 'requested' | 'checking' | 'form' | 'success' | 'error'

/** `/forgot-password` asks for a link; `/reset-password?token=…` sets the new password. */
export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token')
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { setToken, setUserInfo } = useAuthStore()
  const [state, setState] = useState<State>(token ? 'checking' : 'request')
  const [message, setMessage] = useState('')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState('')

  useEffect(() => {
    if (!token) return
    authApi.checkResetToken(token)
      .then(data => { setUsername(data.username); setState('form') })
      .catch(err => { setMessage(err.response?.data?.detail || t('Link jest nieprawidłowy albo wygasł.')); setState('error') })
  }, [token])

  const requestLink = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email.trim()) { setFormError(t('Podaj adres email lub nazwę użytkownika')); return }
    setBusy(true); setFormError('')
    try {
      const data = await authApi.forgotPassword(email.trim())
      setMessage(data.message)
      setState('requested')
    } catch (err: any) {
      setFormError(err.response?.data?.detail || t('Nie udało się wysłać prośby — spróbuj za chwilę.'))
    } finally {
      setBusy(false)
    }
  }

  const submitPassword = async (e: React.FormEvent) => {
    e.preventDefault()
    if (password.length < 6) { setFormError(t('Hasło musi mieć co najmniej 6 znaków')); return }
    if (password !== repeat) { setFormError(t('Hasła nie są takie same')); return }
    setBusy(true); setFormError('')
    try {
      const data = await authApi.resetPassword(token!, password)
      setToken(data.access_token)
      const me = await authApi.me()
      setUserInfo({ username: me.username, isAdmin: me.is_admin, userId: me.id })
      queryClient.clear()
      setState('success')
      setTimeout(() => navigate('/', { replace: true }), 1800)
    } catch (err: any) {
      setFormError(err.response?.data?.detail || t('Nie udało się zmienić hasła.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="status-page">
      <div className="status-page-inner">
        <BrandLogo to="/" subtitle={t('Atlas podróży')} />
        <div className="status-card" data-state={state === 'success' || state === 'requested' ? 'success' : state === 'error' ? 'error' : 'loading'}>
          {state === 'checking' && (
            <>
              <span className="status-card-icon"><Loader size={28} className="app-spin" /></span>
              <h2>{t('Sprawdzamy link…')}</h2>
            </>
          )}

          {state === 'request' && (
            <form className="reset-form" onSubmit={requestLink}>
              <span className="status-card-icon"><Mail size={26} /></span>
              <h2>{t('Nie pamiętasz hasła?')}</h2>
              <p>{t('Podaj email albo nazwę użytkownika — wyślemy link do ustawienia nowego hasła.')}</p>
              <input className="input" type="text" value={email} onChange={e => setEmail(e.target.value)}
                placeholder="name@example.com" autoComplete="email" autoFocus />
              {formError && <p className="reset-form-error">{formError}</p>}
              <button className="btn btn-primary status-card-action" disabled={busy}>
                {busy ? t('Wysyłanie…') : t('Wyślij link')}
              </button>
              <Link to="/login" className="reset-form-back">{t('Wróć do logowania')}</Link>
            </form>
          )}

          {state === 'requested' && (
            <>
              <span className="status-card-icon"><CheckCircle size={28} /></span>
              <h2>{t('Sprawdź skrzynkę')}</h2>
              <p>{message}</p>
              <Link to="/login" className="btn-primary status-card-action">{t('Przejdź do logowania')}</Link>
            </>
          )}

          {state === 'form' && (
            <form className="reset-form" onSubmit={submitPassword}>
              <span className="status-card-icon"><KeyRound size={26} /></span>
              <h2>{t('Nowe hasło')}</h2>
              <p>{t('Konto')} <strong>{username}</strong>. {t('Po zmianie wszystkie inne sesje zostaną wylogowane.')}</p>
              <div className="reset-form-pass">
                <input className="input" type={show ? 'text' : 'password'} value={password}
                  onChange={e => setPassword(e.target.value)} placeholder={t('Nowe hasło (min. 6 znaków)')}
                  autoComplete="new-password" autoFocus />
                <button type="button" className="reset-form-eye" onClick={() => setShow(v => !v)}
                  aria-label={show ? t('Ukryj hasło') : t('Pokaż hasło')}>
                  {show ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              <input className="input" type={show ? 'text' : 'password'} value={repeat}
                onChange={e => setRepeat(e.target.value)} placeholder={t('Powtórz hasło')} autoComplete="new-password" />
              {formError && <p className="reset-form-error">{formError}</p>}
              <button className="btn btn-primary status-card-action" disabled={busy}>
                {busy ? t('Zapisywanie…') : t('Ustaw hasło i zaloguj')}
              </button>
            </form>
          )}

          {state === 'success' && (
            <>
              <span className="status-card-icon"><CheckCircle size={28} /></span>
              <h2>{t('Hasło zmienione')}</h2>
              <p>{t('Jesteś zalogowany — za chwilę przeniesiemy Cię na stronę główną.')}</p>
            </>
          )}

          {state === 'error' && (
            <>
              <span className="status-card-icon"><XCircle size={28} /></span>
              <h2>{t('Link nie działa')}</h2>
              <p>{message}</p>
              <Link to="/forgot-password" className="btn-primary status-card-action">{t('Poproś o nowy link')}</Link>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
