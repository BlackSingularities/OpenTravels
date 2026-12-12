import { useEffect, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { mailboxApi } from '../../api/mailbox'
import { t } from '../../i18n'
import { errorText } from '../instance/options'

/** Microsoft accepts no passwords: the person confirms a short code on Microsoft's own page. */
export default function OutlookConnect({ clientId: stored, onConnected }: { clientId: string; onConnected: () => void }) {
  const [clientId, setClientId] = useState(stored)
  const [pending, setPending] = useState<{ code: string; url: string; interval: number } | null>(null)
  const [error, setError] = useState('')
  const start = useMutation({
    mutationFn: () => mailboxApi.outlookStart(clientId),
    onMutate: () => setError(''),
    onSuccess: setPending,
    onError: e => setError(errorText(e, t('Nie udało się połączyć z serwerem.'))),
  })

  useEffect(() => {
    if (!pending) return
    const timer = setInterval(() => {
      mailboxApi.outlookFinish()
        .then(r => { if (r.connected) { setPending(null); onConnected() } })
        .catch(e => { setPending(null); setError(errorText(e, t('Nie udało się połączyć z serwerem.'))) })
    }, (pending.interval + 1) * 1000)
    return () => clearInterval(timer)
  }, [pending, onConnected])

  if (pending) {
    return (
      <div>
        <p>{t('Otwórz stronę Microsoft, wpisz kod i zgódź się na odczyt poczty. Ta strona sama zauważy połączenie.')}</p>
        <output className="pairing-code">{pending.code}</output>
        <a className="btn-primary" href={pending.url} target="_blank" rel="noopener noreferrer">{t('Otwórz stronę Microsoft')}</a>
      </div>
    )
  }
  return (
    <div>
      <details className="account-help">
        <summary>{t('Skąd wziąć identyfikator aplikacji?')}</summary>
        <ol>
          <li>{t('Wejdź na entra.microsoft.com i wybierz „Rejestracje aplikacji”, potem „Nowa rejestracja”.')}</li>
          <li>{t('Podaj dowolną nazwę i wybierz konta w dowolnym katalogu oraz osobiste konta Microsoft.')}</li>
          <li>{t('W „Uwierzytelnianie” włącz „Zezwalaj na przepływy klientów publicznych”.')}</li>
          <li>{t('Skopiuj „Identyfikator aplikacji (klienta)” ze strony głównej rejestracji.')}</li>
        </ol>
      </details>
      <form className="adm-form" onSubmit={e => { e.preventDefault(); start.mutate() }}>
        <label className="field"><span className="field-label">{t('Identyfikator aplikacji (klienta)')}</span>
          <input required value={clientId} onChange={e => setClientId(e.target.value.trim())} /></label>
        {error && <p className="adm-notice adm-notice--bad" role="alert">{error}</p>}
        <button className="btn-primary" disabled={start.isPending}>{t('Połącz konto Microsoft')}</button>
      </form>
    </div>
  )
}
