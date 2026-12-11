import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle, Bed, Bike, Bus, CalendarDays, Car, CarTaxiFront, Check, CheckCircle2, Clock, ExternalLink, Footprints, Info,
  Landmark, Lightbulb, LoaderCircle, Minus, Pencil, Plane, RefreshCw, Ship, Sparkles, Ticket, TrainFront, Train, TramFront,
  Undo2, Users, Wallet, X, Route, Plus,
} from 'lucide-react'
import { planViewApi } from '../../api/planView'
import { travelsApi } from '../../api/travels'
import { queryKeys } from '../../config/queryKeys'
import { mediaUrl } from '../../config/env'
import { useAuthStore } from '../../stores/authStore'
import { useEntityModal } from '../../stores/entityModalStore'
import MarkdownText from '../../components/ui/MarkdownText'
import { confirm } from '../../components/ui/confirm'
import type { PlanViewDoc, PvBooking, PvDay, PvFacts, PvItem, PvMode } from './types'
import {
  MODE_LABEL, ageLabel, bookedCosts, budget, dayNum, itemMode, itemTotal, km, longDate, minutes, money, monthName, progress,
  routeStrip, shortDate, weekday, weekdayShort,
} from './model'
import PlanViewMap from './PlanViewMap'
import ExecuteDialog from './ExecuteDialog'

const MODE_ICON: Record<PvMode, typeof Train> = {
  walk: Footprints, train: Train, metro: TrainFront, tram: TramFront, bus: Bus, taxi: CarTaxiFront, car: Car,
  bike: Bike, ferry: Ship, flight: Plane, other: Route,
}
const KIND_ICON = { stay: Bed, sight: Landmark, activity: Landmark, free: Minus, note: Info, flight: Plane, transport: Route }

type Busy = string | null

export default function PlanView({ travelId, editable = false, onOpenScratchpad }: {
  travelId: string; editable?: boolean; onOpenScratchpad?: () => void
}) {
  const qc = useQueryClient()
  const { isDemo } = useAuthStore()
  const canWrite = !isDemo
  const { data, isLoading, isError } = useQuery({ queryKey: queryKeys.travels.planView(travelId), queryFn: () => planViewApi.get(travelId) })
  const [busy, setBusy] = useState<Busy>(null)
  const [error, setError] = useState('')
  const [activeDate, setActiveDate] = useState<string | undefined>()
  const [executing, setExecuting] = useState<PvItem | null>(null)
  const [partyOpen, setPartyOpen] = useState(false)

  const setView = useCallback((view: PlanViewDoc) => {
    qc.setQueryData(queryKeys.travels.planView(travelId), (old: typeof data) => old ? { ...old, view, facts: { ...old.facts, party: view.party.length ? view.party : old.facts.party, people: view.party.length || old.facts.people } } : old)
    qc.invalidateQueries({ queryKey: queryKeys.travels.transport(travelId) })
    qc.invalidateQueries({ queryKey: queryKeys.travels.expenseItems(travelId) })
  }, [qc, travelId])

  const run = async (scope: string, label: string) => {
    setBusy(label); setError('')
    try { setView(await planViewApi.generate(travelId, scope)); qc.invalidateQueries({ queryKey: queryKeys.travels.planView(travelId) }) }
    catch (e: any) { setError(e?.response?.data?.detail || 'Generowanie się nie udało. Sprawdź ustawienia AI i spróbuj ponownie.') }
    finally { setBusy(null) }
  }
  const save = async (view: PlanViewDoc) => {
    setView(view)
    try { setView(await planViewApi.save(travelId, view)) } catch { setError('Nie udało się zapisać zmiany. Odśwież stronę.') }
  }

  const view = data?.view ?? null
  const facts = data?.facts
  const days = view?.modules.days ?? []
  const people = facts?.people ?? 1

  /* scroll-spy: the day under the top third of the window drives the map */
  const daysRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const root = daysRef.current
    if (!root) return
    const io = new IntersectionObserver(entries => {
      const hit = entries.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]
      if (hit) setActiveDate((hit.target as HTMLElement).dataset.date)
    }, { rootMargin: '-25% 0px -60% 0px' })
    root.querySelectorAll('[data-date]').forEach(el => io.observe(el))
    return () => io.disconnect()
  }, [days.length])

  if (isLoading) return <div className="tpv-loading" aria-busy="true"><LoaderCircle size={18} className="tpv-spin" />Wczytywanie planu…</div>
  if (isError || !facts) return <p role="alert" className="tpv-error">Nie udało się wczytać planu. Odśwież stronę.</p>

  const toolbar = editable && canWrite && <div className="tpv-toolbar" role="toolbar" aria-label="Plan — generowanie">
    <button type="button" className="btn-primary" disabled={!!busy} onClick={async () => {
      if (view && !await confirm('Wszystkie dni, przegląd i rezerwacje powstaną od nowa z brudnopisu i danych podróży. Odhaczone punkty zostaną. Poprzednią wersję przywrócisz przyciskiem „Cofnij”.', { title: 'Wygenerować cały plan od nowa?', confirmLabel: 'Generuj' })) return
      run('all', 'Generuję cały plan — każdy dzień osobno, to potrwa 1–3 minuty…')
    }}>{busy?.startsWith('Generuję cały') ? <LoaderCircle size={15} className="tpv-spin" /> : <Sparkles size={15} />}{view ? 'Wygeneruj od nowa' : 'Wygeneruj plan z brudnopisu'}</button>
    {view && <button type="button" className="btn-secondary" disabled={!!busy} onClick={() => run('frame', 'Odświeżam przegląd, rezerwacje i wskazówki…')}><RefreshCw size={15} />Przegląd i rezerwacje</button>}
    {view && <button type="button" className="btn-secondary" disabled={!!busy} onClick={async () => { setBusy('Przywracam…'); try { setView(await planViewApi.undo(travelId)) } catch { setError('Nie ma wcześniejszej wersji do przywrócenia.') } finally { setBusy(null) } }}><Undo2 size={15} />Cofnij generowanie</button>}
    <button type="button" className="btn-secondary" onClick={() => setPartyOpen(o => !o)} aria-expanded={partyOpen}><Users size={15} />Skład: {people} {people === 1 ? 'osoba' : people < 5 ? 'osoby' : 'osób'}</button>
    {onOpenScratchpad && <button type="button" className="btn-secondary tpv-toolbar-end" onClick={onOpenScratchpad}><Pencil size={15} />Brudnopis</button>}
  </div>

  const status = (busy || error) && <div className={`tpv-status${error ? ' is-error' : ''}`} role={error ? 'alert' : 'status'}>
    {busy ? <><LoaderCircle size={16} className="tpv-spin" />{busy}</> : <><AlertTriangle size={16} />{error}<button type="button" className="icon-btn" aria-label="Zamknij" onClick={() => setError('')}><X size={14} /></button></>}
  </div>

  const party = partyOpen && <PartyEditor facts={facts} view={view} onSave={async p => {
    const base: PlanViewDoc = view ?? { version: 1, party: [], modules: {} }
    await save({ ...base, party: p }); setPartyOpen(false)
    qc.invalidateQueries({ queryKey: queryKeys.travels.planView(travelId) })
  }} onClose={() => setPartyOpen(false)} />

  if (!view || !days.length) {
    return <section className="tpv">
      {toolbar}{status}{party}
      <div className="tpv-empty">
        <CalendarDays size={28} />
        <h2>Plan jeszcze nie powstał</h2>
        <p>Brudnopis to miejsce na wszystko: wklejone rozkłady, zrzuty map, notatki „może”. Z niego i z lotów, noclegów oraz składu ekipy AI ułoży plan dzień po dniu — z mapą, czasami przejazdów, cenami i listą rezerwacji.</p>
        {!editable && canWrite && <a className="btn-primary" href={`${window.location.pathname.replace(/\/travel\/([^/]+).*/, '/travel/$1/edit')}?tab=plan`}><Pencil size={14} />Otwórz plan w edytorze</a>}
      </div>
    </section>
  }

  const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  const prog = progress(view)

  return <section className="tpv">
    {toolbar}{status}{party}
    <Hero view={view} facts={facts} progress={prog} />

    <nav className="tpv-daynav" aria-label="Dni planu">
      {days.map(d => <button key={d.date} type="button" className={`tpv-daychip${d.date === activeDate ? ' is-active' : ''}`} onClick={() => scrollTo(`tpv-day-${d.date}`)}
        aria-current={d.date === activeDate ? 'true' : undefined}>
        <b>{dayNum(d.date)}</b><span>{weekdayShort(d.date)}</span><em>{d.base || d.title}</em>
      </button>)}
    </nav>

    <div className="tpv-grid">
      <div className="tpv-days" ref={daysRef}>
        {days.map(d => <DayModule key={d.date} day={d} people={people} tickets={data!.tickets} canWrite={canWrite}
          editable={editable && canWrite} busy={!!busy}
          onRegenerate={() => run(`day:${d.date}`, `Układam od nowa ${shortDate(d.date)}…`)}
          onDone={async it => { setBusy('Zapisuję w podróży…'); try { setView((await planViewApi.execute(travelId, it.id)).view) } catch { setError('Nie udało się przenieść punktu do danych podróży.') } finally { setBusy(null) } }}
          onEdit={it => setExecuting(it)}
          onStatus={async (it, s) => { try { setView(await planViewApi.setStatus(travelId, it.id, s)) } catch { setError('Nie udało się zmienić statusu.') } }}
          travelId={travelId} />)}
      </div>
      <aside className="tpv-side">
        <div className="tpv-side-sticky">
          <PlanViewMap days={days} activeDate={activeDate} onPick={id => { const el = document.getElementById(`tpv-item-${id}`); el?.scrollIntoView({ behavior: 'smooth', block: 'center' }); el?.classList.add('is-flash'); window.setTimeout(() => el?.classList.remove('is-flash'), 1400) }} />
          <MapLegend />
          <Bookings view={view} canWrite={canWrite} onToggle={b => save({ ...view, modules: { ...view.modules, bookings: { ...view.modules.bookings!, items: view.modules.bookings!.items.map(x => x.id === b.id ? { ...x, status: x.status === 'done' ? 'todo' : 'done' } : x) } } })} />
          <BudgetCard view={view} facts={facts} people={people} />
          <Tips view={view} />
        </div>
      </aside>
    </div>
    {view.generatedAt && <p className="tpv-foot">Plan ułożony {new Date(view.generatedAt).toLocaleString('pl-PL', { dateStyle: 'medium', timeStyle: 'short' })}{view.model ? ` · ${view.model}` : ''}. Ceny i rozkłady to stan z planowania — sprawdź je przed wyjazdem.</p>}
    {executing && <ExecuteDialog travelId={travelId} item={executing} onClose={() => setExecuting(null)} onDone={v => { setView(v); setExecuting(null) }} />}
  </section>
}

/* ── hero ──────────────────────────────────────────────────────────────── */

function Hero({ view, facts, progress: prog }: { view: PlanViewDoc; facts: PvFacts; progress: { done: number; all: number } }) {
  const ov = view.modules.overview
  const t = facts.travel
  const cities = t.cities.filter(c => c.city)
  return <header className="tpv-hero">
    <div className="tpv-hero-main">
      <p className="tpv-hero-dates">{t.start && longDate(t.start)}{t.end && t.end !== t.start && ` – ${longDate(t.end)}`}</p>
      <h1 className="tpv-hero-title">{ov?.title || t.name}</h1>
      {ov?.lede && <MarkdownText text={ov.lede} className="tpv-hero-lede" />}
      {!!ov?.highlights?.length && <ul className="tpv-highlights">{ov.highlights.map((h, i) => <li key={i}>{h}</li>)}</ul>}
    </div>
    <dl className="tpv-facts">
      <div><dt>Dni</dt><dd>{t.days.length}<small>{t.nights} {t.nights === 1 ? 'noc' : t.nights < 5 ? 'noce' : 'nocy'}</small></dd></div>
      <div><dt>Ekipa</dt><dd>{facts.people}<small>{facts.party.map(p => p.age != null && p.age < 18 ? `${p.name} (${ageLabel(p.age)})` : p.name).join(', ')}</small></dd></div>
      {!!cities.length && <div className="is-wide"><dt>Trasa</dt><dd className="tpv-facts-route">{cities.map((c, i) => <span key={c.city}>{i > 0 && <i aria-hidden="true" />}{c.city}<small>{c.dates.length} {c.dates.length === 1 ? 'dzień' : 'dni'}</small></span>)}</dd></div>}
      <div><dt>W danych podróży</dt><dd>{facts.flights.length + facts.stays.length + facts.transports.length}<small>{facts.flights.length} loty, {facts.stays.length} noclegi, {facts.transports.length} przejazdy</small></dd></div>
      <div><dt>Wykonane</dt><dd>{prog.done}<small>z {prog.all} punktów planu</small></dd></div>
    </dl>
  </header>
}

/* ── one day ───────────────────────────────────────────────────────────── */

function DayModule({ day, people, tickets, canWrite, editable, busy, onRegenerate, onDone, onEdit, onStatus, travelId }: {
  day: PvDay; people: number; tickets: Record<string, string[]>; canWrite: boolean; editable: boolean; busy: boolean; travelId: string
  onRegenerate: () => void; onDone: (it: PvItem) => void; onEdit: (it: PvItem) => void; onStatus: (it: PvItem, s: 'planned' | 'done' | 'skipped') => void
}) {
  const strip = useMemo(() => routeStrip(day), [day])
  const dayCost = new Map<string, number>()
  for (const it of day.items) { const t = it.source || it.status === 'skipped' ? undefined : itemTotal(it, people); if (t != null) dayCost.set(it.currency || 'EUR', (dayCost.get(it.currency || 'EUR') ?? 0) + t) }
  const moveMin = day.items.reduce((s, it) => s + (itemMode(it) && it.status !== 'skipped' ? it.duration ?? 0 : 0), 0)
  return <article className="tpv-day" id={`tpv-day-${day.date}`} data-date={day.date}>
    <header className="tpv-day-head">
      <div className="tpv-day-date" aria-label={longDate(day.date)}><b>{dayNum(day.date)}</b><span>{weekday(day.date)}<br />{monthName(day.date)}</span></div>
      <div className="tpv-day-title">
        <h2>{day.title}</h2>
        <p>{[day.base && `Nocleg: ${day.base}`, moveMin ? `w drodze ${minutes(moveMin)}` : '', ...[...dayCost].map(([c, v]) => money(v, c)), day.pace && `tempo: ${day.pace}`].filter(Boolean).join('  ·  ')}</p>
      </div>
      {editable && <button type="button" className="btn-secondary tpv-day-regen" disabled={busy} onClick={onRegenerate} title="Ułóż ten dzień od nowa z brudnopisu (odhaczone punkty zostają)"><RefreshCw size={14} />Ułóż dzień</button>}
    </header>

    {strip.stops.length > 1 && <ol className="tpv-strip" aria-label="Trasa dnia">
      {strip.stops.map((s, i) => {
        const hop = i > 0 ? strip.hops[i - 1] : undefined
        const Icon = hop && !hop.walkOnSite ? MODE_ICON[hop.mode] : null
        return <li key={`${s.itemId}-${i}`} className="tpv-strip-stop">
          {hop && <span className={`tpv-strip-hop mode-${hop.walkOnSite ? 'site' : hop.mode}`} title={hop.walkOnSite ? 'na miejscu' : `${MODE_LABEL[hop.mode]}${hop.duration ? `, ${minutes(hop.duration)}` : ''}`}>
            {Icon && <span className="tpv-strip-badge"><Icon size={12} />{hop.duration ? minutes(hop.duration) : ''}</span>}
          </span>}
          <a href={`#tpv-item-${s.itemId}`} className={`tpv-strip-node is-${s.kind}`}><i aria-hidden="true" /><span>{s.name}</span></a>
        </li>
      })}
    </ol>}

    {day.summary && <p className="tpv-day-summary">{day.summary}</p>}

    <ol className="tpv-items">
      {day.items.map(it => <ItemRow key={it.id} it={it} people={people} tickets={tickets} canWrite={canWrite} travelId={travelId}
        onDone={() => onDone(it)} onEdit={() => onEdit(it)} onStatus={s => onStatus(it, s)} />)}
    </ol>
    {!!day.notes?.length && <ul className="tpv-day-notes">{day.notes.map((n, i) => <li key={i}><AlertTriangle size={14} /><span>{n}</span></li>)}</ul>}
  </article>
}

function ItemRow({ it, people, tickets, canWrite, travelId, onDone, onEdit, onStatus }: {
  it: PvItem; people: number; tickets: Record<string, string[]>; canWrite: boolean; travelId: string
  onDone: () => void; onEdit: () => void; onStatus: (s: 'planned' | 'done' | 'skipped') => void
}) {
  const mode = itemMode(it)
  const Icon = mode ? MODE_ICON[mode] : KIND_ICON[it.kind] ?? Info
  const total = itemTotal(it, people)
  const [open, setOpen] = useState(false)
  const openRecord = useOpenRecord(travelId)
  const ticketUrls = it.source ? tickets[it.source.id] ?? [] : it.recordRef ? tickets[it.recordRef.id] ?? [] : []
  const ref = it.recordRef ?? it.source
  const meta: ReactNode[] = []
  if (mode) meta.push(<span key="m" className={`tpv-mode mode-${mode}`}>{MODE_LABEL[mode]}{it.operator ? ` · ${it.operator}` : ''}</span>)
  if (it.duration) meta.push(<span key="d"><Clock size={12} />{minutes(it.duration)}</span>)
  if (it.distanceKm) meta.push(<span key="k">{km(it.distanceKm)}</span>)
  if (it.price != null) meta.push(<span key="p" className="tpv-price">{money(it.price, it.currency)}{it.priceBasis === 'group' ? ' za całość' : ' / os.'}</span>)
  if (total != null && (it.priceBasis !== 'group' || it.priceTotal != null) && people > 1) meta.push(<span key="t" className="tpv-price is-total">razem {money(total, it.currency)}</span>)

  return <li id={`tpv-item-${it.id}`} className={`tpv-item is-${it.kind} status-${it.status}${it.optional ? ' is-optional' : ''}${it.source ? ' is-booked' : ''}`}>
    <div className="tpv-item-time">{it.time && <time>{it.time}</time>}{it.endTime && <small>{it.endTime}</small>}</div>
    <span className={`tpv-item-icon${mode ? ` mode-${mode}` : ''}`} aria-hidden="true"><Icon size={15} /></span>
    <div className="tpv-item-body">
      <div className="tpv-item-head">
        <h3>{it.title}</h3>
        <div className="tpv-tags">
          {it.source && <span className="tpv-tag is-ok"><CheckCircle2 size={12} />Zarezerwowane</span>}
          {it.booking?.required && !it.source && <span className="tpv-tag is-warn"><Ticket size={12} />Kup wcześniej</span>}
          {it.optional && <span className="tpv-tag">Opcjonalnie</span>}
          {it.status === 'done' && <span className="tpv-tag is-done"><Check size={12} />Zrobione</span>}
          {it.status === 'skipped' && <span className="tpv-tag">Pominięte</span>}
        </div>
      </div>
      {(it.from?.name || it.to?.name) && <p className="tpv-item-route">{it.from?.name}{it.from?.name && it.to?.name && <span aria-hidden="true"> → </span>}{it.to?.name}</p>}
      {!it.from && !it.to && it.place?.name && it.place.name !== it.title && <p className="tpv-item-route">{it.place.name}</p>}
      {!!meta.length && <p className="tpv-item-meta">{meta}</p>}
      {it.schedule && <p className="tpv-item-sched">{it.schedule}</p>}
      {(it.note || it.priceNote || it.alternatives?.length || it.booking?.ref) && <>
        <button type="button" className="tpv-more" aria-expanded={open} onClick={() => setOpen(o => !o)}>{open ? 'Zwiń szczegóły' : 'Szczegóły'}</button>
        {open && <div className="tpv-item-more">
          {it.note && <MarkdownText text={it.note} className="tpv-md" />}
          {it.priceNote && <p className="tpv-muted">{it.priceNote}</p>}
          {it.booking?.ref && <p>Rezerwacja: <b>{it.booking.ref}</b></p>}
          {!!it.alternatives?.length && <div className="tpv-alts"><p>Inne możliwości</p><ul>{it.alternatives.map((a, i) => <li key={i}>{a}</li>)}</ul></div>}
        </div>}
      </>}
      <div className="tpv-item-actions">
        {ticketUrls.map((u, i) => <a key={u} className="tpv-link" href={mediaUrl(u)} target="_blank" rel="noreferrer"><Ticket size={13} />{ticketUrls.length > 1 ? `Bilet ${i + 1}` : 'Bilet'}</a>)}
        {it.booking?.link && <a className="tpv-link" href={it.booking.link} target="_blank" rel="noreferrer"><ExternalLink size={13} />Strona</a>}
        {ref && <button type="button" className="tpv-link" onClick={() => openRecord(ref)}><ExternalLink size={13} />{it.source ? 'Rekord' : 'Zapis w podróży'}</button>}
        {canWrite && it.kind !== 'note' && it.kind !== 'free' && (it.status === 'planned'
          ? <span className="tpv-exec">
            <button type="button" className="tpv-exec-btn is-primary" onClick={onDone} title={it.source ? 'Odhacz — rekord już jest w danych' : 'Przenieś do danych podróży dokładnie tak, jak w planie'}><Check size={13} />Zgodnie z planem</button>
            {!it.source && <button type="button" className="tpv-exec-btn" onClick={onEdit}><Pencil size={13} />Zmień i zapisz</button>}
            <button type="button" className="tpv-exec-btn is-quiet" onClick={() => onStatus('skipped')}>Pomiń</button>
          </span>
          : <button type="button" className="tpv-exec-btn is-quiet" onClick={() => onStatus('planned')}><Undo2 size={13} />Przywróć do planu</button>)}
      </div>
    </div>
  </li>
}

/** Opens the record a plan item points at in its one detail modal. */
function useOpenRecord(travelId: string) {
  const { openEntity } = useEntityModal()
  const qc = useQueryClient()
  return async (ref: { kind: string; id: string }) => {
    if (ref.kind === 'accommodation') {
      const travel: any = await qc.fetchQuery({ queryKey: queryKeys.travels.detail(travelId), queryFn: () => travelsApi.get(travelId) })
      const rec = (travel?.accommodation ?? []).find((a: any) => a.id === ref.id)
      if (rec) openEntity({ kind: 'accommodation', record: rec, travelId, travelName: travel?.name })
      return
    }
    if (ref.kind === 'activity' || ref.kind === 'purchase') {
      const items: any[] = await qc.fetchQuery({ queryKey: queryKeys.travels.expenseItems(travelId), queryFn: () => travelsApi.expenseItems(travelId) })
      const rec = items.find(a => a.id === ref.id)
      if (rec) openEntity({ kind: rec.kind === 'purchase' ? 'purchase' : 'activity', record: rec, travelId })
      return
    }
    const tr: any = await qc.fetchQuery({ queryKey: queryKeys.travels.transport(travelId), queryFn: () => travelsApi.transport(travelId) })
    const flight = (tr?.flights ?? []).find((f: any) => f.id === ref.id)
    const rec = flight ? { ...flight, type: 'flight' } : [...(tr?.other ?? []), ...(tr?.carTrips ?? []).map((c: any) => ({ ...c, type: 'car' }))].find((x: any) => x.id === ref.id)
    if (rec) openEntity({ kind: 'transport', record: rec, travelId })
  }
}

/* ── side column ───────────────────────────────────────────────────────── */

function MapLegend() {
  const modes: PvMode[] = ['walk', 'train', 'metro', 'bus', 'ferry', 'flight']
  return <ul className="tpv-legend" aria-label="Legenda mapy">{modes.map(m => <li key={m}><i className={`mode-${m}`} />{MODE_LABEL[m]}</li>)}</ul>
}

function Bookings({ view, canWrite, onToggle }: { view: PlanViewDoc; canWrite: boolean; onToggle: (b: PvBooking) => void }) {
  const items = view.modules.bookings?.items ?? []
  if (!items.length) return null
  const done = items.filter(b => b.status === 'done').length
  const sorted = [...items].sort((a, b) => (a.status === 'done' ? 1 : 0) - (b.status === 'done' ? 1 : 0) || (a.due || a.forDate || '9').localeCompare(b.due || b.forDate || '9'))
  return <section className="tpv-card" aria-labelledby="tpv-bk">
    <header><h2 id="tpv-bk"><Ticket size={16} />Rezerwacje i bilety</h2><span className="tpv-count">{done}/{items.length}</span></header>
    <div className="tpv-bar" aria-hidden="true"><i style={{ width: `${(done / items.length) * 100}%` }} /></div>
    <ul className="tpv-bookings">{sorted.map(b => <li key={b.id} className={b.status === 'done' ? 'is-done' : ''}>
      <label>
        <input type="checkbox" checked={b.status === 'done'} disabled={!canWrite} onChange={() => onToggle(b)} />
        <span className="tpv-bk-text">
          <b>{b.title}</b>
          {b.detail && <small>{b.detail}</small>}
          <small className="tpv-bk-meta">{[b.forDate && `na ${shortDate(b.forDate)}`, b.due && b.status !== 'done' && `do ${shortDate(b.due)}`, b.price != null && money(b.price, b.currency), b.ref && `nr ${b.ref}`].filter(Boolean).join(' · ')}</small>
        </span>
      </label>
      {b.link && <a href={b.link} target="_blank" rel="noreferrer" className="icon-btn" aria-label={`Otwórz stronę: ${b.title}`}><ExternalLink size={14} /></a>}
    </li>)}</ul>
  </section>
}

function BudgetCard({ view, facts, people }: { view: PlanViewDoc; facts: PvFacts; people: number }) {
  const b = budget(view, people)
  const booked = bookedCosts(facts)
  if (!b.rows.length && !booked.length) return null
  return <section className="tpv-card" aria-labelledby="tpv-budget">
    <header><h2 id="tpv-budget"><Wallet size={16} />Budżet</h2><span className="tpv-muted">{people} {people === 1 ? 'osoba' : people < 5 ? 'osoby' : 'osób'}</span></header>
    <table className="tpv-budget">
      <tbody>
        {booked.map(r => <tr key={`b-${r.currency}`}><th>Już zarezerwowane</th><td>{money(r.total, r.currency)}</td></tr>)}
        {b.rows.map(r => <tr key={r.currency}><th>Z planu na miejscu</th><td>{money(r.planned, r.currency)}<small>{r.done ? `${money(r.done, r.currency)} wydane` : 'nic jeszcze nie wydane'}</small></td></tr>)}
        {b.rows.map(r => <tr key={`p-${r.currency}`} className="is-pp"><th>Na osobę</th><td>{money(r.planned / Math.max(1, people), r.currency)}</td></tr>)}
      </tbody>
    </table>
    {b.unknown > 0 && <p className="tpv-muted">{b.unknown} {b.unknown === 1 ? 'przejazd' : 'przejazdy'} bez ceny w planie.</p>}
  </section>
}

function Tips({ view }: { view: PlanViewDoc }) {
  const items = view.modules.tips?.items ?? []
  if (!items.length) return null
  const ICON = { warn: AlertTriangle, tip: Lightbulb, info: Info }
  return <section className="tpv-card" aria-labelledby="tpv-tips">
    <header><h2 id="tpv-tips"><Lightbulb size={16} />Warto wiedzieć</h2></header>
    <ul className="tpv-tips">{items.map((t, i) => { const I = ICON[t.tone]; return <li key={i} className={`is-${t.tone}`}><I size={14} /><MarkdownText text={t.text} className="tpv-md" /></li> })}</ul>
  </section>
}

/* ── party ─────────────────────────────────────────────────────────────── */

function PartyEditor({ facts, view, onSave, onClose }: { facts: PvFacts; view: PlanViewDoc | null; onSave: (p: Array<{ name: string; age?: number }>) => Promise<void>; onClose: () => void }) {
  const [rows, setRows] = useState(() => (view?.party?.length ? view.party : facts.party).map(p => ({ name: p.name, age: p.age != null ? String(p.age) : '' })))
  const [saving, setSaving] = useState(false)
  return <form className="tpv-party" onSubmit={async e => {
    e.preventDefault(); setSaving(true)
    await onSave(rows.filter(r => r.name.trim()).map(r => ({ name: r.name.trim(), ...(r.age.trim() ? { age: Math.max(0, Math.min(120, parseInt(r.age, 10) || 0)) } : {}) })))
    setSaving(false)
  }}>
    <p className="tpv-muted">Plan liczy ceny dla tej ekipy. Wiek podaj przy dzieciach — muzea i parki często mają dla nich bilety darmowe albo ulgowe.</p>
    <ul>{rows.map((r, i) => <li key={i}>
      <input className="field" aria-label="Imię" value={r.name} onChange={e => setRows(rows.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} />
      <input className="field tpv-age" aria-label={`Wiek: ${r.name}`} inputMode="numeric" placeholder="dorosły" value={r.age} onChange={e => setRows(rows.map((x, j) => j === i ? { ...x, age: e.target.value.replace(/\D/g, '').slice(0, 3) } : x))} />
      <button type="button" className="icon-btn" aria-label={`Usuń: ${r.name}`} onClick={() => setRows(rows.filter((_, j) => j !== i))}><X size={14} /></button>
    </li>)}</ul>
    <div className="tpv-party-actions">
      <button type="button" className="btn-secondary" onClick={() => setRows([...rows, { name: '', age: '' }])}><Plus size={14} />Dodaj osobę</button>
      <span />
      <button type="button" className="btn-secondary" onClick={onClose}>Anuluj</button>
      <button type="submit" className="btn-primary" disabled={saving}>{saving ? <LoaderCircle size={14} className="tpv-spin" /> : <Check size={14} />}Zapisz skład</button>
    </div>
  </form>
}
