import { useEffect, useState } from 'react'
import { useSearchParams, useNavigate, Link } from 'react-router-dom'
import { authApi } from '../api/auth'
import { useAuthStore } from '../stores/authStore'
import { CheckCircle, XCircle, Loader } from 'lucide-react'
import BrandLogo from '../components/brand/BrandLogo'

export default function ActivatePage() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { setToken, setUserInfo } = useAuthStore()
  const [state, setState] = useState<'loading' | 'success' | 'error'>('loading')
  const [errorMsg, setErrorMsg] = useState('')

  useEffect(() => {
    const token = searchParams.get('token')
    if (!token) {
      setState('error')
      setErrorMsg('Brak tokenu aktywacyjnego w linku.')
      return
    }
    authApi.activate(token)
      .then(async (data) => {
        setToken(data.access_token)
        const me = await authApi.me()
        setUserInfo({ username: me.username, isAdmin: me.is_admin, userId: me.id })
        setState('success')
        setTimeout(() => navigate('/', { replace: true }), 2000)
      })
      .catch((err) => {
        setState('error')
        setErrorMsg(err.response?.data?.detail || 'Nieprawidłowy lub wygasły link aktywacyjny.')
      })
  }, [])

  return (
    <div className="status-page">
      <div className="status-page-inner">
        <BrandLogo to="/" subtitle="Atlas podróży" />
        <div className="status-card" data-state={state}>
          {state === 'loading' && (
            <>
              <span className="status-card-icon"><Loader size={28} className="app-spin" /></span>
              <h2>Aktywujemy konto…</h2>
            </>
          )}
          {state === 'success' && (
            <>
              <span className="status-card-icon"><CheckCircle size={28} /></span>
              <h2>Konto aktywne</h2>
              <p>Za chwilę przeniesiemy Cię na stronę główną.</p>
            </>
          )}
          {state === 'error' && (
            <>
              <span className="status-card-icon"><XCircle size={28} /></span>
              <h2>Nie udało się aktywować konta</h2>
              <p>{errorMsg}</p>
              <Link to="/login" className="btn-primary status-card-action">Przejdź do logowania</Link>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
