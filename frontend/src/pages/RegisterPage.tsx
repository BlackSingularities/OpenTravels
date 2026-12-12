import { useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { authApi } from '../api/auth'
import BrandLogo from '../components/brand/BrandLogo'
import { errorText } from '../features/instance/options'
import { useInstance } from '../hooks/useInstance'
import { t } from '../i18n'
import { useAuthStore } from '../stores/authStore'

/** A new account: by invitation in a household, with approval among independent users. */
export default function RegisterPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const invite = params.get('invite') ?? undefined
  const { data: instance } = useInstance()
  const { setToken, setUserInfo } = useAuthStore()
  const [form, setForm] = useState({ username: '', email: '', password: '', repeat: '' })
  const [problem, setProblem] = useState('')
  const [pending, setPending] = useState(false)
  const set = (patch: Partial<typeof form>) => setForm(f => ({ ...f, ...patch }))

  const byInvite = instance?.registration === 'invite'
  const { data: inviteState } = useQuery({
    queryKey: ['auth', 'invite', invite], queryFn: () => authApi.checkInvite(invite!), enabled: byInvite && !!invite, retry: false,
  })

  const register = useMutation({
    mutationFn: () => authApi.register(form.username, form.email, form.password, invite),
    onSuccess: async data => {
      if (!data.access_token) return setPending(true)
      setToken(data.access_token)
      const me = await authApi.me()
      setUserInfo({ username: me.username, isAdmin: me.is_admin, userId: me.id })
      navigate('/dashboard', { replace: true })
    },
    onError: err => setProblem(errorText(err, t('Nie udało się utworzyć konta.'))),
  })

  if (!instance) return null
  if (instance.registration === 'closed') return <Navigate to="/login" replace />

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setProblem('')
    if (form.password !== form.repeat) return setProblem(t('Hasła nie są takie same.'))
    register.mutate()
  }
  const invalid = byInvite && (!invite || inviteState?.valid === false)

  return (
    <main className="setup setup--narrow">
      <header className="setup-head"><BrandLogo /></header>
      <section className="setup-card">
        {pending ? <>
          <h1>{t('Konto czeka na zatwierdzenie')}</h1>
          <p className="setup-lead">{t('Administrator musi je zatwierdzić. Potem dostaniesz link aktywacyjny.')}</p>
        </> : invalid ? <>
          <h1>{t('Potrzebne jest zaproszenie')}</h1>
          <p className="setup-lead">{t('Ten link jest nieprawidłowy, wygasł albo został już użyty. Poproś administratora o nowy.')}</p>
        </> : (
          <form className="adm-form" onSubmit={submit}>
            <h1>{byInvite ? t('Dołącz do wspólnych podróży') : t('Nowe konto')}</h1>
            <label className="field"><span className="field-label">{t('Nazwa użytkownika')}</span>
              <input required minLength={2} autoComplete="username" autoFocus value={form.username} onChange={e => set({ username: e.target.value })} /></label>
            <label className="field"><span className="field-label">{t('Adres e-mail')}</span>
              <input required type="email" autoComplete="email" value={form.email} onChange={e => set({ email: e.target.value })} /></label>
            <label className="field"><span className="field-label">{t('Hasło (min. {n} znaków)', { n: instance.minPassword })}</span>
              <input required type="password" minLength={instance.minPassword} autoComplete="new-password" value={form.password} onChange={e => set({ password: e.target.value })} /></label>
            <label className="field"><span className="field-label">{t('Powtórz hasło')}</span>
              <input required type="password" autoComplete="new-password" value={form.repeat} onChange={e => set({ repeat: e.target.value })} /></label>
            {problem && <p className="adm-notice adm-notice--bad" role="alert">{problem}</p>}
            <footer className="setup-foot"><button className="btn-primary" disabled={register.isPending}>{t('Utwórz konto')}</button></footer>
          </form>
        )}
        <p className="setup-alt"><Link to="/login">{t('Przejdź do logowania')}</Link></p>
      </section>
    </main>
  )
}
