import { useState, useEffect } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { authApi } from '../api/auth'
import { useAuthStore } from '../stores/authStore'
import { queryKeys } from '../config/queryKeys'
import { Globe, Eye, EyeOff } from 'lucide-react'

export default function LoginPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { setToken, setUserInfo, token } = useAuthStore()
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
    if (token && !status?.setup_required) {
      navigate('/', { replace: true })
    }
  }, [token, status, navigate])

  const mutation = useMutation({
    mutationFn: () => authApi.login(username, password),
    onSuccess: async (data) => {
      setToken(data.access_token)
      const me = await authApi.me()
      setUserInfo({ username: me.username, isAdmin: me.is_admin, userId: me.id })
      queryClient.invalidateQueries({ queryKey: queryKeys.auth.status() })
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
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-gray-50 to-primary-50 dark:from-gray-950 dark:to-gray-900 p-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <div className="inline-flex w-16 h-16 rounded-2xl bg-gradient-to-br from-primary-500 to-primary-700 items-center justify-center mb-4 shadow-lg shadow-primary-500/20">
            <Globe size={28} className="text-white" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Podróżownik</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">Zaloguj się, aby kontynuować</p>
        </div>

        <div className="card p-6 shadow-xl shadow-gray-200/50 dark:shadow-black/20">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
                Nazwa użytkownika
              </label>
              <input type="text" value={username} onChange={e => setUsernameInput(e.target.value)}
                className="input" placeholder="np. adam" autoComplete="username" autoFocus />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
                Hasło
              </label>
              <div className="relative">
                <input type={showPassword ? 'text' : 'password'} value={password}
                  onChange={e => setPassword(e.target.value)} className="input pr-10"
                  placeholder="••••••••" autoComplete="current-password" />
                <button type="button" onClick={() => setShowPassword(v => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300">
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-100 dark:border-red-800">
                <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
              </div>
            )}

            <button type="submit" disabled={mutation.isPending}
              className="btn-primary w-full justify-center py-2.5 mt-2">
              {mutation.isPending ? 'Logowanie…' : 'Zaloguj się'}
            </button>
          </form>

          <p className="text-center text-sm text-gray-500 dark:text-gray-400 mt-4">
            Nie masz konta?{' '}
            <Link to="/register" className="text-primary-600 dark:text-primary-400 hover:underline font-medium">
              Zarejestruj się
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}
