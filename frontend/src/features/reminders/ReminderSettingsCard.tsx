import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { remindersApi, type PushTarget, type ReminderKind, type ReminderPrefs, type ReminderSettings } from '../../api/reminders'
import { queryKeys } from '../../config/queryKeys'
import { t } from '../../i18n'
import { errorText, TIMEZONES } from '../instance/options'
import { leadLabel, REMINDER_KINDS } from './kinds'

const PUSH: Record<PushTarget['type'], { name: string; url: string; token: string }> = {
  ntfy: { name: 'ntfy', url: 'https://ntfy.sh/moj-temat', token: t('Token dostępu (gdy temat jest chroniony)') },
  gotify: { name: 'Gotify', url: 'https://gotify.example.com', token: t('Token aplikacji') },
  webhook: { name: 'Webhook', url: 'https://example.com/hook', token: t('Token Bearer (opcjonalny)') },
}

const toBody = ({ kinds, checkin, quiet, timezone, email, phone, push }: ReminderSettings): ReminderPrefs => ({ kinds, checkin, quiet, timezone, email, phone, push })

function Test({ channel, dirty }: { channel: string; dirty: boolean }) {
  const test = useMutation({ mutationFn: () => remindersApi.test(channel) })
  return (
    <>
      <button type="button" className="btn-quiet" disabled={dirty || test.isPending} title={dirty ? t('Najpierw zapisz zmiany') : undefined} onClick={() => test.mutate()}>{t('Wyślij próbne')}</button>
      {test.isSuccess && <small role="status">{t('Wysłano')}</small>}
      {test.isError && <small className="is-bad" role="alert">{errorText(test.error, t('Nie udało się wysłać.'))}</small>}
    </>
  )
}

function Form({ start }: { start: ReminderSettings }) {
  const qc = useQueryClient()
  const [form, setForm] = useState(start)
  const [airline, setAirline] = useState({ code: '', hours: '' })
  const [dirty, setDirty] = useState(false)
  const set = (patch: Partial<ReminderSettings>) => { setDirty(true); setForm(f => ({ ...f, ...patch })) }
  const save = useMutation({
    mutationFn: () => remindersApi.saveSettings(toBody(form)),
    onSuccess: data => {
      qc.setQueryData(queryKeys.reminders.settings(), data)
      void qc.invalidateQueries({ queryKey: queryKeys.reminders.list() })
      setForm(data)
      setDirty(false)
    },
  })
  const setPush = (n: number, patch: Partial<PushTarget>) => set({ push: form.push.map((p, i) => i === n ? { ...p, ...patch } : p) })
  const addAirline = () => {
    if (!/^[A-Z0-9]{2}$/.test(airline.code) || !Number(airline.hours)) return
    set({ checkin: { ...form.checkin, [airline.code]: Number(airline.hours) } })
    setAirline({ code: '', hours: '' })
  }
  const dropAirline = (code: string) => {
    const next = { ...form.checkin }
    delete next[code]
    set({ checkin: next })
  }

  return (
    <form className="adm-form" onSubmit={e => { e.preventDefault(); save.mutate() }}>
      <fieldset className="remind-kinds">
        <legend className="field-label">{t('O czym i kiedy')}</legend>
        {(Object.keys(REMINDER_KINDS) as ReminderKind[]).map(kind => {
          const { label, leads } = REMINDER_KINDS[kind]
          const rule = form.kinds[kind]
          const change = (patch: Partial<typeof rule>) => set({ kinds: { ...form.kinds, [kind]: { ...rule, ...patch } } })
          return (
            <div key={kind}>
              <label><input type="checkbox" role="switch" className="switch" checked={rule.on} onChange={e => change({ on: e.target.checked })} />{label}</label>
              <select className="field-select" disabled={!rule.on} value={rule.lead} aria-label={t('Wyprzedzenie: {name}', { name: label })} onChange={e => change({ lead: Number(e.target.value) })}>
                {[...new Set([...leads, rule.lead])].sort((a, b) => a - b).map(h => <option key={h} value={h}>{leadLabel(h)}</option>)}
              </select>
            </div>
          )
        })}
      </fieldset>

      <details className="account-help">
        <summary>{t('Kiedy otwiera się odprawa')}</summary>
        <p>{t('Godziny przed odlotem według linii; pozostałe {n} h. Przewoźnicy je zmieniają, więc możesz wpisać własne. Godzina podana przy locie jest ważniejsza.', { n: form.defaultCheckin })}</p>
        <p className="remind-airlines">{Object.entries({ ...form.airlines, ...form.checkin }).sort().map(([code, hours]) => (
          code in form.checkin
            ? <button key={code} type="button" className="is-own" title={t('Usuń własną regułę')} onClick={() => dropAirline(code)}>{code} {hours} h ×</button>
            : <span key={code}>{code} {hours} h</span>
        ))}</p>
        <div className="remind-add">
          <input aria-label={t('Kod linii')} placeholder="LO" maxLength={2} value={airline.code} onChange={e => setAirline(a => ({ ...a, code: e.target.value.toUpperCase() }))} />
          <input type="number" min={1} max={2000} aria-label={t('Godzin przed odlotem')} placeholder="24" value={airline.hours} onChange={e => setAirline(a => ({ ...a, hours: e.target.value }))} />
          <button type="button" className="btn-secondary" onClick={addAirline}>{t('Dodaj regułę')}</button>
        </div>
      </details>

      <label className="field"><span className="field-label">{t('Twoja strefa czasowa')}</span>
        <select value={form.timezone} onChange={e => set({ timezone: e.target.value })}>
          <option value="">{t('jak w aplikacji ({zone})', { zone: form.homeTimezone })}</option>
          {TIMEZONES.map(z => <option key={z} value={z}>{z}</option>)}
        </select></label>
      <div className="field"><span className="field-label">{t('Godziny ciszy')}</span>
        <span className="remind-quiet">
          <input type="checkbox" role="switch" className="switch" aria-label={t('Godziny ciszy')} checked={form.quiet.on} onChange={e => set({ quiet: { ...form.quiet, on: e.target.checked } })} />
          <input type="time" required disabled={!form.quiet.on} aria-label={t('Od')} value={form.quiet.from} onChange={e => set({ quiet: { ...form.quiet, from: e.target.value } })} />
          <input type="time" required disabled={!form.quiet.on} aria-label={t('Do')} value={form.quiet.to} onChange={e => set({ quiet: { ...form.quiet, to: e.target.value } })} />
        </span></div>
      <p className="adm-hint">{t('W godzinach ciszy powiadomienie czeka do ich końca, chyba że byłoby już za późno.')}</p>

      <fieldset className="remind-kinds">
        <legend className="field-label">{t('Gdzie powiadamiać')}</legend>
        {form.phoneReady && (
          <div>
            <label><input type="checkbox" role="switch" className="switch" checked={form.phone} onChange={e => set({ phone: e.target.checked })} />{t('Telefon z aplikacją')}</label>
            <small>{t('działa także bez internetu')}</small>
          </div>
        )}
        {form.mailReady ? (
          <div>
            <label><input type="checkbox" role="switch" className="switch" checked={form.email} onChange={e => set({ email: e.target.checked })} />{t('E-mail: {address}', { address: form.address })}</label>
            {form.email && <Test channel="email" dirty={dirty} />}
            {form.emailError && <small className="is-bad">{t(form.emailError)}</small>}
          </div>
        ) : <p className="adm-hint">{t('E-mail będzie dostępny, gdy administrator skonfiguruje wysyłkę poczty.')}</p>}
        {form.push.map((p, n) => (
          <div className="remind-push" key={p.id || n}>
            <label><input type="checkbox" role="switch" className="switch" checked={p.on} onChange={e => setPush(n, { on: e.target.checked })} />{PUSH[p.type].name}</label>
            <input type="url" required aria-label={t('Adres')} placeholder={PUSH[p.type].url} value={p.url} onChange={e => setPush(n, { url: e.target.value })} />
            <input type="password" autoComplete="new-password" aria-label={PUSH[p.type].token} placeholder={p.hasToken ? t('zapisane, wpisz, aby zmienić') : PUSH[p.type].token} value={p.token ?? ''} onChange={e => setPush(n, { token: e.target.value })} />
            {p.id && p.on && <Test channel={p.id} dirty={dirty} />}
            <button type="button" className="btn-quiet" onClick={() => set({ push: form.push.filter((_, i) => i !== n) })}>{t('Usuń')}</button>
            {p.error && <small className="is-bad">{t(p.error)}</small>}
          </div>
        ))}
        <span className="remind-add">
          {(Object.keys(PUSH) as PushTarget['type'][]).map(type => (
            <button key={type} type="button" className="btn-quiet" onClick={() => set({ push: [...form.push, { id: '', type, url: '', on: true }] })}>+ {PUSH[type].name}</button>
          ))}
        </span>
      </fieldset>
      {save.isError && <p className="adm-notice adm-notice--bad" role="alert">{errorText(save.error, t('Nie udało się zapisać.'))}</p>}
      <button className="btn-primary" disabled={save.isPending || !dirty}>{save.isPending ? t('Zapisywanie…') : t('Zapisz')}</button>
    </form>
  )
}

export default function ReminderSettingsCard() {
  const { data } = useQuery({ queryKey: queryKeys.reminders.settings(), queryFn: remindersApi.settings })
  const { hash } = useLocation()
  const ref = useRef<HTMLElement>(null)
  const ready = !!data
  useEffect(() => { if (ready && hash === '#reminders') ref.current?.scrollIntoView({ block: 'start' }) }, [ready, hash])
  if (!data) return null
  return (
    <section className="account-card" id="reminders" ref={ref}>
      <h2>{t('Przypomnienia')}</h2>
      <p>{t('Każda osoba ma własne ustawienia. Lista w aplikacji działa zawsze, także bez włączonych powiadomień.')}</p>
      <Form start={data} />
    </section>
  )
}
