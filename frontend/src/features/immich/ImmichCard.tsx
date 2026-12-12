import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { libraryApi, type LibraryStatus } from '../../api/library'
import { confirm } from '../../components/ui/confirm'
import { t, tn } from '../../i18n'
import AdminPanel from '../../pages/admin/AdminPanel'
import { fmtDateTimeShort, fmtNum } from '../../pages/admin/adminData'
import { errorText } from '../instance/options'

const EMPTY = { url: '', key: '', label: '' }

/** Photos shown straight from an Immich server. */
export default function ImmichCard() {
  const qc = useQueryClient()
  const [form, setForm] = useState<typeof EMPTY | null>(null)
  const { data } = useQuery<LibraryStatus>({
    queryKey: ['library', 'status'],
    queryFn: libraryApi.status,
    refetchInterval: q => (q.state.data?.scan.running ? 1200 : false),
  })
  const refresh = () => { for (const key of ['library', 'photos', 'map']) qc.invalidateQueries({ queryKey: [key] }) }
  const connect = useMutation({ mutationFn: libraryApi.connectImmich, onSuccess: () => { setForm(null); refresh() } })
  const sync = useMutation({ mutationFn: (id: string) => libraryApi.scan([id]), onSuccess: refresh })
  const remove = useMutation({ mutationFn: libraryApi.removeFolder, onSuccess: refresh })
  if (!data) return null

  const servers = data.folders.filter(f => f.kind === 'immich')
  const field = (key: keyof typeof EMPTY, label: string, more: React.InputHTMLAttributes<HTMLInputElement>) => (
    <label className="field"><span className="field-label">{label}</span>
      <input value={form?.[key] ?? ''} onChange={e => setForm({ ...(form ?? EMPTY), [key]: e.target.value })} {...more} /></label>
  )
  return (
    <AdminPanel title="Immich" aside={!form && (
      <button type="button" className="btn-secondary" onClick={() => setForm(EMPTY)}>{t('Podłącz serwer')}</button>
    )}>
      <p className="adm-hint">{t('Zdjęcia zostają w Immich. Aplikacja pokazuje tylko te z dni podróży, zrobione do 200 km od jej miejsc, i sprawdza nowe co 6 godzin.')}</p>
      {servers.length > 0 && (
        <ul className="lib-folders">
          {servers.map(s => (
            <li key={s.id} className="lib-folder">
              <div className="lib-folder-main"><strong>{s.label}</strong><code>{s.path}</code></div>
              <span className="lib-folder-meta num">{fmtNum(s.items)} {tn(s.items, 'zdjęcie', 'zdjęcia', 'zdjęć')}</span>
              {s.lastScanAt && <span className="lib-folder-meta">{fmtDateTimeShort(s.lastScanAt)}</span>}
              <button type="button" className="btn-secondary" disabled={data.scan.running} onClick={() => sync.mutate(s.id)}>
                {data.scan.running ? t('Sprawdzanie…') : t('Sprawdź teraz')}</button>
              <button type="button" className="btn-secondary" onClick={async () => {
                if (await confirm(t('Zdjęcia w Immich pozostaną bez zmian. Znikną tylko z tej aplikacji.'), { title: t('Odłączyć ten serwer Immich?'), confirmLabel: t('Odłącz'), cancelLabel: t('Anuluj') })) remove.mutate(s.id)
              }}>{t('Odłącz')}</button>
            </li>
          ))}
        </ul>
      )}
      {servers.length > 0 && data.scan.error && <p className="adm-notice adm-notice--bad">{data.scan.error}</p>}
      {form && (
        <form className="adm-form" onSubmit={e => { e.preventDefault(); connect.mutate(form) }}>
          {field('url', t('Adres serwera'), { required: true, type: 'url', placeholder: 'http://192.168.1.10:2283' })}
          {field('key', t('Klucz API'), { required: true, type: 'password', autoComplete: 'new-password' })}
          <p className="adm-hint">{t('Klucz utworzysz w Immich: Ustawienia konta → Klucze API. Wystarczą uprawnienia asset.read, asset.view i asset.download.')}</p>
          {field('label', t('Nazwa w aplikacji'), { placeholder: 'Immich' })}
          {connect.error && <p className="adm-notice adm-notice--bad" role="alert">{errorText(connect.error, t('Nie udało się połączyć'))}</p>}
          <div className="adm-form-actions">
            <button className="btn-primary" disabled={connect.isPending}>{connect.isPending ? t('Sprawdzanie…') : t('Podłącz')}</button>
            <button type="button" className="btn-secondary" onClick={() => setForm(null)}>{t('Anuluj')}</button>
          </div>
        </form>
      )}
    </AdminPanel>
  )
}
