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
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-gray-50 to-primary-50 dark:from-gray-950 dark:to-gray-900 p-4">
      <div className="w-full max-w-sm">
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 20 }}>
          <BrandLogo to="/" subtitle="TWÓJ ATLAS PODRÓŻY" />
        </div>
        <div className="card p-8 text-center shadow-xl">
          {state === 'loading' && (
            <>
              <div className="inline-flex w-16 h-16 rounded-full bg-primary-100 dark:bg-primary-900/30 items-center justify-center mb-4">
                <Loader size={32} className="text-primary-600 animate-spin" />
              </div>
              <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100">Aktywacja konta…</h2>
            </>
          )}

          {state === 'success' && (
            <>
              <div className="inline-flex w-16 h-16 rounded-full bg-green-100 dark:bg-green-900/30 items-center justify-center mb-4">
                <CheckCircle size={32} className="text-green-600 dark:text-green-400" />
              </div>
              <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100 mb-2">Konto aktywowane!</h2>
              <p className="text-gray-600 dark:text-gray-400 text-sm">Zaraz zostaniesz przekierowany…</p>
            </>
          )}

          {state === 'error' && (
            <>
              <div className="inline-flex w-16 h-16 rounded-full bg-red-100 dark:bg-red-900/30 items-center justify-center mb-4">
                <XCircle size={32} className="text-red-600 dark:text-red-400" />
              </div>
              <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100 mb-2">Błąd aktywacji</h2>
              <p className="text-gray-600 dark:text-gray-400 text-sm mb-6">{errorMsg}</p>
              <Link to="/login" className="btn-primary inline-flex justify-center w-full py-2.5">
                Wróć do logowania
              </Link>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
