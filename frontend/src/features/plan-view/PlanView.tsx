import { useModule } from '../../hooks/useInstance'
import { useStoredToggle } from '../../hooks/useStoredToggle'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle, ArrowRight, Bed, CalendarDays, Check, CheckCircle2, Clock, ExternalLink, Info,
  Landmark, Lightbulb, LoaderCircle, Minus, Pencil, RefreshCw, Sparkles, Ticket, Undo2, Ban, Users, Wallet, X, Route, Plus, EyeOff, Map as MapIcon,
} from 'lucide-react'
import { Bike, Bus, Car, CarTaxiFront, Footprints, Plane, Ship, Metro, Train, TramFront, OtherTransport } from '../../components/icons/vehicleIcons'
import { planViewApi } from '../../api/planView'
import { weatherApi } from '../../api/index'
import WeatherIcon from '../../components/icons/WeatherIcon'
import CountryFlag from '../../components/ui/CountryFlag'
import { travelsApi } from '../../api/travels'
import { queryKeys } from '../../config/queryKeys'
import { mediaUrl } from '../../config/env'
import { useEntityModal } from '../../stores/entityModalStore'
import MarkdownText from '../../components/ui/MarkdownText'
import { confirm } from '../../components/ui/confirm'
import type { PlanViewDoc, PvBooking, PvDay, PvFacts, PvItem, PvMode } from './types'
import {
  MODE_LABEL, bookedCosts, budget, itemMode, itemTotal, km, longDate, minutes, money, progress, routeStrip, shortDate, weekday,
} from './model'
import PlanViewMap from './PlanViewMap'
import ExecuteDialog from './ExecuteDialog'
import { locale, t } from '../../i18n'

const MODE_ICON: Record<PvMode, typeof Train> = {
  walk: Footprints, train: Train, metro: Metro, tram: TramFront, bus: Bus, taxi: CarTaxiFront, car: Car,
  bike: Bike, ferry: Ship, flight: Plane, other: OtherTransport,
}
const KIND_ICON = { stay: Bed, sight: Landmark, activity: Landmark, free: Minus, note: Info, flight: Plane, transport: Route }

type Busy = string | null

export default function PlanView({ travelId, editable = false, onOpenScratchpad }: {
  travelId: string; editable?: boolean; onOpenScratchpad?: () => void
}) {
  const qc = useQueryClient()
  const hasAi = useModule('ai')
  const { data, isLoading, isError } = useQuery({ queryKey: queryKeys.travels.planView(travelId), queryFn: () => planViewApi.get(travelId) })
  const [busy, setBusy] = useState<Busy>(null)
  const [error, setError] = useState('')
  const [activeDate, setActiveDate] = useState<string | undefined>()
  const [executing, setExecuting] = useState<PvItem | null>(null)
  const [partyOpen, setPartyOpen] = useState(false)
  const [mapOpen, toggleMap] = useStoredToggle('tpv-side-map')

  const setView = useCallback((view: PlanViewDoc) => {
    qc.setQueryData(queryKeys.travels.planView(travelId), (old: typeof data) => old ? { ...old, view, facts: { ...old.facts, party: view.party.length ? view.party : old.facts.party, people: view.party.length || old.facts.people } } : old)
    qc.invalidateQueries({ queryKey: queryKeys.travels.transport(travelId) })
    qc.invalidateQueries({ queryKey: queryKeys.travels.expenseItems(travelId) })
  }, [qc, travelId])

  const run = async (scope: string, label: string) => {
    setBusy(label); setError('')
    try { setView(await planViewApi.generate(travelId, scope)); qc.invalidateQueries({ queryKey: queryKeys.travels.planView(travelId) }) }
    catch (e: any) { setError(e?.response?.data?.detail || t('Generowanie się nie udało. Sprawdź ustawienia AI i spróbuj ponownie.')) }
    finally { setBusy(null) }
  }
  const save = async (view: PlanViewDoc) => {
    setView(view)
    try { setView(await planViewApi.save(travelId, view)) } catch { setError(t('Nie udało się zapisać zmiany. Odśwież stronę.')) }
  }

  const { data: weather = [] } = useQuery<WeatherDay[]>({
    queryKey: queryKeys.weather.travel(travelId), queryFn: () => weatherApi.travel(travelId), staleTime: 1000 * 60 * 5,
  })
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

  if (isLoading) return <div className="tpv-loading" aria-busy="true"><LoaderCircle size={18} className="tpv-spin" />{t('Wczytywanie planu…')}</div>
  if (isError || !facts) return <p role="alert" className="tpv-error">{t('Nie udało się wczytać planu. Odśwież stronę.')}</p>

  const toolbar = editable && <div className="tpv-toolbar" role="toolbar" aria-label={t('Plan — generowanie')}>
    {hasAi && <button type="button" className="btn-primary" disabled={!!busy} onClick={async () => {
      if (view && !await confirm(t('Wszystkie dni, przegląd i rezerwacje powstaną od nowa z brudnopisu i danych podróży. Odhaczone punkty zostaną. Poprzednią wersję przywrócisz przyciskiem „Cofnij”.'), { title: t('Wygenerować cały plan od nowa?'), confirmLabel: t('Generuj') })) return
      run('all', t('Generuję cały plan — każdy dzień osobno, to potrwa 1–3 minuty…'))
    }}>{busy?.startsWith(t('Generuję cały')) ? <LoaderCircle size={15} className="tpv-spin" /> : <Sparkles size={15} />}{view ? t('Wygeneruj od nowa') : t('Wygeneruj plan z brudnopisu')}</button>}
    {hasAi && view && <button type="button" className="btn-secondary" disabled={!!busy} onClick={() => run('frame', t('Odświeżam przegląd, rezerwacje i wskazówki…'))}><RefreshCw size={15} />{t('Przegląd i rezerwacje')}</button>}
    {hasAi && view && <button type="button" className="btn-secondary" disabled={!!busy} onClick={async () => { setBusy(t('Przywracam…')); try { setView(await planViewApi.undo(travelId)) } catch { setError(t('Nie ma wcześniejszej wersji do przywrócenia.')) } finally { setBusy(null) } }}><Undo2 size={15} />{t('Cofnij generowanie')}</button>}
    <button type="button" className="btn-secondary" onClick={() => setPartyOpen(o => !o)} aria-expanded={partyOpen}><Users size={15} />{t('Skład:')} {people} {people === 1 ? 'osoba' : people < 5 ? 'osoby' : t('osób')}</button>
    {onOpenScratchpad && <button type="button" className="btn-secondary tpv-toolbar-end" onClick={onOpenScratchpad}><Pencil size={15} />{t('Brudnopis')}</button>}
  </div>

  const status = (busy || error) && <div className={`tpv-status${error ? ' is-error' : ''}`} role={error ? 'alert' : 'status'}>
    {busy ? <><LoaderCircle size={16} className="tpv-spin" />{busy}</> : <><AlertTriangle size={16} />{error}<button type="button" className="icon-btn" aria-label={t('Zamknij')} onClick={() => setError('')}><X size={14} /></button></>}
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
        <h2>{t('Plan jeszcze nie powstał')}</h2>
        <p>{hasAi ? t('Brudnopis to miejsce na wszystko: wklejone rozkłady, zrzuty map, notatki „może”. Z niego i z lotów, noclegów oraz składu ekipy AI ułoży plan dzień po dniu — z mapą, czasami przejazdów, cenami i listą rezerwacji.') : t('Trasę, rozpiskę dni i listę rzeczy do załatwienia zapiszesz w brudnopisie.')}</p>
        {!editable && <a className="btn-primary" href={`${window.location.pathname.replace(/\/travel\/([^/]+).*/, '/travel/$1/edit')}?tab=plan`}><Pencil size={14} />{t('Otwórz plan w edytorze')}</a>}
      </div>
    </section>
  }

  const prog = progress(view)
  const weatherByDate = new Map(weather.map(w => [w.date, w]))
  const country = facts.travel.countries.length === 1 ? facts.travel.countries[0] : undefined

  return <section className="tpv">
    {toolbar}{status}{party}
    <p className="tpv-progress">
      <span><b>{prog.done}</b> z {prog.all} {t('punktów planu wykonane')}</span>
      <span>{facts.people} {facts.people === 1 ? 'osoba' : facts.people < 5 ? 'osoby' : t('osób')}: {facts.party.map(p => p.age != null && p.age < 18 ? `${p.name} (${p.age})` : p.name).join(', ')}</span>
    </p>

    <div className="tpv-grid">
      <div className="jr-feed tpv-feed" ref={daysRef}>
        <span className="jr-spine" aria-hidden="true" />
        {days.map(d => <DayModule key={d.date} day={d} index={dayIndex(facts.travel.start, d.date)} country={country}
          weather={weatherByDate.get(d.date)} people={people} tickets={data!.tickets}
          editable={editable && hasAi} busy={!!busy}
          onRegenerate={() => run(`day:${d.date}`, `Układam od nowa ${shortDate(d.date)}…`)}
          onDone={async it => { setBusy(t('Zapisuję w podróży…')); try { setView((await planViewApi.execute(travelId, it.id)).view) } catch { setError(t('Nie udało się przenieść punktu do danych podróży.')) } finally { setBusy(null) } }}
          onEdit={it => setExecuting(it)}
          onStatus={async (it, s) => { try { setView(await planViewApi.setStatus(travelId, it.id, s)) } catch { setError(t('Nie udało się zmienić statusu.')) } }}
          travelId={travelId} />)}
      </div>
      <aside className={`tpv-side${mapOpen ? '' : ' is-map-hidden'}`}>
        {/* only the map stays pinned; bookings, budget and tips scroll under it */}
        <div className="tpv-side-map">
          <div className="jr-side-head">
            {mapOpen && activeDate && <span>{weekday(activeDate)}, {longDate(activeDate)}</span>}
            <button type="button" className="jr-side-toggle" onClick={toggleMap} aria-expanded={mapOpen} title={mapOpen ? t('Ukryj mapę') : t('Pokaż mapę')}>
              {mapOpen ? <EyeOff size={14} /> : <MapIcon size={14} />}{mapOpen ? t('Ukryj mapę') : t('Mapa')}
            </button>
          </div>
          {mapOpen && <PlanViewMap days={days} activeDate={activeDate} onPick={id => { const el = document.getElementById(`tpv-item-${id}`); el?.scrollIntoView({ behavior: 'smooth', block: 'center' }); el?.classList.add('is-flash'); window.setTimeout(() => el?.classList.remove('is-flash'), 1400) }} />}
        </div>
        <div className="tpv-side-sticky">
          <Bookings view={view} onToggle={b => save({ ...view, modules: { ...view.modules, bookings: { ...view.modules.bookings!, items: view.modules.bookings!.items.map(x => x.id === b.id ? { ...x, status: x.status === 'done' ? 'todo' : 'done' } : x) } } })} />
          <BudgetCard view={view} facts={facts} people={people} />
          <Tips view={view} />
        </div>
      </aside>
    </div>
    {view.generatedAt && <p className="tpv-foot">{t('Plan ułożony')} {new Date(view.generatedAt).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })}{view.model ? ` · ${view.model}` : ''}. Ceny i rozkłady to stan z planowania — sprawdź je przed wyjazdem.</p>}
    {executing && <ExecuteDialog travelId={travelId} item={executing} onClose={() => setExecuting(null)} onDone={v => { setView(v); setExecuting(null) }} />}
  </section>
}

interface WeatherDay { date: string; tempMax: number | null; tempMin: number | null; icon: string; description: string }

const dayIndex = (start: string, date: string) =>
  Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${start.slice(0, 10)}T00:00:00Z`)) / 86400000) + 1

const KIND_LABEL: Record<string, string> = { stay: t('Nocleg'), sight: t('Zwiedzanie'), activity: t('Aktywność'), free: t('Czas wolny'), note: t('Uwaga'), flight: t('Lot'), transport: t('Przejazd') }
const KIND_CAT: Record<string, string> = { stay: 'stay', sight: 'activity', activity: 'activity', free: 'other', note: 'other', flight: 'transport', transport: 'transport' }

/* ── one day ───────────────────────────────────────────────────────────── */

function DayModule({ day, index, country, weather, people, tickets, editable, busy, onRegenerate, onDone, onEdit, onStatus, travelId }: {
  day: PvDay; index: number; country?: string; weather?: WeatherDay
  people: number; tickets: Record<string, string[]>; editable: boolean; busy: boolean; travelId: string
  onRegenerate: () => void; onDone: (it: PvItem) => void; onEdit: (it: PvItem) => void; onStatus: (it: PvItem, s: 'planned' | 'done' | 'skipped') => void
}) {
  const strip = useMemo(() => routeStrip(day), [day])
  const dayCost = new Map<string, number>()
  for (const it of day.items) { const timer = it.source || it.status === 'skipped' ? undefined : itemTotal(it, people); if (timer != null) dayCost.set(it.currency || 'EUR', (dayCost.get(it.currency || 'EUR') ?? 0) + timer) }
  const live = day.items.filter(it => it.status !== 'skipped')
  const moveMin = live.reduce((s, it) => s + (itemMode(it) ? it.duration ?? 0 : 0), 0)
  const moveKm = live.reduce((s, it) => s + (itemMode(it) && itemMode(it) !== 'flight' ? it.distanceKm ?? 0 : 0), 0)
  const moves = live.filter(it => itemMode(it)).length
  const sights = live.filter(it => it.kind === 'sight' || it.kind === 'activity').length
  const done = day.items.filter(it => it.status === 'done').length
  return <section className="jr-day tpv-jday" id={`tpv-day-${day.date}`} data-date={day.date} aria-label={longDate(day.date)}>
    <aside className="jr-rail">
      <div className="jr-rail-head">
        <span className="jr-rail-label">{t('Dzień')}</span>
        <span className="jr-rail-num num">{String(index).padStart(2, '0')}</span>
      </div>
      <time className="jr-rail-date" dateTime={day.date}><span>{weekday(day.date)}</span>{longDate(day.date)}</time>
      {day.base && <p className="jr-rail-place">{country && <CountryFlag country={country} />}{day.base}</p>}
      {weather && <p className="jr-rail-weather">
        <WeatherIcon code={weather.icon} size={26} />
        {weather.tempMax != null && <strong className="num">{Math.round(weather.tempMax)}°</strong>}
        {weather.tempMin != null && <span className="num">/ {Math.round(weather.tempMin)}°</span>}
        {weather.description && <em>{weather.description}</em>}
      </p>}
      {dayCost.size > 0 && <div className="jr-rail-cost">
        <span>{t('Do wydania na miejscu')}</span>
        {[...dayCost].map(([c, v]) => <strong key={c} className="num">{money(v, c)}</strong>)}
      </div>}
      {(moveKm > 0 || moveMin > 0) && <p className="jr-rail-transit">
        <Route size={14} />
        {moveKm > 0 && <strong className="num">{km(moveKm)}</strong>}
        {moveMin > 0 && <span className="num">{minutes(moveMin)} {t('w drodze')}</span>}
      </p>}
      <ul className="jr-rail-counts">
        {moves > 0 && <li><Route size={13} /> {moves} {moves === 1 ? 'przejazd' : moves < 5 ? 'przejazdy' : t('przejazdów')}</li>}
        {sights > 0 && <li><Landmark size={13} /> {sights} {sights === 1 ? 'punkt zwiedzania' : 'punkty zwiedzania'}</li>}
        {done > 0 && <li><Check size={13} /> {done} {t('wykonane')}</li>}
      </ul>
    </aside>

    <div className="jr-day-body">
      <header className="tpv-jday-head">
        <h2>{day.title}</h2>
        {editable && <button type="button" className="btn-secondary tpv-day-regen" disabled={busy} onClick={onRegenerate} title={t('Ułóż ten dzień od nowa z brudnopisu (odhaczone punkty zostają)')}><RefreshCw size={14} />{t('Ułóż dzień')}</button>}
      </header>
      {day.summary && <p className="tpv-day-summary">{day.summary}</p>}

      {strip.stops.length > 1 && <ol className="tpv-strip" aria-label={t('Trasa dnia')}>
        {strip.stops.map((s, i) => {
          const hop = i > 0 ? strip.hops[i - 1] : undefined
          const Icon = hop && !hop.walkOnSite ? MODE_ICON[hop.mode] : null
          return <li key={`${s.itemId}-${i}`} className="tpv-strip-stop">
            {hop && <span className={`tpv-strip-hop mode-${hop.walkOnSite ? 'site' : hop.mode}`} title={hop.walkOnSite ? t('na miejscu') : `${MODE_LABEL[hop.mode]}${hop.duration ? `, ${minutes(hop.duration)}` : ''}`}>
              {Icon && <span className="tpv-strip-badge"><Icon size={12} />{hop.duration ? minutes(hop.duration) : ''}</span>}
            </span>}
            <a href={`#tpv-item-${s.itemId}`} className={`tpv-strip-node is-${s.kind}`}><i aria-hidden="true" /><span>{s.name}</span></a>
          </li>
        })}
      </ol>}

      <ol className="jr-items">
        {day.items.map(it => <ItemRow key={it.id} it={it} people={people} tickets={tickets} travelId={travelId}
          onDone={() => onDone(it)} onEdit={() => onEdit(it)} onStatus={s => onStatus(it, s)} />)}
      </ol>
      {!!day.notes?.length && <ul className="tpv-day-notes">{day.notes.map((n, i) => <li key={i}><AlertTriangle size={14} /><span>{n}</span></li>)}</ul>}
    </div>
  </section>
}

function ItemRow({ it, people, tickets, travelId, onDone, onEdit, onStatus }: {
  it: PvItem; people: number; tickets: Record<string, string[]>; travelId: string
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
  if (it.source && it.price != null) meta.push(<span key="p" className="tpv-price">{money(it.price, it.currency)}</span>)

  const cat = mode === 'walk' ? 'other' : KIND_CAT[it.kind] ?? 'other'
  const slim = it.kind === 'note' || it.kind === 'free'
  return <li id={`tpv-item-${it.id}`} className={`jr-item tpv-jitem is-${it.kind} status-${it.status}${it.optional ? ' is-optional' : ''}${it.source ? ' is-booked' : ''}${slim ? ' is-slim' : ''}${it.time ? '' : ' is-untimed'}`}>
    <span className={`jr-item-marker${mode === 'flight' ? ' is-flight' : ''}`} style={{ '--c': `var(--cat-${cat})` } as React.CSSProperties} title={mode ? MODE_LABEL[mode] : KIND_LABEL[it.kind]} aria-hidden="true"><Icon size={14} /></span>
    {it.time && <span className="jr-item-time num">{it.time}{it.endTime && <small>{it.endTime}</small>}</span>}
    <div className={`tpv-icard${total != null && !it.source ? ` ${t('has-stub')}` : ''}`}>
    <div className="tpv-item-body">
      <div className="tpv-item-head">
        <h3>{it.title}</h3>
        <div className="tpv-tags">
          {it.source && <span className="tpv-tag is-ok"><CheckCircle2 size={12} />{t('Zarezerwowane')}</span>}
          {it.booking?.required && !it.source && <span className="tpv-tag is-warn"><Ticket size={12} />{t('Kup wcześniej')}</span>}
          {it.optional && <span className="tpv-tag">{t('Opcjonalnie')}</span>}
          {it.status === 'done' && <span className="tpv-tag is-done"><Check size={12} />{t('Zrobione')}</span>}
          {it.status === 'skipped' && <span className="tpv-tag">{t('Pominięte')}</span>}
        </div>
      </div>
      {(it.from?.name || it.to?.name) && <p className="tpv-item-route">{it.from?.name}{it.from?.name && it.to?.name && <ArrowRight size={13} className="tpv-route-arrow" />}{it.to?.name}</p>}
      {!it.from && !it.to && it.place?.name && it.place.name !== it.title && <p className="tpv-item-route">{it.place.name}</p>}
      {!!meta.length && <p className="tpv-item-meta">{meta}</p>}
      {it.schedule && <p className="tpv-item-sched">{it.schedule}</p>}
      {(it.note || it.priceNote || it.alternatives?.length || it.booking?.ref) && <>
        <button type="button" className="tpv-more" aria-expanded={open} onClick={() => setOpen(o => !o)}>{open ? t('Zwiń szczegóły') : t('Szczegóły')}</button>
        {open && <div className="tpv-item-more">
          {it.note && <MarkdownText text={it.note} className="tpv-md" />}
          {it.priceNote && <p className="tpv-muted">{it.priceNote}</p>}
          {it.booking?.ref && <p>{t('Rezerwacja:')} <b>{it.booking.ref}</b></p>}
          {!!it.alternatives?.length && <div className="tpv-alts"><p>{t('Inne możliwości')}</p><ul>{it.alternatives.map((a, i) => <li key={i}>{a}</li>)}</ul></div>}
        </div>}
      </>}
      <div className="tpv-item-actions">
        {ticketUrls.map((u, i) => <a key={u} className="tpv-link" href={mediaUrl(u)} target="_blank" rel="noreferrer"><Ticket size={13} />{ticketUrls.length > 1 ? t('Bilet {i}', { i: i + 1 }) : t('Bilet')}</a>)}
        {it.booking?.link && <a className="tpv-link" href={it.booking.link} target="_blank" rel="noreferrer"><ExternalLink size={13} />{t('Strona')}</a>}
        {ref && <button type="button" className="tpv-link" onClick={() => openRecord(ref)}><ExternalLink size={13} />{it.source ? t('Rekord') : t('Zapis w podróży')}</button>}
        {it.kind !== 'note' && it.kind !== 'free' && <span className="tpv-exec" role="group" aria-label={t('Wykonanie')}>
          <button type="button" className={`tpv-exec-btn is-icon is-primary${it.status === 'done' ? ' is-on' : ''}`} aria-pressed={it.status === 'done'}
            onClick={it.status === 'done' ? () => onStatus('planned') : onDone}
            title={it.status === 'done' ? t('Wykonane zgodnie z planem (kliknij, aby cofnąć)') : it.source ? t('Zgodnie z planem: rekord już jest w danych') : t('Zgodnie z planem: zapisz w danych podróży tak, jak w planie')}
            aria-label={t('Zgodnie z planem')}><Check size={14} /></button>
          {!it.source && !it.recordRef && <button type="button" className="tpv-exec-btn is-icon" onClick={onEdit} title={t('Zmień i zapisz w danych podróży')} aria-label={t('Zmień i zapisz')}><Pencil size={14} /></button>}
          {it.status !== 'done' && <button type="button" className={`tpv-exec-btn is-icon is-quiet${it.status === 'skipped' ? ' is-on' : ''}`} aria-pressed={it.status === 'skipped'}
            onClick={() => onStatus(it.status === 'skipped' ? 'planned' : 'skipped')}
            title={it.status === 'skipped' ? t('Pominięte (kliknij, aby przywrócić)') : t('Pomiń')} aria-label={t('Pomiń')}><Ban size={14} /></button>}
        </span>}
      </div>
    </div>
    {total != null && !it.source && <div className="tpv-stub">
      <strong className="num">{money(total, it.currency)}</strong>
      <span>{people > 1 && it.priceBasis !== 'group' && it.price != null ? t('{price} / os.', { price: money(it.price, it.currency) }) : it.priceBasis === 'group' ? t('za całość') : t('na osobę')}</span>
    </div>}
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

function Bookings({ view, onToggle }: { view: PlanViewDoc; onToggle: (b: PvBooking) => void }) {
  const items = view.modules.bookings?.items ?? []
  if (!items.length) return null
  const done = items.filter(b => b.status === 'done').length
  const sorted = [...items].sort((a, b) => (a.status === 'done' ? 1 : 0) - (b.status === 'done' ? 1 : 0) || (a.due || a.forDate || '9').localeCompare(b.due || b.forDate || '9'))
  return <section className="tpv-card" aria-labelledby="tpv-bk">
    <header><h2 id="tpv-bk"><Ticket size={16} />{t('Rezerwacje i bilety')}</h2><span className="tpv-count">{done}/{items.length}</span></header>
    <div className="tpv-bar" aria-hidden="true"><i style={{ width: `${(done / items.length) * 100}%` }} /></div>
    <ul className="tpv-bookings">{sorted.map(b => <li key={b.id} className={b.status === 'done' ? 'is-done' : ''}>
      <label>
        <input type="checkbox" checked={b.status === 'done'} onChange={() => onToggle(b)} />
        <span className="tpv-bk-text">
          <b>{b.title}</b>
          {b.detail && <small>{b.detail}</small>}
          <small className="tpv-bk-meta">{[b.forDate && t('na {forDate}', { forDate: shortDate(b.forDate) }), b.due && b.status !== 'done' && t('do {due}', { due: shortDate(b.due) }), b.price != null && money(b.price, b.currency), b.ref && `nr ${b.ref}`].filter(Boolean).join(' · ')}</small>
        </span>
      </label>
      {b.link && <a href={b.link} target="_blank" rel="noreferrer" className="icon-btn" aria-label={t('Otwórz stronę: {title}', { title: b.title })}><ExternalLink size={14} /></a>}
    </li>)}</ul>
  </section>
}

function BudgetCard({ view, facts, people }: { view: PlanViewDoc; facts: PvFacts; people: number }) {
  const b = budget(view, people)
  const booked = bookedCosts(facts)
  if (!b.rows.length && !booked.length) return null
  return <section className="tpv-card" aria-labelledby="tpv-budget">
    <header><h2 id="tpv-budget"><Wallet size={16} />{t('Budżet')}</h2><span className="tpv-muted">{people} {people === 1 ? 'osoba' : people < 5 ? 'osoby' : t('osób')}</span></header>
    <table className="tpv-budget">
      <tbody>
        {booked.map(r => <tr key={`b-${r.currency}`}><th>{t('Już zarezerwowane')}</th><td>{money(r.total, r.currency)}</td></tr>)}
        {b.rows.map(r => <tr key={r.currency}><th>{t('Z planu na miejscu')}</th><td>{money(r.planned, r.currency)}<small>{r.done ? t('{done} wydane', { done: money(r.done, r.currency) }) : t('nic jeszcze nie wydane')}</small></td></tr>)}
        {b.rows.map(r => <tr key={`p-${r.currency}`} className="is-pp"><th>{t('Na osobę')}</th><td>{money(r.planned / Math.max(1, people), r.currency)}</td></tr>)}
      </tbody>
    </table>
    {b.unknown > 0 && <p className="tpv-muted">{b.unknown} {b.unknown === 1 ? 'przejazd' : 'przejazdy'} {t('bez ceny w planie.')}</p>}
  </section>
}

function Tips({ view }: { view: PlanViewDoc }) {
  const items = view.modules.tips?.items ?? []
  if (!items.length) return null
  const ICON = { warn: AlertTriangle, tip: Lightbulb, info: Info }
  return <section className="tpv-card" aria-labelledby="tpv-tips">
    <header><h2 id="tpv-tips"><Lightbulb size={16} />{t('Warto wiedzieć')}</h2></header>
    <ul className="tpv-tips">{items.map((entry, i) => { const I = ICON[entry.tone]; return <li key={i} className={`is-${entry.tone}`}><I size={14} /><MarkdownText text={entry.text} className="tpv-md" /></li> })}</ul>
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
    <p className="tpv-muted">{t('Plan liczy ceny dla tej ekipy. Wiek podaj przy dzieciach — muzea i parki często mają dla nich bilety darmowe albo ulgowe.')}</p>
    <ul>{rows.map((r, i) => <li key={i}>
      <input className="field" aria-label={t('Imię')} value={r.name} onChange={e => setRows(rows.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} />
      <input className="field tpv-age" aria-label={t('Wiek: {name}', { name: r.name })} inputMode="numeric" placeholder={t('dorosły')} value={r.age} onChange={e => setRows(rows.map((x, j) => j === i ? { ...x, age: e.target.value.replace(/\D/g, '').slice(0, 3) } : x))} />
      <button type="button" className="icon-btn" aria-label={t('Usuń: {name}', { name: r.name })} onClick={() => setRows(rows.filter((_, j) => j !== i))}><X size={14} /></button>
    </li>)}</ul>
    <div className="tpv-party-actions">
      <button type="button" className="btn-secondary" onClick={() => setRows([...rows, { name: '', age: '' }])}><Plus size={14} />{t('Dodaj osobę')}</button>
      <span />
      <button type="button" className="btn-secondary" onClick={onClose}>{t('Anuluj')}</button>
      <button type="submit" className="btn-primary" disabled={saving}>{saving ? <LoaderCircle size={14} className="tpv-spin" /> : <Check size={14} />}{t('Zapisz skład')}</button>
    </div>
  </form>
}
