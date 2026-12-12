import { Link } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { remindersApi, type Reminder, type ReminderStatus } from '../api/reminders'
import AppIcon from '../components/icons/AppIcon'
import EmptyState from '../components/ui/EmptyState'
import OperationAlert from '../components/ui/OperationAlert'
import { queryKeys } from '../config/queryKeys'
import { REMINDER_KINDS } from '../features/reminders/kinds'
import { errorText } from '../features/instance/options'
import { useReminders } from '../hooks/useReminders'
import { t } from '../i18n'
import { fmtDateTimeShort } from './admin/adminData'

const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString()
const SNOOZE = [
  { hours: 3, label: t('o 3 godziny') },
  { hours: 24, label: t('do jutra') },
  { hours: 24 * 7, label: t('o tydzień') },
]

function Item({ item, onState }: { item: Reminder; onState: (status: ReminderStatus, until?: string) => void }) {
  const open = item.status === 'open'
  const when = item.status === 'snoozed' && item.snoozedUntil ? t('odłożone do {date}', { date: fmtDateTimeShort(item.snoozedUntil) })
    : open && !item.due ? t('przypomnienie {date}', { date: fmtDateTimeShort(item.fireAt) })
      : item.status === 'done' ? t('załatwione') : item.status === 'dismissed' ? t('wyłączone') : ''
  return (
    <li className={`reminder${item.due ? ' is-due' : ''}`}>
      <span className="reminder-icon"><AppIcon name={REMINDER_KINDS[item.kind].icon} size={18} /></span>
      <div className="reminder-body">
        <strong>{item.link ? <Link to={item.link}>{item.title}</Link> : item.title}</strong>
        <p>{item.text}</p>
        <small>{[item.travel, when].filter(Boolean).join(', ')}</small>
      </div>
      <div className="reminder-actions">
        {open || item.status === 'snoozed' ? (
          <>
            <button type="button" className="btn-quiet" onClick={() => onState('done')}>{t('Załatwione')}</button>
            {item.due && (
              <select className="field-select" value="" aria-label={t('Odłóż: {title}', { title: item.title })} onChange={e => onState('snoozed', inHours(Number(e.target.value)))}>
                <option value="" disabled>{t('Odłóż…')}</option>
                {SNOOZE.map(s => <option key={s.hours} value={s.hours}>{s.label}</option>)}
              </select>
            )}
            <button type="button" className="btn-quiet" onClick={() => onState('dismissed')}>{t('Nie przypominaj')}</button>
          </>
        ) : <button type="button" className="btn-quiet" onClick={() => onState('open')}>{t('Przywróć')}</button>}
      </div>
    </li>
  )
}

/** Everything the server derives from bookings, plans and documents. */
export default function RemindersPage() {
  const qc = useQueryClient()
  const { data, isLoading } = useReminders()
  const change = useMutation({
    mutationFn: (v: { id: string; status: ReminderStatus; until?: string }) => remindersApi.setState(v.id, v.status, v.until),
    onSuccess: list => qc.setQueryData(queryKeys.reminders.list(), list),
  })
  if (isLoading || !data) return <div className="reminders-page"><div className="skeleton" style={{ height: 240 }} /></div>

  const groups = [
    { title: t('Do zrobienia teraz'), items: data.items.filter(i => i.due) },
    { title: t('Nadchodzące'), items: data.items.filter(i => i.status === 'snoozed' || (i.status === 'open' && !i.due)) },
    { title: t('Załatwione i wyłączone'), items: data.items.filter(i => i.status === 'done' || i.status === 'dismissed') },
  ].filter(g => g.items.length)

  return (
    <div className="reminders-page">
      {change.isError && <OperationAlert tone="danger" message={errorText(change.error, t('Nie udało się zapisać.'))} onClose={change.reset} />}
      <p className="reminders-lead">
        {t('Lista powstaje z rezerwacji, planu i dokumentów, więc zmiana godziny lotu przesuwa przypomnienie sama.')}{' '}
        <Link to="/account#reminders">{t('Terminy, godziny ciszy i powiadomienia')}</Link>
      </p>
      {groups.map(g => (
        <section className="reminders-group" key={g.title}>
          <h2>{g.title}<small>{g.items.length}</small></h2>
          <ul>{g.items.map(i => <Item key={i.id} item={i} onState={(status, until) => change.mutate({ id: i.id, status, until })} />)}</ul>
        </section>
      ))}
      {!groups.length && <EmptyState title={t('Nic nie wymaga uwagi')} description={t('Przypomnienia pojawią się przy najbliższej podróży z rezerwacjami.')} />}
    </div>
  )
}
