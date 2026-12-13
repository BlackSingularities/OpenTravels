import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FileText, Mail, Pencil, Sparkles, Undo2 } from '../../components/icons/symbols'
import { changesApi, type ChangePool, type ChangeSource, type PendingChange, type RecordingReview } from '../../api/changes'
import RecordingReviewCard from './RecordingReviewCard'
import { travelsApi } from '../../api/travels'
import EntityFieldsForm from '../../components/forms/EntityFieldsForm'
import { confirm } from '../../components/ui/confirm'
import EmptyState from '../../components/ui/EmptyState'
import OperationAlert from '../../components/ui/OperationAlert'
import { fieldLabel, SECTION_LABELS, visibleFieldsFor, type EntitySection } from '../../config/entityFields'
import { queryKeys } from '../../config/queryKeys'
import ChangeDiff from './ChangeDiff'
import { errorText } from '../instance/options'
import { useModule } from '../../hooks/useInstance'
import { t, tn } from '../../i18n'
import type { TravelSummary } from '../../types'
import { formatDateRange } from '../../utils/formatters'
import { fmtDateTimeShort } from '../../pages/admin/adminData'

const ACTIONS = { create: t('Dodanie'), update: t('Zmiana'), delete: t('Anulowanie') }

/** Open questions (contradiction, edited meanwhile) are never ticked for the user. */
const tickedAtStart = (i: PendingChange) => !i.missing && !i.stale.length && !i.conflictsWith.length

async function openFile(source: ChangeSource, id: string) {
  const file = source.attachments.find(a => a.id === id)
  const url = URL.createObjectURL(await changesApi.file(source.id, id))
  const link = Object.assign(document.createElement('a'), { href: url, download: file?.filename ?? 'plik' })
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function Item({ item, source, ticked, onTick, onSaved, onError, titles, travelId }: {
  item: PendingChange
  source?: ChangeSource
  ticked: boolean
  onTick: (on: boolean) => void
  onSaved: () => void
  onError: (err: unknown) => void
  titles: Record<string, string>
  travelId?: string
}) {
  const [form, setForm] = useState<Record<string, unknown> | null>(null)
  const save = useMutation({
    mutationFn: () => changesApi.edit(item.id, form!),
    onSuccess: () => { setForm(null); onSaved() },
    onError,
  })
  const files = source?.attachments.filter(a => item.attachmentIds.includes(a.id)) ?? []
  const editable = item.action !== 'delete' && !item.missing && visibleFieldsFor(item.section, item.data).length > 0
  const section = SECTION_LABELS[item.section as EntitySection]

  return (
    <li className={`change${ticked ? ' is-ticked' : ''}`}>
      <input type="checkbox" checked={ticked} disabled={item.missing} aria-label={t('Wybierz: {title}', { title: item.title })} onChange={e => onTick(e.target.checked)} />
      <div className="change-body">
        <div className="change-head">
          <span className={`change-action change-action--${item.action}`}>{ACTIONS[item.action]}</span>
          <strong>{item.title || section}</strong>
          <small>{t(section ?? item.section)}</small>
          {editable && !form && (
            <button type="button" className="btn-quiet" onClick={() => setForm({ ...item.before, ...item.data })}><Pencil size={13} />{t('Popraw')}</button>
          )}
        </div>
        {item.reason && <p className="change-reason">{item.reason}</p>}
        {item.missing && <p className="change-note">{t('Tego wpisu nie ma już w podróży, więc propozycję można tylko odrzucić.')}</p>}
        {item.stale.length > 0 && (
          <p className="change-note">{t('Ktoś zmienił w międzyczasie: {fields}. Zatwierdzenie nadpisze te wartości.', { fields: item.stale.map(f => fieldLabel(f, item.section)).join(', ') })}</p>
        )}
        {item.conflictsWith.length > 0 && (
          <p className="change-note">
            {t('Sprzeczne z: {titles}. Wybierz jedną z nich.', { titles: item.conflictsWith.map(id => `„${titles[id]}”`).join(', ') })}
            {item.conflictNote && ` ${item.conflictNote}`}
          </p>
        )}
        {form ? (
          <div className="change-form">
            <EntityFieldsForm section={item.section} value={form} before={item.action === 'update' ? item.before : null} onChange={setForm} travelId={travelId} />
            <div className="change-form-actions">
              <button type="button" className="btn-primary" disabled={save.isPending} onClick={() => save.mutate()}>{t('Zapisz poprawkę')}</button>
              <button type="button" className="btn-secondary" onClick={() => setForm(null)}>{t('Anuluj')}</button>
            </div>
          </div>
        ) : item.action === 'delete' ? null : <ChangeDiff change={item} changedOnly />}
        {files.length > 0 && (
          <div className="change-files">
            {files.map(f => (
              <button key={f.id} type="button" className="btn-quiet" onClick={() => openFile(source!, f.id).catch(onError)}><FileText size={13} />{f.filename}</button>
            ))}
          </div>
        )}
      </div>
    </li>
  )
}

function Pool({ pool, recordings, travels, onDone, onError }: {
  pool: ChangePool
  /** GPS recordings of the same trip waiting for review: proposals too, reviewed on a map. */
  recordings: RecordingReview[]
  travels: TravelSummary[]
  onDone: (message?: string) => void
  onError: (err: unknown) => void
}) {
  const [ticks, setTicks] = useState<Record<string, boolean>>({})
  const ticked = (i: PendingChange) => !i.missing && (ticks[i.id] ?? tickedAtStart(i))
  const selected = pool.items.filter(ticked)
  const titles = Object.fromEntries(pool.items.map(i => [i.id, i.title]))

  const apply = useMutation({
    mutationFn: () => changesApi.apply(pool.id, selected),
    onSuccess: r => onDone(`${t('Zapisano')}: ${r.applied} ${tn(r.applied, 'zmiana', 'zmiany', 'zmian')}.`),
    onError,
  })
  const reject = useMutation({ mutationFn: () => changesApi.reject(selected.map(i => i.id)), onSuccess: () => onDone(), onError })
  const assign = useMutation({ mutationFn: (travelId: string) => changesApi.assign(pool.id, travelId), onSuccess: () => onDone(), onError })
  const busy = apply.isPending || reject.isPending || assign.isPending

  const tick = (item: PendingChange, on: boolean) => setTicks(prev => ({
    ...prev, [item.id]: on, ...(on ? Object.fromEntries(item.conflictsWith.map(id => [id, false])) : {}),
  }))

  return (
    <section className="changes-pool">
      <header className="changes-pool-head">
        {pool.travel ? (
          <h2><Link to={`/travel/${pool.travel.id}`}>{pool.travel.name}</Link><small>{formatDateRange(pool.travel.startDate, pool.travel.endDate)}</small></h2>
        ) : !pool.items.length ? (
          <h2>{t('Nagrania bez podróży')}<small>{t('Podróż wybierzesz przy przeglądaniu nagrania albo utworzysz nową przy zapisie.')}</small></h2>
        ) : (
          <>
            <h2>{t('Nieprzypisane')}<small>{t('Zatwierdź, aby utworzyć nową podróż, albo wskaż istniejącą.')}</small></h2>
            <select className="field-select" value="" disabled={busy} aria-label={t('Przypisz do podróży')} onChange={e => e.target.value && assign.mutate(e.target.value)}>
              <option value="">{t('Przypisz do podróży…')}</option>
              {travels.map(x => <option key={x.id} value={x.id}>{x.name} ({x.startDate?.slice(0, 10)})</option>)}
            </select>
          </>
        )}
      </header>
      {recordings.map(rec => <RecordingReviewCard key={rec.id} rec={rec} onError={onError} />)}
      {pool.sources.map(source => {
        const own = pool.items.filter(i => i.sourceId === source.id)
        const Icon = source.kind === 'mail' ? Mail : Sparkles
        return (
          <div className="changes-source" key={source.id}>
            <div className="changes-source-head">
              <Icon size={15} />
              <strong>{source.title || t('Asystent')}</strong>
              <small>{[source.sender, fmtDateTimeShort(source.receivedAt)].filter(Boolean).join(', ')}</small>
            </div>
            {source.warnings.length > 0 && <p className="change-note">{source.warnings.join(' ')}</p>}
            <ul>
              {own.map(item => (
                <Item key={item.id} item={item} source={pool.sources.find(s => s.attachments.some(a => item.attachmentIds.includes(a.id))) ?? source}
                  ticked={ticked(item)} onTick={on => tick(item, on)} titles={titles} travelId={pool.travel?.id} onSaved={() => onDone()} onError={onError} />
              ))}
            </ul>
          </div>
        )
      })}
      {pool.items.length > 0 && <footer className="changes-actions">
        <button type="button" className="btn-primary" disabled={busy || !selected.length} onClick={() => apply.mutate()}>{t('Zatwierdź wybrane ({n})', { n: selected.length })}</button>
        <button type="button" className="btn-secondary" disabled={busy || !selected.length} onClick={async () => {
          if (await confirm(t('Odrzucone propozycje znikną z listy. Podróż się nie zmieni.'), { title: t('Odrzucić wybrane?'), confirmLabel: t('Odrzuć'), cancelLabel: t('Anuluj') })) reject.mutate()
        }}>{t('Odrzuć wybrane')}</button>
        <button type="button" className="btn-quiet" onClick={() => setTicks(Object.fromEntries(pool.items.map(i => [i.id, !selected.length && tickedAtStart(i)])))}>
          {selected.length ? t('Odznacz wszystko') : t('Zaznacz wszystko')}
        </button>
      </footer>}
    </section>
  )
}

export type InboxFilter = 'all' | 'new' | string

/** Group of recordings without a trip (same key as the server's count). */
const RECORDINGS_POOL = 'new-recordings'

/** Proposals from the Assistant and forwarded e-mails; nothing here is saved until accepted.
 *  ``filter``: every pool, only trips that do not exist yet ("new") or one trip's id. */
export default function Inbox({ filter, onFilter, focus }: {
  filter: InboxFilter
  onFilter: (next: InboxFilter) => void
  /** A pool to bring into view (picked from the chat). */
  focus?: string | null
}) {
  const qc = useQueryClient()
  const inbox = useModule('inbox')
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)
  const { data, isLoading } = useQuery({ queryKey: queryKeys.changes.list(), queryFn: changesApi.list })
  const { data: travels = [] } = useQuery<TravelSummary[]>({ queryKey: queryKeys.travels.all(), queryFn: () => travelsApi.list() })
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!focus || !data) return
    listRef.current?.querySelector(`[data-pool="${CSS.escape(focus)}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, [focus, data])

  const done = (text?: string) => {
    setResult(text ? { ok: true, text } : null)
    qc.invalidateQueries()
  }
  const failed = (err: unknown) => {
    setResult({ ok: false, text: errorText(err, t('Nie udało się połączyć z serwerem.')) })
    // Most often the trip changed meanwhile: show its current state.
    qc.invalidateQueries({ queryKey: queryKeys.changes.list() })
  }
  const undo = useMutation({ mutationFn: changesApi.undo, onSuccess: () => done(t('Operacja cofnięta. Propozycje wróciły na listę.')), onError: failed })

  if (isLoading || !data) return <div className="changes-page"><div className="skeleton" style={{ height: 240 }} /></div>
  // Recordings join their trip's group; a trip with only a recording gets a group of its own.
  const recordings = data.recordings ?? []
  const all: ChangePool[] = [...data.pools]
  for (const rec of recordings) {
    const id = rec.travelId ?? RECORDINGS_POOL
    if (all.some(p => p.id === id)) continue
    const travel = rec.travelId ? travels.find(x => x.id === rec.travelId) : undefined
    all.push({ id, travel: travel ? { id: travel.id, name: travel.name, startDate: travel.startDate, endDate: travel.endDate } : null, sources: [], items: [] })
  }
  all.sort((a, b) => Number(!a.travel) - Number(!b.travel) || (a.travel?.startDate ?? '').localeCompare(b.travel?.startDate ?? ''))
  const recsOf = (p: ChangePool) => recordings.filter(r => (r.travelId ?? RECORDINGS_POOL) === p.id)
  const pools = all.filter(p => filter === 'all' || (filter === 'new' ? !p.travel : p.id === filter))
  const history = data.history.filter(b => filter === 'all' || b.travelId === filter)
  const count = (p: ChangePool) => p.items.length + recsOf(p).reduce((n, r) => n + Math.max(1, r.waiting), 0)
  return (
    <div className="changes-page" ref={listRef}>
      <label className="changes-filter">
        <span>{t('Pokaż')}</span>
        <select className="field-select" value={filter} onChange={e => onFilter(e.target.value)}>
          <option value="all">{t('Wszystkie podróże')} ({all.reduce((n, p) => n + count(p), 0)})</option>
          {all.some(p => !p.travel) && (
            <option value="new">{t('Nieprzypisane')} ({all.filter(p => !p.travel).reduce((n, p) => n + count(p), 0)})</option>
          )}
          {travels.filter(x => x.id === filter || all.some(p => p.id === x.id)).map(x => {
            const own = all.find(p => p.id === x.id)
            return <option key={x.id} value={x.id}>{x.name} ({own ? count(own) : 0})</option>
          })}
        </select>
      </label>
      {result && <OperationAlert tone={result.ok ? 'success' : 'danger'} message={result.text} onClose={() => setResult(null)} />}
      {pools.map(pool => <div key={pool.id} data-pool={pool.id}><Pool pool={pool} recordings={recsOf(pool)} travels={travels} onDone={done} onError={failed} /></div>)}
      {!pools.length && (
        <EmptyState title={t('Nic nie czeka na zatwierdzenie')} description={inbox
          ? t('Trafiają tu propozycje Asystenta, zmiany z przesłanych maili i nagrania GPS do przejrzenia.')
          : t('Trafiają tu propozycje Asystenta i nagrania GPS do przejrzenia.')} />
      )}
      {history.length > 0 && (
        <section className="changes-history">
          <h2>{t('Ostatnio zatwierdzone')}</h2>
          <ul className="device-list">
            {history.map(b => (
              <li key={b.id}>
                <span>
                  <strong>{b.title}{b.count > 1 && ` ${t('i {n} więcej', { n: b.count - 1 })}`}</strong>
                  <small>{[travels.find(x => x.id === b.travelId)?.name, fmtDateTimeShort(b.createdAt), b.undoneAt && t('cofnięte')].filter(Boolean).join(', ')}</small>
                </span>
                {b.canUndo && <button type="button" className="btn-quiet" disabled={undo.isPending} onClick={() => undo.mutate(b.id)}><Undo2 size={13} />{t('Cofnij')}</button>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
