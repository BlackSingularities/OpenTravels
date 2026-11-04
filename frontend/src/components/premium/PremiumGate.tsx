import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Crown, Loader2, LockKeyhole } from 'lucide-react'
import { subscriptionApi, type FeatureKey } from '../../api/subscription'

const featureCopy: Record<FeatureKey, { title: string; text: string }> = {
  ai_editor: { title: 'Edytor AI jest częścią Premium', text: 'Twórz i aktualizuj podróże z dokumentów, zdjęć, biletów i poleceń tekstowych.' },
  planner: { title: 'Generator planów jest częścią Premium', text: 'Buduj spersonalizowane plany na podstawie własnego stylu podróżowania.' },
  bulk_editor: { title: 'Edytor tabelaryczny jest częścią Premium', text: 'Edytuj wiele komórek jak w arkuszu i zapisz cały zestaw zmian jednym kliknięciem.' },
  gpx_editor: { title: 'Zaawansowane GPX jest częścią Premium', text: 'Importuj ślady i opisuj niestandardowe, mieszane odcinki transportu.' },
  ai_summary: { title: 'Podsumowania AI są częścią Premium', text: 'Generuj narracyjne podsumowania i praktyczne wnioski z podróży.' },
  recorder_ai: { title: 'Analiza AI rejestracji jest częścią Premium', text: 'Model AI poprawia rodzaje transportu, nazywa miejsca i zamienia notatki głosowe na wpisy.' },
  statistics: { title: 'Statystyki wymagają konta', text: 'Demo pokazuje możliwości aplikacji, ale prywatne statystyki powstają dopiero na Twoim koncie.' },
}

export function useSubscription() {
  return useQuery({ queryKey: ['subscription', 'me'], queryFn: subscriptionApi.me, staleTime: 30_000 })
}

export default function PremiumGate({ feature, children }: { feature: FeatureKey; children: React.ReactNode }) {
  const { data, isLoading } = useSubscription()
  const [notice, setNotice] = useState<string | null>(null)
  if (isLoading) return <div className="premium-gate-loading"><Loader2 className="app-spin" /> Sprawdzamy dostęp…</div>
  if (data?.features?.[feature]) return <>{children}</>
  const copy = featureCopy[feature]
  const accountOnly = feature === 'statistics'
  return (
    <div className="premium-gate-shell">
      <div className="premium-gate-preview" aria-hidden="true">{children}</div>
      <div className="premium-gate-card" role="status">
        <div className="premium-gate-icon">{accountOnly ? <LockKeyhole /> : <Crown />}</div>
        <span>{accountOnly ? 'WŁASNE KONTO' : 'PODRÓŻOWNIK PREMIUM'}</span>
        <h2>{copy.title}</h2>
        <p>{copy.text}</p>
        {data?.isDemo && <p className="premium-gate-demo">Jesteś w trybie demo — możesz swobodnie obejrzeć pozostałe ekrany aplikacji.</p>}
        <div className="premium-gate-actions">
          <Link to={accountOnly ? '/register' : '/account'}>{accountOnly ? 'Załóż bezpłatne konto' : 'Zobacz plany'}</Link>
          {!accountOnly && <button onClick={async () => {
            const result = await subscriptionApi.checkout('premium')
            setNotice(result.message)
          }}>Wybierz Premium</button>}
        </div>
        {notice && <div className="premium-gate-notice">{notice}</div>}
      </div>
    </div>
  )
}
