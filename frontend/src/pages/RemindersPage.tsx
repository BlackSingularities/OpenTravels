import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { remindersApi, type Reminder, type ReminderKind, type ReminderStatus } from '../api/reminders'
import AppIcon from '../components/icons/AppIcon'
import EmptyState from '../components/ui/EmptyState'
import OperationAlert from '../components/ui/OperationAlert'
import PageBar from '../components/ui/PageBar'
import FilterBar, { FilterPill, FilterSearch } from '../components/ui/FilterBar'
import { queryKeys } from '../config/queryKeys'
import { REMINDER_KINDS } from '../features/reminders/kinds'
import { errorText } from '../features/instance/options'
import { useReminders } from '../hooks/useReminders'
import { locale, t } from '../i18n'

const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString()
const SNOOZE = [
  { hours: 3, label: t('o 3 godziny') },
  { hours: 24, label: t('do jutra') },
  { hours: 24 * 7, label: t('o tydzień') },
]

const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
/** „za 3 dni”, „2 godziny temu” — how far the moment is from now. */
function relative(iso: string): string {
  const diff = (Date.parse(iso) - Date.now()) / 60_000
  if (!Number.isFinite(diff)) return ''
  const abs = Math.abs(diff)
  if (abs < 60) return rtf.format(Math.round(diff), 'minute')
  if (abs < 48 * 60) return rtf.format(Math.round(diff / 60), 'hour')
  if (abs < 60 * 24 * 60) return rtf.format(Math.round(diff / 1440), 'day')
  return rtf.format(Math.round(diff / (1440 * 30)), 'month')
}
const dayKey = (iso: string) => {
  const d = new Date(iso)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const fmt = (iso: string, opts: Intl.DateTimeFormatOptions) => new Date(iso).toLocaleString(locale, opts)
const when = (iso: string) => fmt(iso, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

function Actions({ item, onState }: { item: Reminder; onState: (status: ReminderStatus, until?: string) => void }) {
  if (item.status === 'done' || item.status === 'dismissed') {
    return (
      <div className="rm-actions">
        <button type="button" className="btn-quiet" onClick={() => onState('open')}><AppIcon name="undo" size={14} />{t('Przywróć')}</button>
      </div>
    )
  }
  return (
    <div className="rm-actions">
      <button type="button" className="btn-secondary rm-done" onClick={() => onState('done')}><AppIcon name="check" size={14} />{t('Załatwione')}</button>
      {item.due && (
        <select className="field-select rm-snooze" value="" aria-label={t('Odłóż: {title}', { title: item.title })} onChange={e => onState('snoozed', inHours(Number(e.target.value)))}>
          <option value="" disabled>{t('Odłóż…')}</option>
          {SNOOZE.map(s => <option key={s.hours} value={s.hours}>{s.label}</option>)}
        </select>
      )}
      <button type="button" className="btn-quiet" onClick={() => onState('dismissed')}>{t('Nie przypominaj')}</button>
    </div>
  )
}

/** One reminder: what kind, what it is about, which trip, when it happens and when it reminds. */
function Card({ item, onState, tone }: { item: Reminder; onState: (status: ReminderStatus, until?: string) => void; tone: 'due' | 'next' | 'closed' }) {
  const kind = REMINDER_KINDS[item.kind]
  const notice = item.status === 'snoozed' && item.snoozedUntil
    ? t('odłożone do {date}', { date: when(item.snoozedUntil) })
    : tone === 'next' ? t('przypomni {when}', { when: relative(item.fireAt) })
      : item.status === 'done' ? t('załatwione') : item.status === 'dismissed' ? t('wyłączone') : ''
  return (
    <li className={`rm-card is-${tone}`}>
      <header className="rm-card-head">
        <span className="rm-kind"><AppIcon name={kind.icon} size={15} />{kind.label}</span>
        {item.at && <span className="rm-at num" title={when(item.at)}>{relative(item.at)}</span>}
      </header>
      <h3>{item.link ? <Link to={item.link}>{item.title}</Link> : item.title}</h3>
      {item.text && <p className="rm-text">{item.text}</p>}
      <dl className="rm-facts">
        {item.at && <div><dt><AppIcon name="calendar" size={12} />{t('Kiedy')}</dt><dd>{when(item.at)}</dd></div>}
        {item.travel && (
          <div><dt><AppIcon name="trips" size={12} />{t('Podróż')}</dt>
            <dd>{item.travelId ? <Link to={`/travel/${item.travelId}`}>{item.travel}</Link> : item.travel}</dd></div>
        )}
        {notice && <div><dt><AppIcon name="clock" size={12} />{t('Przypomnienie')}</dt><dd>{notice}</dd></div>}
      </dl>
      <Actions item={item} onState={onState} />
    </li>
  )
}

/** Everything the server derives from bookings, plans and documents. */
export default function RemindersPage() {
  const qc = useQueryClient()
  const { data, isLoading } = useReminders()
  const [kind, setKind] = useState<string | undefined>()
  const [trip, setTrip] = useState<string | undefined>()
  const [search, setSearch] = useState('')
  const change = useMutation({
    mutationFn: (v: { id: string; status: ReminderStatus; until?: string }) => remindersApi.setState(v.id, v.status, v.until),
    onSuccess: list => qc.setQueryData(queryKeys.reminders.list(), list),
  })

  const all = data?.items ?? []
  const items = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return all.filter(i => (!kind || i.kind === kind) && (!trip || (i.travelId ?? i.travel) === trip)
      && (!needle || `${i.title} ${i.text} ${i.travel}`.toLowerCase().includes(needle)))
  }, [all, kind, trip, search])
  const due = items.filter(i => i.due && i.status !== 'done' && i.status !== 'dismissed')
  const next = items.filter(i => !i.due && (i.status === 'snoozed' || i.status === 'open'))
    .sort((a, b) => Date.parse(a.status === 'snoozed' && a.snoozedUntil ? a.snoozedUntil : a.fireAt) - Date.parse(b.status === 'snoozed' && b.snoozedUntil ? b.snoozedUntil : b.fireAt))
  const closed = items.filter(i => i.status === 'done' || i.status === 'dismissed')
  const days = useMemo(() => {
    const out: { key: string; iso: string; items: Reminder[] }[] = []
    for (const i of next) {
      const iso = i.status === 'snoozed' && i.snoozedUntil ? i.snoozedUntil : i.fireAt
      const key = dayKey(iso)
      const last = out[out.length - 1]
      if (last?.key === key) last.items.push(i)
      else out.push({ key, iso, items: [i] })
    }
    return out
  }, [next])

  const kinds = useMemo(() => [...new Set(all.map(i => i.kind))] as ReminderKind[], [all])
  const trips = useMemo(() => {
    const seen = new Map<string, string>()
    for (const i of all) if (i.travel) seen.set(i.travelId ?? i.travel, i.travel)
    return [...seen].map(([value, label]) => ({ value, label }))
  }, [all])
  const filtered = [kind, trip, search].filter(Boolean).length
  const onState = (i: Reminder) => (status: ReminderStatus, until?: string) => change.mutate({ id: i.id, status, until })

  if (isLoading || !data) return <div className="reminders-page"><div className="skeleton" style={{ height: 240 }} /></div>

  return (
    <div className="reminders-page">
      <PageBar label={t('Przypomnienia')} stats={[
        { icon: 'alert', label: t('Teraz'), value: all.filter(i => i.due && i.status !== 'done' && i.status !== 'dismissed').length },
        { icon: 'calendar', label: t('Nadchodzące'), value: all.filter(i => !i.due && (i.status === 'open' || i.status === 'snoozed')).length },
        { icon: 'check', label: t('Załatwione'), value: all.filter(i => i.status === 'done').length },
      ]} tools={all.length > 0 ? (
        <FilterBar lead={<FilterSearch value={search} onChange={setSearch} placeholder={t('Szukaj w przypomnieniach')} />}
          activeCount={filtered} onReset={() => { setKind(undefined); setTrip(undefined); setSearch('') }}>
          {kinds.length > 1 && <FilterPill icon="layers" label={t('Rodzaj')} value={kind} allLabel={t('Wszystkie rodzaje')}
            options={kinds.map(k => ({ value: k, label: REMINDER_KINDS[k].label }))} onChange={setKind} />}
          {trips.length > 1 && <FilterPill icon="trips" label={t('Podróż')} value={trip} allLabel={t('Wszystkie podróże')} options={trips} onChange={setTrip} />}
        </FilterBar>
      ) : undefined} />

      {change.isError && <OperationAlert tone="danger" message={errorText(change.error, t('Nie udało się zapisać.'))} onClose={change.reset} />}

      <div className="rm-intro">
        <p>{t('Lista powstaje z rezerwacji, planu i dokumentów, więc zmiana godziny lotu przesuwa przypomnienie sama.')}</p>
        <Link className="btn-secondary" to="/account#reminders"><AppIcon name="settings" size={14} />{t('Terminy, godziny ciszy i powiadomienia')}</Link>
      </div>

      {due.length > 0 && (
        <section className="rm-section is-due" aria-labelledby="rm-due">
          <h2 id="rm-due">{t('Do zrobienia teraz')}<small className="num">{due.length}</small></h2>
          <ul className="rm-grid">{due.map(i => <Card key={i.id} item={i} tone="due" onState={onState(i)} />)}</ul>
        </section>
      )}

      {days.length > 0 && (
        <section className="rm-section" aria-labelledby="rm-next">
          <h2 id="rm-next">{t('Nadchodzące')}<small className="num">{next.length}</small></h2>
          <ol className="rm-days">
            {days.map(d => (
              <li key={d.key} className="rm-day">
                <div className="rm-day-date">
                  <span className="rm-leaf" aria-hidden="true"><span>{fmt(d.iso, { month: 'short' })}</span><strong>{new Date(d.iso).getDate()}</strong></span>
                  <span className="rm-day-text"><b>{fmt(d.iso, { weekday: 'long' })}</b><small>{relative(d.iso)}</small></span>
                </div>
                <ul className="rm-grid">{d.items.map(i => <Card key={i.id} item={i} tone="next" onState={onState(i)} />)}</ul>
              </li>
            ))}
          </ol>
        </section>
      )}

      {closed.length > 0 && (
        <details className="rm-section rm-closed">
          <summary><h2>{t('Załatwione i wyłączone')}<small className="num">{closed.length}</small></h2><AppIcon name="chevron-down" size={14} /></summary>
          <ul className="rm-grid">{closed.map(i => <Card key={i.id} item={i} tone="closed" onState={onState(i)} />)}</ul>
        </details>
      )}

      {!due.length && !days.length && !closed.length && (filtered
        ? <EmptyState title={t('Nic nie pasuje do filtrów.')} />
        : <EmptyState title={t('Nic nie wymaga uwagi')} description={t('Przypomnienia pojawią się przy najbliższej podróży z rezerwacjami.')} />)}
    </div>
  )
}
