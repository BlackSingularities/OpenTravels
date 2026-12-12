import { useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link2, Route, Satellite, Search, Ticket, X } from 'lucide-react'
import { Car, Plane } from '../../components/icons/vehicleIcons'
import { travelsApi } from '../../api/travels'
import { queryKeys } from '../../config/queryKeys'
import { transportTypeLabel } from '../../config/constants'
import { getTransportIcon } from '../../utils/transportIcons'
import type { CarTrip, Flight, OtherTransport } from '../../types'
import { carLeg, flightLeg, legStats, otherLeg, type TransportLeg } from '../../features/transport/transportItems'
import { EdAdd, EdBadge, EdChips, EdDays, EdEmpty, EdLoading, EdRow, EdStep, fmtMoney, useEdToast, type Chip } from '../../features/editor-kit/EditorKit'
import FlightsTab from './transport/FlightsTab'
import CarTripsTab from './transport/CarTripsTab'
import OtherTransportTab, { OTHER_TYPES } from './transport/OtherTransportTab'
import type { KindHandle } from './transport/kindTab'
import { locale, t } from '../../i18n'
import { MAIN } from '../../config/currency'

type Kind = 'flight' | 'car' | 'other'
interface Row { kind: Kind; leg: TransportLeg; raw: Flight | CarTrip | OtherTransport }

const fmtMinutes = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`)

export default function StepTransport({ travelId, tripStart }: { travelId: string; tripStart?: string }) {
  const { data, isLoading } = useQuery({ queryKey: queryKeys.travels.transport(travelId), queryFn: () => travelsApi.transport(travelId) })
  const [filter, setFilter] = useState<string>('all')
  const [q, setQ] = useState('')
  const toast = useEdToast()
  const flights = useRef<KindHandle<Flight>>(null)
  const cars = useRef<KindHandle<CarTrip>>(null)
  const others = useRef<KindHandle<OtherTransport>>(null)

  const rows = useMemo<Row[]>(() => [
    ...(Array.isArray(data?.flights) ? data.flights : []).map((f: Flight) => ({ kind: 'flight' as const, leg: flightLeg(f), raw: f })),
    ...(Array.isArray(data?.carTrips) ? data.carTrips : []).map((c: CarTrip) => ({ kind: 'car' as const, leg: carLeg(c), raw: c })),
    ...(Array.isArray(data?.other) ? data.other : []).map((o: OtherTransport) => ({ kind: 'other' as const, leg: otherLeg(o), raw: o })),
  ], [data])

  const chips = useMemo<Chip<string>[]>(() => {
    const count = (mode: string) => rows.filter(r => r.leg.mode === mode).length
    const used = OTHER_TYPES.filter(entry => count(entry) > 0)
    return [
      { key: 'all', label: t('Wszystko'), count: rows.length },
      { key: 'flight', label: t('Loty'), count: count('flight'), icon: <Plane size={14} /> },
      { key: 'car', label: t('Samochód'), count: count('car'), icon: <Car size={14} /> },
      ...used.map(entry => { const I = getTransportIcon(entry); return { key: entry, label: transportTypeLabel(entry), count: count(entry), icon: <I size={14} /> } }),
    ]
  }, [rows])

  const needle = q.trim().toLocaleLowerCase('pl-PL')
  const visible = rows.filter(r => (filter === 'all' || r.leg.mode === filter)
    && (!needle || [r.leg.from, r.leg.to, r.leg.carrier, r.leg.number, r.leg.fromSub, r.leg.toSub].join(' ').toLocaleLowerCase('pl-PL').includes(needle)))
  const stats = legStats(rows.map(r => r.leg))

  const add = (key?: string) => {
    if (key === 'flight') flights.current?.add()
    else if (key === 'car') cars.current?.add()
    else others.current?.add(key && key !== 'all' ? key : 'train')
  }
  const handle = (r: Row) => (r.kind === 'flight' ? flights : r.kind === 'car' ? cars : others).current as KindHandle<unknown> | null
  const addOptions = [
    { key: 'flight', label: t('Lot'), icon: <Plane size={16} /> },
    { key: 'car', label: t('Przejazd samochodem'), icon: <Car size={16} /> },
    ...OTHER_TYPES.map(entry => { const I = getTransportIcon(entry); return { key: entry, label: transportTypeLabel(entry), icon: <I size={16} /> } }),
  ]
  const filterLabel = chips.find(c => c.key === filter)?.label

  return <EdStep title={t('Transport')}
    lead={t('Wszystkie przejazdy tej podróży w jednym miejscu, ułożone po dniach. Cena w {currency}, czas i dystans liczą się same z kursu waluty, stref czasowych i śladu GPX.', { currency: MAIN })}
    figures={rows.length ? [
      { label: t('Przejazdy'), value: stats.count },
      { label: t('Dystans'), value: stats.km ? <>{stats.km.toLocaleString(locale)}<small>km</small></> : '—' },
      { label: t('W drodze'), value: stats.minutes ? fmtMinutes(stats.minutes) : '—' },
      { label: t('Koszt'), value: stats.pln ? fmtMoney(stats.pln) : '—', hint: t('Suma cen w {currency}; ceny z powiązanych aktywności nie są doliczane', { currency: MAIN }) },
    ] : undefined}
    actions={<EdAdd label={t('Dodaj przejazd')} options={filter !== 'all' ? addOptions.filter(o => o.key === filter) : addOptions} onAdd={add} />}
    toolbar={rows.length > 0 ? <>
      <EdChips chips={chips} value={filter} onChange={setFilter} label={t('Rodzaj transportu')} />
      <label className="ed-search"><Search size={14} /><input value={q} onChange={e => setQ(e.target.value)} placeholder={t('Szukaj miasta, przewoźnika…')} aria-label={t('Szukaj')} />
        {q && <button type="button" className="icon-btn" onClick={() => setQ('')} aria-label={t('Wyczyść')}><X size={12} /></button>}</label>
    </> : undefined}>
    {toast.node}
    {isLoading ? <EdLoading /> : rows.length === 0 ? (
      <EdEmpty icon={<Route size={22} />} title={t('Nie ma jeszcze żadnego przejazdu')}
        text={t('Dodaj lot, przejazd autem albo pociąg, autobus czy prom. Bilety i ślad GPX dołączysz w tym samym formularzu.')}
        action={<EdAdd label={t('Dodaj pierwszy przejazd')} options={addOptions} onAdd={add} />} />
    ) : visible.length === 0 ? (
      <EdEmpty title={needle ? t('Nic nie pasuje do wyszukiwania') : t('Brak pozycji: {filterLabel}', { filterLabel })}
        action={<button type="button" className="btn-secondary" onClick={() => { setQ(''); setFilter('all') }}>{t('Pokaż wszystko')}</button>} />
    ) : (
      <EdDays items={visible} dateOf={r => r.leg.date} tripStart={tripStart} render={r => {
        const l = r.leg
        const I = getTransportIcon(l.mode)
        const raw = r.raw as Flight & CarTrip & OtherTransport
        const priced = l.price > 0
        return <EdRow key={l.id} tone={r.kind === 'other' ? 'ground' : r.kind} icon={<I size={20} />}
          time={l.depTime ?? ''}
          title={<>{l.from}{l.fromSub && <small className="ed-code">{l.fromSub}</small>} → {l.to}{l.toSub && <small className="ed-code">{l.toSub}</small>}</>}
          meta={[
            r.kind === 'other' ? l.label : null,
            [l.carrier, l.number].filter(Boolean).join(' '),
            l.depTime && l.arrTime ? `${l.depTime}–${l.arrTime}${l.overnight ? ` (+${l.overnight})` : ''}` : null,
            l.minutes ? fmtMinutes(l.minutes) : null,
            l.km ? `${Math.round(l.km).toLocaleString(locale)} km` : null,
          ]}
          badges={<>
            {raw.gpxUrl && <EdBadge tone="ok" title={t('Ślad GPX')}><Route size={11} />GPX</EdBadge>}
            {raw.csvFile && <EdBadge tone="info" title={t('Trasa z FlightRadar24')}><Satellite size={11} />{t('FR24')}</EdBadge>}
            {((raw.ticketUrls?.length ?? 0) + (raw.ticketFile?.length ?? 0)) > 0 && <EdBadge title={t('Dołączony bilet')}><Ticket size={11} /></EdBadge>}
            {l.sharedPrice && <EdBadge tone="warn" title={t('Cena z powiązanej aktywności — tylko informacyjnie')}><Link2 size={11} />{t('wspólny koszt')}</EdBadge>}
          </>}
          price={priced ? fmtMoney(l.price, l.currency) : l.sharedPrice && raw.linkedAttractionPrice ? fmtMoney(Number(raw.linkedAttractionPrice), raw.linkedAttractionCurrency || MAIN) : undefined}
          priceNote={priced && l.currency !== MAIN && l.pricePln ? `≈ ${fmtMoney(Math.round(l.pricePln))}` : l.sharedPrice ? t('z aktywności') : undefined}
          onOpen={() => handle(r)?.edit(r.raw)}
          onDuplicate={() => void handle(r)?.duplicate(r.raw)}
          onDelete={() => void handle(r)?.remove(r.raw.id)} />
      }} />
    )}
    <FlightsTab ref={flights} travelId={travelId} onToast={toast.show} />
    <CarTripsTab ref={cars} travelId={travelId} onToast={toast.show} />
    <OtherTransportTab ref={others} travelId={travelId} onToast={toast.show} />
  </EdStep>
}
