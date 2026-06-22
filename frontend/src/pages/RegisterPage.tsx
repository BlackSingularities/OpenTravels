import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { authApi } from '../api/auth'
import { useAuthStore } from '../stores/authStore'
import { queryKeys } from '../config/queryKeys'
import { Globe, Eye, EyeOff, CheckCircle } from 'lucide-react'

export default function RegisterPage() {
  const navigate = useNavigate()
  const { setToken, setUserInfo } = useAuthStore()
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

  const mutation = useMutation({
    mutationFn: () => authApi.register(username, email, password),
    onSuccess: async (data) => {
      if (data.access_token) {
        setToken(data.access_token)
        const me = await authApi.me()
        setUserInfo({ username: me.username, isAdmin: me.is_admin, userId: me.id })
        navigate('/', { replace: true })
      } else {
        setPending(true)
      }
    },
    onError: (err: any) => {
      setError(err.response?.data?.detail || err.message || 'Wystąpił błąd')
    },
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (!username || !email || !password) {
      setError('Wypełnij wszystkie pola')
      return
    }
    if (password !== confirmPassword) {
      setError('Hasła się nie zgadzają')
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
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-gray-50 to-primary-50 dark:from-gray-950 dark:to-gray-900 p-4">
        <div className="w-full max-w-sm">
          <div className="card p-8 text-center shadow-xl">
            <div className="inline-flex w-16 h-16 rounded-full bg-green-100 dark:bg-green-900/30 items-center justify-center mb-4">
              <CheckCircle size={32} className="text-green-600 dark:text-green-400" />
            </div>
            <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100 mb-2">Konto założone!</h2>
            <p className="text-gray-600 dark:text-gray-400 text-sm leading-relaxed">
              Twoje konto czeka na zatwierdzenie przez administratora. Po zatwierdzeniu
              otrzymasz email z linkiem aktywacyjnym.
            </p>
            <Link to="/login" className="btn-primary mt-6 inline-flex justify-center w-full py-2.5">
              Wróć do logowania
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-gray-50 to-primary-50 dark:from-gray-950 dark:to-gray-900 p-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <div className="inline-flex w-16 h-16 rounded-2xl bg-gradient-to-br from-primary-500 to-primary-700 items-center justify-center mb-4 shadow-lg shadow-primary-500/20">
            <Globe size={28} className="text-white" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Podróżownik</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            {isFirstUser ? 'Utwórz konto administratora' : 'Zarejestruj się'}
          </p>
        </div>

        <div className="card p-6 shadow-xl shadow-gray-200/50 dark:shadow-black/20">
          {isFirstUser && (
            <div className="mb-4 p-3 rounded-xl bg-primary-50 dark:bg-primary-900/20 border border-primary-100 dark:border-primary-800">
              <p className="text-sm text-primary-700 dark:text-primary-300 font-medium">
                Pierwsze uruchomienie — to konto zostanie administratorem
              </p>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
                Nazwa użytkownika
              </label>
              <input type="text" value={username} onChange={e => setUsername(e.target.value)}
                className="input" placeholder="np. adam" autoComplete="username" autoFocus />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
                Adres email
              </label>
              <input type="email" value={email} onChange={e => setEmail(e.target.value)}
                className="input" placeholder="adres@email.pl" autoComplete="email" />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
                Hasło
              </label>
              <div className="relative">
                <input type={showPassword ? 'text' : 'password'} value={password}
                  onChange={e => setPassword(e.target.value)} className="input pr-10"
                  placeholder="Min. 6 znaków" autoComplete="new-password" />
                <button type="button" onClick={() => setShowPassword(v => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
                Potwierdź hasło
              </label>
              <input type={showPassword ? 'text' : 'password'} value={confirmPassword}
                onChange={e => setConfirmPassword(e.target.value)}
                className="input" placeholder="••••••••" autoComplete="new-password" />
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-100 dark:border-red-800">
                <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
              </div>
            )}

            <button type="submit" disabled={mutation.isPending}
              className="btn-primary w-full justify-center py-2.5 mt-2">
              {mutation.isPending ? 'Tworzenie konta…' : 'Zarejestruj się'}
            </button>
          </form>

          <p className="text-center text-sm text-gray-500 dark:text-gray-400 mt-4">
            Masz już konto?{' '}
            <Link to="/login" className="text-primary-600 dark:text-primary-400 hover:underline font-medium">
              Zaloguj się
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}
