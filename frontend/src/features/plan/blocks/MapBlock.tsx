import { useEffect, useRef, useState } from 'react'
import {
  Route, Plus, Trash2, Search, MapPin, Crosshair,
  ArrowDown, ArrowUp, ExternalLink, Users, X, Moon,
} from 'lucide-react'
import { TrainFront, Bus, Car, Plane, Ship, Footprints, Bike, CarTaxiFront, Metro, OtherTransport } from '../../../components/icons/vehicleIcons'
import client from '../../../api/client'
import type { PlanBlock, PlanLegOption, PlanMapLeg, PlanMapPlace, PlanTransportMode } from '../../../types'
import { planId } from '../../../components/travel/plan/planImport'
import TripMap from './TripMap'
import { KIND_LABEL, KINDS, MODE_LABEL, MODES, mapTotals, money, optionCost, pickedOption, shortPl } from '../planModel'
import { t } from '../../../i18n'

type MapBlockT = Extract<PlanBlock, { type: 'map' }>

export const MODE_ICON: Record<PlanTransportMode, typeof Bus> = {
  train: TrainFront, bus: Bus, car: Car, flight: Plane, ferry: Ship, walk: Footprints, bike: Bike, taxi: CarTaxiFront, metro: Metro, other: OtherTransport,
}

export default function MapBlock({ block, editable, onChange }: { block: MapBlockT; editable: boolean; onChange: (b: MapBlockT) => void }) {
  const [active, setActive] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const set = (patch: Partial<MapBlockT>) => onChange({ ...block, ...patch })
  const setPlace = (id: string, p: Partial<PlanMapPlace>) => set({ places: block.places.map(x => x.id === id ? { ...x, ...p } : x) })
  const setLeg = (id: string, p: Partial<PlanMapLeg>) => set({ legs: block.legs.map(x => x.id === id ? { ...x, ...p } : x) })
  const addPlace = (p: Omit<PlanMapPlace, 'id' | 'kind'> & { kind?: PlanMapPlace['kind'] }) => {
    const place: PlanMapPlace = { id: planId('pl'), kind: 'city', ...p }
    const prev = block.places[block.places.length - 1]
    // A new stop on the route gets a leg from the previous one, ready for options.
    const legs = prev ? [...block.legs, { id: planId('leg'), from: prev.id, to: place.id, options: [] }] : block.legs
    set({ places: [...block.places, place], legs }); setActive(place.id)
  }
  const removePlace = (id: string) => set({ places: block.places.filter(p => p.id !== id), legs: block.legs.filter(l => l.from !== id && l.to !== id) })
  const movePlace = (i: number, d: -1 | 1) => {
    const j = i + d; if (j < 0 || j >= block.places.length) return
    const places = [...block.places];[places[i], places[j]] = [places[j], places[i]]; set({ places })
  }
  const { totals, missing } = mapTotals(block.legs, block.people, block.currency)
  const legsFrom = (id: string) => block.legs.filter(l => l.from === id)
  const orphan = block.legs.filter(l => !block.places.some(p => p.id === l.from))

  return <div className="plan-mapcard">
    <TripMap places={block.places} legs={block.legs} activeId={active} onSelect={id => { setActive(id); document.getElementById(`place-${id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }}
      onMove={editable ? (id, lat, lon) => setPlace(id, { lat, lon }) : undefined}
      adding={editable && adding} onAdd={(lat, lon) => { addPlace({ name: t('Miejsce {places}', { places: block.places.length + 1 }), lat, lon }); setAdding(false) }} />

    <div className="plan-mapcard-bar">
      <div className="plan-legend" aria-label={t('Legenda linii')}>
        {(['train', 'bus', 'car', 'flight', 'ferry', 'walk'] as const).map(m => <span key={m} className={`plan-legend-item is-${m}`}><i />{MODE_LABEL[m]}</span>)}
      </div>
      <label className="plan-people"><Users size={14} />
        {editable ? <input type="number" min={1} max={500} value={block.people} onChange={e => set({ people: Math.max(1, Math.min(500, +e.target.value || 1)) })} aria-label={t('Liczba osób')} /> : <b>{block.people}</b>}
        <span>{block.people === 1 ? 'osoba' : block.people < 5 ? 'osoby' : t('osób')}</span>
      </label>
      {editable && <label className="plan-people"><span>{t('Waluta')}</span><input className="is-cur" value={block.currency} maxLength={8} onChange={e => set({ currency: e.target.value.toUpperCase() })} aria-label={t('Domyślna waluta')} /></label>}
    </div>

    {editable && <div className="plan-mapcard-add">
      <PlaceSearch onPick={hit => addPlace({ name: hit.name, lat: hit.lat, lon: hit.lon, address: hit.address })} />
      <button type="button" className={`plan-tool${adding ? ' is-on' : ''}`} aria-pressed={adding} onClick={() => setAdding(a => !a)}><Crosshair size={14} /><span>{adding ? t('Kliknij na mapie…') : t('Wskaż na mapie')}</span></button>
      <button type="button" className="plan-tool" onClick={() => addPlace({ name: '' })}><Plus size={14} /><span>{t('Miejsce bez mapy')}</span></button>
    </div>}

    {block.places.length === 0
      ? <p className="plan-card-empty">{editable ? t('Wyszukaj pierwsze miejsce albo wygeneruj mapkę z opisu (przycisk „Mapka z AI” na wstążce).') : t('Mapka jest pusta.')}</p>
      : <ol className="plan-route">
        {block.places.map((p, i) => <li key={p.id} id={`place-${p.id}`} className={`plan-stop${active === p.id ? ' is-active' : ''}`} onFocusCapture={() => setActive(p.id)}>
          <div className="plan-stop-head">
            <span className={`plan-pin is-${p.kind}`} aria-hidden>{i + 1}</span>
            {editable ? <div className="plan-stop-fields">
              <input className="plan-stop-name" value={p.name} placeholder={t('Nazwa miejsca')} onChange={e => setPlace(p.id, { name: e.target.value })} aria-label={t('Nazwa miejsca {i}', { i: i + 1 })} />
              <select value={p.kind} onChange={e => setPlace(p.id, { kind: e.target.value as PlanMapPlace['kind'] })} aria-label={t('Rodzaj miejsca')}>{KINDS.map(k => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select>
              <input type="date" value={p.date ?? ''} onChange={e => setPlace(p.id, { date: e.target.value || undefined })} aria-label={t('Data')} />
              <label className="plan-inline is-nights"><Moon size={13} /><input type="number" min={0} max={365} value={p.nights ?? ''} placeholder="noce" onChange={e => setPlace(p.id, { nights: e.target.value === '' ? undefined : Math.max(0, +e.target.value) })} aria-label={t('Liczba nocy')} /></label>
              <span className="plan-stop-tools">
                <button type="button" className="icon-btn" aria-label={t('Wyżej')} disabled={i === 0} onClick={() => movePlace(i, -1)}><ArrowUp size={14} /></button>
                <button type="button" className="icon-btn" aria-label={t('Niżej')} disabled={i === block.places.length - 1} onClick={() => movePlace(i, 1)}><ArrowDown size={14} /></button>
                <button type="button" className="icon-btn plan-row-del" aria-label={t('Usuń miejsce')} onClick={() => removePlace(p.id)}><Trash2 size={14} /></button>
              </span>
            </div> : <div className="plan-stop-title">
              <b>{p.name || t('Bez nazwy')}</b>
              <span className="plan-stop-meta">{[KIND_LABEL[p.kind], p.date && shortPl(p.date), p.nights ? `${p.nights} ${p.nights === 1 ? 'noc' : p.nights < 5 ? 'noce' : 'nocy'}` : ''].filter(Boolean).join(', ')}</span>
            </div>}
          </div>
          {editable ? <input className="plan-stop-note" value={p.note ?? ''} placeholder={t('Notatka: adres, co zobaczyć, gdzie zaparkować…')} onChange={e => setPlace(p.id, { note: e.target.value || undefined })} aria-label={t('Notatka do miejsca')} />
            : p.note && <p className="plan-stop-note-text">{p.note}</p>}
          {editable && p.lat == null && <PlaceSearch compact initial={p.name} onPick={hit => setPlace(p.id, { lat: hit.lat, lon: hit.lon, address: hit.address })} label={t('Znajdź na mapie')} />}
          {legsFrom(p.id).map(leg => <LegCard key={leg.id} leg={leg} block={block} editable={editable} onChange={l => setLeg(leg.id, l)} onRemove={() => set({ legs: block.legs.filter(l => l.id !== leg.id) })} />)}
          {editable && i < block.places.length - 1 && !block.legs.some(l => l.from === p.id && l.to === block.places[i + 1].id) &&
            <button type="button" className="plan-add-line is-leg" onClick={() => set({ legs: [...block.legs, { id: planId('leg'), from: p.id, to: block.places[i + 1].id, options: [] }] })}><Plus size={14} />{t('Przejazd do:')} {block.places[i + 1].name || t('miejsca {i}', { i: i + 2 })}</button>}
        </li>)}
        {orphan.map(leg => <LegCard key={leg.id} leg={leg} block={block} editable={editable} onChange={l => setLeg(leg.id, l)} onRemove={() => set({ legs: block.legs.filter(l => l.id !== leg.id) })} />)}
      </ol>}

    {block.legs.length > 0 && <footer className="plan-mapcard-total">
      <span>{t('Przejazdy razem')}</span>
      {totals.length ? totals.map(tItem => <span key={tItem.currency} className="plan-total-figure">
        <b>{money(tItem.total, tItem.currency)}</b><small>{t('za')} {block.people} {block.people === 1 ? t('osobę') : block.people < 5 ? 'osoby' : t('osób')}</small>
        {block.people > 1 && <><b>{money(tItem.perPerson, tItem.currency)}</b><small>{t('na osobę')}</small></>}
      </span>) : <span className="plan-total-figure"><small>{t('brak cen')}</small></span>}
      {missing > 0 && <small className="plan-total-note">{missing} {missing === 1 ? 'przejazd' : 'przejazdy'} {t('bez ceny')}</small>}
    </footer>}
  </div>
}

function LegCard({ leg, block, editable, onChange, onRemove }: { leg: PlanMapLeg; block: MapBlockT; editable: boolean; onChange: (l: Partial<PlanMapLeg>) => void; onRemove: () => void }) {
  const from = block.places.find(p => p.id === leg.from), to = block.places.find(p => p.id === leg.to)
  const picked = pickedOption(leg)
  const setOpt = (id: string, p: Partial<PlanLegOption>) => onChange({ options: leg.options.map(o => o.id === id ? { ...o, ...p } : o) })
  const choose = (id: string) => onChange({ options: leg.options.map(o => ({ ...o, chosen: o.id === id ? true : undefined })) })
  const addOpt = () => onChange({ options: [...leg.options, { id: planId('opt'), mode: picked?.mode ?? 'train', priceBasis: 'person', chosen: leg.options.length ? undefined : true }] })
  return <section className="plan-leg" aria-label={t('Przejazd {name} – {name2}', { name: from?.name ?? '', name2: to?.name ?? '' })}>
    <header className="plan-leg-head">
      <span className="plan-leg-route">{from?.name || '?'} <Route size={13} aria-hidden /> {to?.name || '?'}</span>
      {editable ? <input type="date" value={leg.date ?? ''} onChange={e => onChange({ date: e.target.value || undefined })} aria-label={t('Data przejazdu')} />
        : leg.date && <span className="plan-leg-date">{shortPl(leg.date)}</span>}
      {leg.options.length > 1 && <span className="plan-leg-count">{leg.options.length} {t('możliwości')}</span>}
      {editable && <button type="button" className="icon-btn plan-row-del" aria-label={t('Usuń przejazd')} onClick={onRemove}><X size={14} /></button>}
    </header>
    {leg.options.length === 0 && <p className="plan-card-empty">{editable ? t('Dodaj sposób dojazdu: pociąg, autobus, auto…') : t('Sposób dojazdu do ustalenia.')}</p>}
    <ul className="plan-options">
      {leg.options.map(o => {
        const Icon = MODE_ICON[o.mode]
        const cost = optionCost(o, block.people, block.currency)
        const isPicked = picked?.id === o.id
        return <li key={o.id} className={`plan-option is-${o.mode}${isPicked ? ' is-picked' : ''}`}>
          {leg.options.length > 1 && editable && <button type="button" className="plan-option-pick" role="radio" aria-checked={isPicked} aria-label={t('Wybierz tę możliwość')} onClick={() => choose(o.id)} />}
          <span className="plan-option-mode"><Icon size={16} /></span>
          {editable ? <div className="plan-option-edit">
            <select value={o.mode} onChange={e => setOpt(o.id, { mode: e.target.value as PlanTransportMode })} aria-label={t('Środek transportu')}>{MODES.map(m => <option key={m} value={m}>{MODE_LABEL[m]}</option>)}</select>
            <input value={o.operator ?? ''} placeholder={t('Przewoźnik, linia')} onChange={e => setOpt(o.id, { operator: e.target.value || undefined })} aria-label={t('Przewoźnik')} />
            <input className="is-time" value={o.depart ?? ''} placeholder={t('odj.')} onChange={e => setOpt(o.id, { depart: e.target.value || undefined })} aria-label={t('Odjazd')} />
            <input className="is-time" value={o.arrive ?? ''} placeholder={t('przyj.')} onChange={e => setOpt(o.id, { arrive: e.target.value || undefined })} aria-label={t('Przyjazd')} />
            <input className="is-dur" value={o.duration ?? ''} placeholder={t('czas, np. 2 h 10 min')} onChange={e => setOpt(o.id, { duration: e.target.value || undefined })} aria-label={t('Czas przejazdu')} />
            <span className="plan-price-edit">
              <input type="number" min={0} step="0.01" value={o.price ?? ''} placeholder="cena" onChange={e => setOpt(o.id, { price: e.target.value === '' ? undefined : Math.max(0, +e.target.value), estimated: undefined })} aria-label={t('Cena')} />
              <input className="is-cur" value={o.currency ?? ''} placeholder={block.currency} maxLength={8} onChange={e => setOpt(o.id, { currency: e.target.value.toUpperCase() || undefined })} aria-label={t('Waluta')} />
              <span className="plan-seg-mini" role="group" aria-label={t('Cena za')}>
                <button type="button" aria-pressed={o.priceBasis === 'person'} onClick={() => setOpt(o.id, { priceBasis: 'person' })}>{t('za osobę')}</button>
                <button type="button" aria-pressed={o.priceBasis === 'group'} onClick={() => setOpt(o.id, { priceBasis: 'group' })}>{t('za wszystkich')}</button>
              </span>
            </span>
            <input className="is-wide" value={o.note ?? ''} placeholder={t('Notatka: przesiadka, bilet online, rezerwacja miejsc…')} onChange={e => setOpt(o.id, { note: e.target.value || undefined })} aria-label={t('Notatka')} />
            <input className="is-wide" value={o.link ?? ''} placeholder={t('Link do rozkładu lub biletów')} onChange={e => setOpt(o.id, { link: e.target.value || undefined })} aria-label={t('Link')} />
            <button type="button" className="icon-btn plan-row-del" aria-label={t('Usuń możliwość')} onClick={() => onChange({ options: leg.options.filter(x => x.id !== o.id) })}><Trash2 size={14} /></button>
          </div> : <div className="plan-option-read">
            <div className="plan-option-line">
              <b>{MODE_LABEL[o.mode]}</b>{o.operator && <span>{o.operator}</span>}
              {isPicked && leg.options.length > 1 && <span className="plan-option-chosen">{t('wybrane')}</span>}
              {(o.depart || o.arrive) && <span className="plan-option-times">{o.depart ?? '…'}–{o.arrive ?? '…'}</span>}
              {o.duration && <span className="plan-option-dur">{o.duration}</span>}
              {o.link && <a href={o.link} target="_blank" rel="noopener noreferrer" className="plan-option-link"><ExternalLink size={12} />{t('rozkład')}</a>}
            </div>
            {o.note && <p className="plan-option-note">{o.note}</p>}
          </div>}
          {cost.total != null && <div className="plan-option-price">
            <b>{money(o.price!, cost.currency)}</b>
            <small>{o.priceBasis === 'person' ? t('za osobę') : t('za wszystkich')}{o.estimated ? t(', szacunek') : ''}</small>
            {block.people > 1 && <small className="plan-option-derived">{o.priceBasis === 'person' ? t('{total} razem', { total: money(cost.total, cost.currency) }) : t('{perPerson} / os.', { perPerson: money(cost.perPerson!, cost.currency) })}</small>}
          </div>}
        </li>
      })}
    </ul>
    {editable && <button type="button" className="plan-add-line" onClick={addOpt}><Plus size={14} />{leg.options.length ? t('Inna możliwość dojazdu') : t('Dodaj sposób dojazdu')}</button>}
  </section>
}

interface Hit { name: string; lat: number; lon: number; address: string }

function PlaceSearch({ onPick, compact, initial = '', label = t('Dodaj miejsce') }: { onPick: (h: Hit) => void; compact?: boolean; initial?: string; label?: string }) {
  const [q, setQ] = useState(compact ? initial : '')
  const [hits, setHits] = useState<Hit[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const timer = useRef<number>(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const search = async (query: string) => {
    if (query.trim().length < 2) { setHits([]); return }
    setBusy(true); setError('')
    try {
      const { data } = await client.get('/geocode/search', { params: { q: query.trim(), limit: 6 } })
      setHits((data as Array<{ lat: number; lon: number; display_name: string }>).map(d => ({ lat: d.lat, lon: d.lon, address: d.display_name, name: d.display_name.split(',')[0] })))
    } catch { setError(t('Wyszukiwarka miejsc nie odpowiada — spróbuj za chwilę albo wskaż miejsce na mapie.')) }
    finally { setBusy(false) }
  }
  return <div className={`plan-place-search${compact ? ' is-compact' : ''}`}>
    <label><Search size={14} /><input value={q} placeholder={compact ? t('Szukaj tego miejsca na mapie') : t('Dodaj miejsce: miasto, hotel, dworzec…')} aria-label={label}
      onChange={e => { setQ(e.target.value); window.clearTimeout(timer.current); const v = e.target.value; timer.current = window.setTimeout(() => search(v), 450) }}
      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (hits[0]) { onPick(hits[0]); setQ(''); setHits([]) } else search(q) } if (e.key === 'Escape') setHits([]) }} />
      {busy && <span className="plan-spin" aria-label={t('Szukam')} />}</label>
    {error && <p className="plan-inline-error" role="alert">{error}</p>}
    {hits.length > 0 && <ul className="plan-place-hits" role="listbox">{hits.map((h, i) => <li key={i}>
      <button type="button" role="option" aria-selected={false} onClick={() => { onPick(h); setQ(''); setHits([]) }}><MapPin size={13} /><span><b>{h.name}</b><small>{h.address}</small></span></button>
    </li>)}</ul>}
  </div>
}
