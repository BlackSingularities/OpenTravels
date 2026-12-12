import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { renderSVG } from 'uqr'
import { devicesApi, type PairingCode } from '../../api/devices'
import { queryKeys } from '../../config/queryKeys'
import { t } from '../../i18n'
import { fmtDateTimeShort } from '../../pages/admin/adminData'
import { errorText } from '../instance/options'

/** Connect a phone with a one-time QR code and disconnect the ones already paired. */
export default function PhonesCard() {
  const qc = useQueryClient()
  const [pairing, setPairing] = useState<PairingCode | null>(null)
  const { data: devices = [] } = useQuery({
    queryKey: queryKeys.devices(), queryFn: devicesApi.list, refetchInterval: pairing ? 3000 : false,
  })
  const create = useMutation({ mutationFn: devicesApi.newCode, onSuccess: setPairing })
  const disconnect = useMutation({
    mutationFn: devicesApi.disconnect,
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.devices() }),
  })

  // The code goes away on its own: once a phone joins or the time is up.
  const newest = Math.max(0, ...devices.map(d => d.id))
  const before = useRef(newest)
  useEffect(() => {
    if (!pairing) before.current = newest
    else if (newest > before.current) setPairing(null)
  }, [newest, pairing])
  useEffect(() => {
    if (!pairing) return
    const timer = setTimeout(() => setPairing(null), Math.max(0, new Date(pairing.expiresAt).getTime() - Date.now()))
    return () => clearTimeout(timer)
  }, [pairing])

  return (
    <section className="account-card">
      <h2>{t('Telefony')}</h2>
      <p>{t('Każdy telefon ma własny klucz, więc można go odłączyć bez zmiany hasła.')}</p>
      {devices.length > 0 && (
        <ul className="device-list">
          {devices.map(d => (
            <li key={d.id}>
              <span>
                <strong>{d.name}</strong>
                <small>{[d.appVersion && t('wersja {v}', { v: d.appVersion }), d.lastSeenAt && t('ostatnio {date}', { date: fmtDateTimeShort(d.lastSeenAt) })].filter(Boolean).join(', ')}</small>
              </span>
              <button type="button" className="btn-quiet" disabled={disconnect.isPending} onClick={() => disconnect.mutate(d.id)}>{t('Odłącz')}</button>
            </li>
          ))}
        </ul>
      )}
      {pairing ? (
        <div className="pairing">
          <div className="pairing-qr" role="img" aria-label={t('Kod QR do połączenia telefonu')}
            dangerouslySetInnerHTML={{ __html: renderSVG(pairing.url, { border: 2 }) }} />
          <div>
            <p>{t('Zeskanuj kod aparatem telefonu. Można też wpisać go w aplikacji:')}</p>
            <output className="pairing-code">{pairing.code}</output>
            <small>{pairing.url.split('/pair#')[0]}<br />{t('Ważny do {date}, działa raz.', { date: fmtDateTimeShort(pairing.expiresAt) })}</small>
          </div>
        </div>
      ) : (
        <button type="button" className="btn-primary" disabled={create.isPending} onClick={() => create.mutate()}>{t('Połącz telefon')}</button>
      )}
      {(create.isError || disconnect.isError) && (
        <p className="adm-notice adm-notice--bad" role="alert">{errorText(create.error ?? disconnect.error, t('Nie udało się połączyć z serwerem.'))}</p>
      )}
    </section>
  )
}
