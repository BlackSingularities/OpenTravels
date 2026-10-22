import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, CircleDollarSign, Crown, Loader2, Sparkles } from 'lucide-react'
import { subscriptionApi } from '../api/subscription'
import { useSubscription } from '../components/premium/PremiumGate'
import { formatAiCredits, usdToAiCredits } from '../utils/aiCredits'
import { authApi } from '../api/auth'
import { useAuthStore } from '../stores/authStore'

export default function AccountPage() {
  const queryClient = useQueryClient()
  const { data: status, isLoading: statusLoading } = useSubscription()
  const { data: plans = [], isLoading: plansLoading } = useQuery({ queryKey: ['subscription', 'plans'], queryFn: subscriptionApi.plans })
  const [notice, setNotice] = useState<string | null>(null)
  const usedPct = status?.ai.limitUsd ? Math.min(100, status.ai.usedUsd / status.ai.limitUsd * 100) : 0
  const renewDate = status?.ai.renewsAt ? new Date(status.ai.renewsAt).toLocaleDateString('pl-PL') : '—'

  if (statusLoading || plansLoading) return <div className="account-loading"><Loader2 className="app-spin" /><strong>Ładujemy plan i wykorzystanie AI</strong><span>Sprawdzamy bieżący okres rozliczeniowy…</span></div>

  return (
    <div className="account-page">
      <section className="account-hero">
        <div><span className="account-eyebrow"><Crown /> TWOJE KONTO</span><h2>{status?.planName ?? 'Free'}</h2><p>Plan, funkcje Premium i kredyty AI w jednym miejscu.</p></div>
        <div className="account-ai-card">
          <div className="account-ai-head"><span><Sparkles /> Kredyty AI</span><strong>{status?.ai.unlimited ? 'Bez limitu' : `${formatAiCredits(status?.ai.remainingUsd)} zostało`}</strong></div>
          {!status?.ai.unlimited && <><div className="account-meter"><i style={{ width: `${usedPct}%` }} /></div><div className="account-meter-meta"><span>Wykorzystano {formatAiCredits(status?.ai.usedUsd)}</span><span>Limit {formatAiCredits(status?.ai.limitUsd)}</span></div></>}
          <small>Limit odnawia się automatycznie {renewDate}.</small>
        </div>
      </section>

      <section className="account-pricing">
        <div className="account-section-head"><span>PLANY</span><h3>Wybierz przestrzeń dla swoich podróży</h3><p>Płatności są jeszcze w przygotowaniu. Administrator może już nadawać plany testowe.</p></div>
        <div className="account-plan-grid">
          {plans.map(plan => <article key={plan.id} className={`account-plan${status?.tier === plan.id ? ' current' : ''}`}>
            {status?.tier === plan.id && <b>Twój plan</b>}
            <div className="account-plan-icon">{plan.id === 'free' ? <CircleDollarSign /> : <Crown />}</div>
            <h4>{plan.name}</h4><div className="account-price"><strong>{plan.pricePln.toFixed(2).replace('.', ',')} zł</strong><span>/ miesiąc</span></div>
            <ul><li><Check /> Prywatny atlas podróży</li><li><Check /> Zwykły edytor</li>
              {plan.id !== 'free' && <><li><Check /> Edytor tabelaryczny i GPX</li><li><Check /> Edytor AI i generator planów</li><li><Check /> {usdToAiCredits(plan.aiLimitUsd).toLocaleString('pl-PL')} kredytów AI miesięcznie</li></>}
            </ul>
            <button disabled={status?.tier === plan.id} onClick={async () => { const result = await subscriptionApi.checkout(plan.id); setNotice(result.message); queryClient.invalidateQueries({ queryKey: ['subscription'] }) }}>{status?.tier === plan.id ? 'Aktualny plan' : plan.id === 'free' ? 'Korzystaj bezpłatnie' : 'Wybierz plan'}</button>
          </article>)}
        </div>
        {notice && <div className="account-payment-notice">{notice}</div>}
      </section>

      <ChangePasswordSection />
    </div>
  )
}

function ChangePasswordSection() {
  const { setToken, isDemo } = useAuthStore()
  const [form, setForm] = useState({ current: '', next: '', repeat: '' })
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  if (isDemo) return null

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (form.next.length < 6) return setResult({ ok: false, text: 'Nowe hasło musi mieć co najmniej 6 znaków.' })
    if (form.next !== form.repeat) return setResult({ ok: false, text: 'Hasła nie są takie same.' })
    setBusy(true)
    try {
      const data = await authApi.changePassword(form.current, form.next)
      setToken(data.access_token)
      setForm({ current: '', next: '', repeat: '' })
      setResult({ ok: true, text: 'Hasło zmienione. Pozostałe urządzenia zostały wylogowane.' })
    } catch (err: any) {
      setResult({ ok: false, text: err.response?.data?.detail || 'Nie udało się zmienić hasła.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="account-security">
      <div className="account-section-head"><span>BEZPIECZEŃSTWO</span><h4>Zmiana hasła</h4><p>Po zmianie hasła wszystkie inne sesje zostaną wylogowane.</p></div>
      <form className="account-security-form" onSubmit={submit}>
        <input className="input" type="password" placeholder="Obecne hasło" autoComplete="current-password"
          value={form.current} onChange={e => setForm(f => ({ ...f, current: e.target.value }))} />
        <input className="input" type="password" placeholder="Nowe hasło" autoComplete="new-password"
          value={form.next} onChange={e => setForm(f => ({ ...f, next: e.target.value }))} />
        <input className="input" type="password" placeholder="Powtórz nowe hasło" autoComplete="new-password"
          value={form.repeat} onChange={e => setForm(f => ({ ...f, repeat: e.target.value }))} />
        <button className="btn btn-primary" disabled={busy || !form.current || !form.next}>{busy ? 'Zapisywanie…' : 'Zmień hasło'}</button>
      </form>
      {result && <div className={`account-security-result account-security-result--${result.ok ? 'ok' : 'err'}`}>{result.text}</div>}
    </section>
  )
}
