import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, CircleDollarSign, Crown, Loader2, Sparkles } from 'lucide-react'
import { subscriptionApi } from '../api/subscription'
import { useSubscription } from '../components/premium/PremiumGate'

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
        <div><span className="account-eyebrow"><Crown /> TWOJE KONTO</span><h2>{status?.planName ?? 'Free'}</h2><p>Plan, funkcje Premium i budżet AI w jednym miejscu.</p></div>
        <div className="account-ai-card">
          <div className="account-ai-head"><span><Sparkles /> Budżet AI</span><strong>{status?.ai.unlimited ? 'Bez limitu' : `$${status?.ai.remainingUsd?.toFixed(2) ?? '0.00'} zostało`}</strong></div>
          {!status?.ai.unlimited && <><div className="account-meter"><i style={{ width: `${usedPct}%` }} /></div><div className="account-meter-meta"><span>Wykorzystano ${status?.ai.usedUsd.toFixed(2)}</span><span>Limit ${status?.ai.limitUsd?.toFixed(2)}</span></div></>}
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
              {plan.id !== 'free' && <><li><Check /> Edytor tabelaryczny i GPX</li><li><Check /> Edytor AI i generator planów</li><li><Check /> ${plan.aiLimitUsd} miesięcznie na AI</li></>}
            </ul>
            <button disabled={status?.tier === plan.id} onClick={async () => { const result = await subscriptionApi.checkout(plan.id); setNotice(result.message); queryClient.invalidateQueries({ queryKey: ['subscription'] }) }}>{status?.tier === plan.id ? 'Aktualny plan' : plan.id === 'free' ? 'Korzystaj bezpłatnie' : 'Wybierz plan'}</button>
          </article>)}
        </div>
        {notice && <div className="account-payment-notice">{notice}</div>}
      </section>
    </div>
  )
}
