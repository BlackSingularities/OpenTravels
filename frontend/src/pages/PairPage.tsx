import { useQuery } from '@tanstack/react-query'
import BrandLogo from '../components/brand/BrandLogo'
import { API_BASE, BASE_PATH } from '../config/env'
import { t } from '../i18n'

/** What the phone's camera opens from the pairing QR code. */
export default function PairPage() {
  const code = window.location.hash.slice(1)
  const server = window.location.origin + BASE_PATH.replace(/\/$/, '')
  const release = useQuery({
    queryKey: ['app-release', code], enabled: !!code, retry: false,
    queryFn: async () => {
      const r = await fetch(`${API_BASE}/app/latest?code=${encodeURIComponent(code)}`)
      if (!r.ok) throw new Error(String(r.status))
      return await r.json() as { versionName: string }
    },
  })

  return (
    <main className="setup setup--narrow">
      <header className="setup-head"><BrandLogo /></header>
      <section className="setup-card adm-form">
        <h1>{t('Połącz telefon')}</h1>
        {code ? <>
          <p className="setup-lead">{t('Otwórz tę stronę na telefonie, który chcesz połączyć.')}</p>
          <a className="btn-primary" href={`opentravels://pair?${new URLSearchParams({ server, code })}`}>{t('Otwórz w aplikacji')}</a>
          {release.data && <a className="btn-secondary" href={`${API_BASE}/app/download?code=${encodeURIComponent(code)}`}>{t('Pobierz aplikację {v}', { v: release.data.versionName })}</a>}
          <p className="setup-lead">{t('Kod do wpisania ręcznie: {code}', { code })}<br />{server}</p>
        </> : <p className="setup-lead">{t('Wygeneruj kod w ustawieniach konta, w części „Telefony”.')}</p>}
      </section>
    </main>
  )
}
