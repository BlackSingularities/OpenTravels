import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { statisticsApi } from '../api/index'
import { queryKeys } from '../config/queryKeys'
import { useChartPalette } from '../config/chartTheme'
import { TRANSPORT_CONFIG, transportTypeLabel, normalizeTransportType } from '../config/constants'
import { formatCurrency, pluralize } from '../utils/formatters'
import { Fig, Figs, Ranked, Flag, Record } from '../components/statistics/ReportParts'
import PageBar from '../components/ui/PageBar'
import RouteMap, { greatCircle, toLatLng, type MapLayer, type MapPin } from '../features/journey/RouteMap'
import { locale, t } from '../i18n'

/**
 * Statystyki — one page for everything (it used to be „Ogólne” plus „Transport i lotniska”).
 * It reads like a travel log: chapters on the right (Świat, Czas, Droga, Pieniądze, Noclegi,
 * Na miejscu, Rekordy), an index on the left that carries each chapter's headline number and
 * follows the scroll. The flight network is the page's one large picture.
 */

const EARTH_KM = 40075
const MOON_KM = 384400
const nf = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 })
const n1 = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 })
const money = (v?: number) => (v ? formatCurrency(Math.round(v)) : '—')
const dur = (min?: number) => {
  if (!min) return '—'
  const h = Math.floor(min / 60), m = Math.round(min % 60)
  return h ? (m ? `${nf.format(h)} h ${m} min` : `${nf.format(h)} h`) : `${m} min`
}

const AMENITY: Record<string, string> = {
  wifi: 'Wi-Fi', airConditioning: t('Klimatyzacja'), kitchen: t('Kuchnia'), washingMachine: t('Pralka'), balcony: t('Balkon'), elevator: t('Winda'),
}

const CAT: Record<string, { label: string; tone: string }> = {
  transport: { label: t('Transport'), tone: 'var(--cat-transport)' },
  zakwaterowanie: { label: t('Noclegi'), tone: 'var(--cat-stay)' },
  jedzenie: { label: t('Jedzenie'), tone: 'var(--cat-food)' },
  atrakcje: { label: t('Atrakcje'), tone: 'var(--cat-activity)' },
  zakupy: { label: t('Zakupy'), tone: 'var(--cat-shopping)' },
  pamiątki: { label: t('Zakupy'), tone: 'var(--cat-shopping)' },
  inne: { label: t('Inne'), tone: 'var(--ink-4)' },
}

/** Parts that have something to say, joined into one sentence. */
const sentence = (parts: string[]) => {
  const s = parts.filter(Boolean).join(', ')
  return s ? `${s.charAt(0).toUpperCase()}${s.slice(1)}.` : undefined
}

interface Chapter { id: string; title: string; figure: string; show: boolean }

/** One chapter: a wide title, one sentence that says what it found, then its figures. */
function Chapter({ id, title, lead, children }: { id: string; title: string; lead?: ReactNode; children: ReactNode }) {
  return (
    <section id={`sx-${id}`} className="sx-ch" aria-labelledby={`sx-${id}-h`}>
      <header className="sx-ch-head">
        <h2 id={`sx-${id}-h`}>{title}</h2>
        {lead && <p>{lead}</p>}
      </header>
      {children}
    </section>
  )
}

/** The chapter in view, for the index. */
function useChapterInView(ids: string[]) {
  const [active, setActive] = useState(ids[0])
  useEffect(() => {
    const root = document.querySelector('.main-content')
    const els = ids.map(id => document.getElementById(`sx-${id}`)).filter((e): e is HTMLElement => !!e)
    if (!els.length) return
    const seen = new Map<string, number>()
    const io = new IntersectionObserver(entries => {
      for (const e of entries) seen.set(e.target.id.slice(3), e.isIntersecting ? e.boundingClientRect.top : Infinity)
      const top = [...seen.entries()].filter(([, v]) => v !== Infinity).sort((a, b) => Math.abs(a[1]) - Math.abs(b[1]))[0]
      if (top) setActive(top[0])
    }, { root, rootMargin: '-10% 0px -55% 0px' })
    els.forEach(e => io.observe(e))
    return () => io.disconnect()
  }, [ids.join('|')])
  return active
}

export default function StatisticsPage() {
  const palette = useChartPalette()
  const { data: stats, isLoading } = useQuery({ queryKey: queryKeys.statistics.general(), queryFn: statisticsApi.general })
  const { data: tx } = useQuery({ queryKey: queryKeys.statistics.transport(), queryFn: statisticsApi.transport })

  const airports: any[] = tx?.airports ?? []
  const byCode = useMemo(() => new Map(airports.map(a => [a.code, a])), [airports])

  // the flight network: a great circle per flown pair, a pin per airport
  const network = useMemo(() => {
    const color = TRANSPORT_CONFIG.flight.color
    const layers: MapLayer[] = []
    for (const c of (tx?.connections ?? tx?.topConnections ?? []) as any[]) {
      const a = toLatLng(byCode.get(c.from)?.coordinates), b = toLatLng(byCode.get(c.to)?.coordinates)
      if (a && b) layers.push({ id: `${c.from}-${c.to}`, points: greatCircle(a, b), color })
    }
    const pins: MapPin[] = airports
      .map(a => ({ a, at: toLatLng(a.coordinates) }))
      .filter((x): x is { a: any; at: [number, number] } => !!x.at)
      .map(({ a, at }) => ({ id: a.code, at, color, label: `${a.code}${a.city ? ` · ${a.city}` : ''} — ${a.visits}×` }))
    return { layers, pins }
  }, [tx, airports, byCode])

  const g = stats?.general ?? {}
  const tr = stats?.transport ?? {}
  const fin = stats?.financial ?? {}
  const pho = stats?.photos ?? {}
  const air = stats?.airlines ?? {}
  const acc = stats?.accommodation ?? {}
  const act = stats?.activities ?? {}
  const sov = stats?.souvenirStats ?? {}
  const pat = stats?.patterns ?? {}
  const geo = stats?.geographic ?? {}
  const rec = stats?.records ?? {}
  const ch = stats?.charts ?? {}
  const loc = stats?.locations ?? {}
  const x = tx ?? {}

  const km = g.totalDistanceKm ?? 0
  const flights = x.totalFlights ?? tr.totalFlights ?? 0
  const ground = (x.totalCarRentals ?? 0) + (x.totalOther ?? 0)

  const chapters: Chapter[] = [
    { id: 'swiat', title: t('Świat'), figure: pluralize(g.totalCountries ?? 0, 'kraj', 'kraje', 'krajów'), show: true },
    { id: 'czas', title: t('Czas'), figure: pluralize(g.totalDays ?? 0, 'dzień', 'dni', 'dni'), show: true },
    { id: 'droga', title: t('Droga'), figure: km ? `${nf.format(km)} km` : pluralize(flights + ground, 'przejazd', 'przejazdy', 'przejazdów'), show: flights + ground > 0 },
    { id: 'pieniadze', title: t('Pieniądze'), figure: money(fin.totalPln), show: (fin.totalPln ?? 0) > 0 },
    { id: 'noclegi', title: t('Noclegi'), figure: pluralize(acc.totalNights ?? 0, 'noc', 'noce', 'nocy'), show: (acc.totalStays ?? 0) > 0 },
    { id: 'na-miejscu', title: t('Na miejscu'), figure: pluralize(act.total ?? 0, 'aktywność', 'aktywności', 'aktywności'), show: (act.total ?? 0) + (g.totalSouvenirs ?? 0) + (pho.total ?? 0) > 0 },
    { id: 'rekordy', title: t('Rekordy'), figure: '', show: true },
  ].filter(c => c.show)
  const active = useChapterInView(chapters.map(c => c.id))

  // an address with a chapter (#sx-droga — the old transport page) opens on it once the data is in
  const ready = !isLoading && !!stats
  useEffect(() => {
    if (!ready || !window.location.hash.startsWith('#sx-')) return
    const el = document.getElementById(window.location.hash.slice(1))
    if (el) requestAnimationFrame(() => el.scrollIntoView({ block: 'start' }))
  }, [ready])

  if (isLoading) {
    return (
      <div className="page-container sx-page">
        <div className="sx-body"><div className="sx-skeleton" /><div className="sx-skeleton" /></div>
      </div>
    )
  }
  if (!stats) return null

  const continents = Object.entries((loc.continents ?? {}) as Record<string, string[]>).sort((a, b) => b[1].length - a[1].length)
  const yearly: Array<{ year: string; count: number; days: number }> = pat.yearlyDistribution ?? []
  const monthly: Array<{ month: string; count: number; days: number }> = pat.monthlyDistribution ?? []
  const maxYearDays = Math.max(1, ...yearly.map(y => y.days))
  const maxMonthDays = Math.max(1, ...monthly.map(m => m.days))
  const seasons = Object.entries((pat.seasonalDistribution ?? {}) as Record<string, number>)
  const seasonTotal = seasons.reduce((s, [, v]) => s + v, 0)
  const flightYears: Array<{ year: number | string; count: number; km: number }> = x.flightsByYear ?? []
  const flightsByYear = new Map(flightYears.map(y => [String(y.year), y]))
  const classes = Object.entries((x.flightClasses ?? {}) as Record<string, number>).sort((a, b) => b[1] - a[1])
  const topAirport = airports[0]

  const split = Object.values(
    Object.entries((fin.byCategory ?? {}) as Record<string, number>).reduce<Record<string, { label: string; tone: string; v: number }>>((m, [k, v]) => {
      const c = CAT[k] ?? CAT.inne
      ;(m[c.label] ??= { ...c, v: 0 }).v += Number(v) || 0
      return m
    }, {}),
  ).filter(p => p.v > 0).sort((a, b) => b.v - a.v)
  const splitTotal = split.reduce((s, p) => s + p.v, 0)

  const expensiveTravel = rec.mostExpensiveTravel ? (ch.expenseByTravel ?? []).find((e: any) => e.id === rec.mostExpensiveTravel.id) : null
  const free = act.freeCount ?? 0, paid = act.paidCount ?? 0
  const longestFlight = (x.longestFlight?.distance ?? 0) >= (air.longestFlight?.distance ?? 0) ? x.longestFlight : air.longestFlight
  const priciestFlight = x.mostExpensiveFlight ?? air.mostExpensiveFlight
  const frequentRoute = x.mostFrequentRoute ?? tr.mostFrequentRoute
  const topCountry = loc.topCountryByDays ?? geo.topCountryByDays
  const laps = km / EARTH_KM

  const go = (id: string) => document.getElementById(`sx-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  return (
    <div className="page-container sx-page">
      <PageBar label={t('Podsumowanie wszystkich podróży')} stats={[
        { icon: 'trips', label: t('Podróży'), value: g.totalTravels ?? 0 },
        { icon: 'countries', label: t('Krajów'), value: g.totalCountries ?? 0 },
        { icon: 'city', label: t('Miast'), value: g.totalCities ?? 0 },
        { icon: 'calendar', label: t('Dni w drodze'), value: nf.format(g.totalDays ?? 0) },
        { icon: 'distance', label: t('Kilometrów'), value: nf.format(km) },
        { icon: 'wallet', label: t('Wydano'), value: money(fin.totalPln) },
      ]} />

      <div className="sx-layout">
        <nav className="sx-index" aria-label={t('Rozdziały statystyk')}>
          <ol>
            {chapters.map(c => (
              <li key={c.id}>
                <a href={`#sx-${c.id}`} aria-current={active === c.id ? 'location' : undefined}
                  onClick={e => { e.preventDefault(); go(c.id) }}>
                  <span>{c.title}</span>
                  {c.figure && <b className="num">{c.figure}</b>}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div className="sx-body">
          {/* ── Świat: the network map is the page's picture ─────────── */}
          <Chapter id="swiat" title={t('Świat')}
            lead={sentence([
              `${pluralize(g.totalCountries ?? 0, 'kraj', 'kraje', 'krajów')} ${t('na')} ${pluralize(continents.length, 'kontynencie', 'kontynentach', 'kontynentach')}`,
              g.totalCities ? pluralize(g.totalCities, 'miasto', 'miasta', 'miast') : '',
              airports.length ? `${pluralize(airports.length, 'lotnisko', 'lotniska', 'lotnisk')} ${t('na mapie lotów')}` : '',
            ])}>
            <div className={`sx-atlas${network.layers.length ? '' : ' is-plain'}`}>
              {network.layers.length > 0 && <RouteMap layers={network.layers} pins={network.pins} className="sx-atlas-map" />}
              <div className="sx-odometer">
                <span className="sx-odometer-label">{t('Przebyty dystans')}</span>
                <strong className="num">{nf.format(km)}<small> km</small></strong>
                <div className="sx-gauge" title={t('{km} okrążenia Ziemi', { km: n1.format(laps) })}>
                  <span>{t('Okrążenia Ziemi')}</span>
                  <div className="sx-gauge-track">
                    {Array.from({ length: Math.min(12, Math.max(1, Math.ceil(laps))) }).map((_, i) => (
                      <i key={i} style={{ '--f': Math.min(1, Math.max(0, laps - i)) } as React.CSSProperties} />
                    ))}
                  </div>
                  <b className="num">{n1.format(laps)}×</b>
                </div>
                <div className="sx-gauge" title={t('{km}% drogi na Księżyc', { km: n1.format((km / MOON_KM) * 100) })}>
                  <span>{t('Droga na Księżyc')}</span>
                  <div className="sx-gauge-track is-single"><i style={{ '--f': Math.min(1, km / MOON_KM) } as React.CSSProperties} /></div>
                  <b className="num">{n1.format(Math.min(999, (km / MOON_KM) * 100))}%</b>
                </div>
              </div>
            </div>

            <div className="sx-world">
              <div className="sx-continents">
                {continents.map(([name, countries]) => (
                  <div key={name} className="sx-continent">
                    <h3>{name} <span className="num">{countries.length}</span></h3>
                    <div className="sx-countries">
                      {countries.map(c => <span key={c} className="sx-country"><Flag country={c} />{c}</span>)}
                    </div>
                  </div>
                ))}
              </div>
              {geo.extremes && (
                <div className="sx-compass" aria-label={t('Najdalej wysunięte miejsca')}>
                  {([
                    ['north', t('Najdalej na północ'), (e: any) => `${n1.format(e.lat)}°N`],
                    ['east', t('Najdalej na wschód'), (e: any) => `${n1.format(e.lon)}°E`],
                    ['south', t('Najdalej na południe'), (e: any) => `${n1.format(Math.abs(e.lat))}°${e.lat < 0 ? 'S' : 'N'}`],
                    ['west', t('Najdalej na zachód'), (e: any) => `${n1.format(Math.abs(e.lon))}°${e.lon < 0 ? 'W' : 'E'}`],
                  ] as const).map(([k, label, fmt]) => geo.extremes[k] && (
                    <div key={k} className={`sx-extreme is-${k}`}>
                      <span>{label}</span>
                      <strong className="num">{fmt(geo.extremes[k])}</strong>
                      <em>{geo.extremes[k].location}</em>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="sx-cols">
              <Ranked title={t('Kraje według podróży')} rows={(ch.countryVisits ?? []).map((c: any) => ({ name: <><Flag country={c.name} />{c.name}</>, value: c.visits }))} unit="×" />
              <Ranked title={t('Lotniska')} limit={8} rows={airports.map(a => ({
                key: a.code, name: <><b className="sx-code">{a.code}</b>{a.city}</>, value: a.visits, label: `${a.visits}×`,
                sub: t('{departures} wylotów · {arrivals} przylotów', { departures: a.departures, arrivals: a.arrivals }),
              }))} />
            </div>
          </Chapter>

          {/* ── Czas ─────────────────────────────────────────────────── */}
          <Chapter id="czas" title={t('Czas')}
            lead={<>{pluralize(g.totalDays ?? 0, 'dzień', 'dni', 'dni')} {t('w drodze, średnio')} {n1.format(g.avgTripDays ?? 0)} {t('na podróż')}{pat.mostActiveMonth ? t(', najczęściej w: {mostActiveMonth}', { mostActiveMonth: pat.mostActiveMonth }) : ''}.</>}>
            {yearly.length > 0 && (
              <div className="sx-years" role="img" aria-label={t('Dni w podróży i loty w kolejnych latach')}>
                {yearly.map(y => {
                  const fy = flightsByYear.get(String(y.year))
                  return (
                    <div key={y.year} className={`sx-year${y.year === pat.mostActiveYear ? ' is-top' : ''}`}
                      title={t('{year}: {days} dni, {count}', { year: y.year, days: y.days, count: pluralize(y.count, 'podróż', 'podróże', 'podróży') }) + (fy ? `, ${pluralize(fy.count, 'lot', 'loty', 'lotów')}` : '')}>
                      <span className="sx-year-value num">{y.days}</span>
                      <span className="sx-year-bar"><i style={{ height: `${Math.max(3, (y.days / maxYearDays) * 100)}%` }} /></span>
                      <span className="sx-year-label num">{y.year}</span>
                      <span className="sx-year-sub">{pluralize(y.count, 'podróż', 'podróże', 'podróży')}{fy ? <>, {pluralize(fy.count, 'lot', 'loty', 'lotów')}</> : null}</span>
                    </div>
                  )
                })}
              </div>
            )}
            <div className="sx-cols">
              {monthly.length > 0 && (
                <div className="sx-months">
                  <h3>{t('Dni w drodze według miesiąca')}</h3>
                  <div className="sx-months-row">
                    {monthly.map(m => {
                      const f = m.days / maxMonthDays
                      return (
                        <div key={m.month} className="sx-month" title={t('{month}: {days} dni', { month: m.month, days: m.days })}>
                          <span className="sx-month-cell" style={{ background: m.days ? palette.scale(f) : 'var(--fill)', color: f > 0.55 ? '#fff' : 'var(--ink-2)' }}>
                            <b className="num">{m.days || ''}</b>
                          </span>
                          <span className="sx-month-label">{m.month.slice(0, 3)}</span>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
              {seasonTotal > 0 && (
                <Ranked title={t('Pory roku')} rows={seasons.map(([s, v]) => ({ name: s, value: v, label: `${v} · ${Math.round((v / seasonTotal) * 100)}%` }))} />
              )}
            </div>
          </Chapter>

          {/* ── Droga: flights and the ground in one place ──────────── */}
          {chapters.some(c => c.id === 'droga') && (
            <Chapter id="droga" title={t('Droga')}
              lead={sentence([
                flights ? `${pluralize(flights, 'lot', 'loty', 'lotów')}${x.totalFlightMinutes ? ` (${dur(x.totalFlightMinutes)} ${t('w powietrzu')})` : ''}` : '',
                x.totalCarRentals ? pluralize(x.totalCarRentals, 'przejazd autem', 'przejazdy autem', 'przejazdów autem') : '',
                x.totalOther ? pluralize(x.totalOther, 'inny przejazd', 'inne przejazdy', 'innych przejazdów') : '',
              ])}>
              <Figs>
                <Fig label={t('W powietrzu')} value={x.totalFlightKm ? `${nf.format(x.totalFlightKm)} km` : '—'} sub={x.avgFlightKm ? t('średni lot {km} km', { km: nf.format(x.avgFlightKm) }) : undefined} />
                <Fig label={t('Autem')} value={x.totalCarKm ? `${nf.format(x.totalCarKm)} km` : '—'} sub={x.avgCarKm ? t('średnio {avgCarKm} km', { avgCarKm: nf.format(x.avgCarKm) }) : undefined} />
                <Fig label={t('Inne środki')} value={x.totalOtherKm ? `${nf.format(x.totalOtherKm)} km` : '—'} />
                <Fig label={t('Średnio za lot')} value={money(x.avgFlightCost ?? tr.avgFlightCost)} sub={x.totalFlightCost ? t('{x} za wszystkie', { x: money(x.totalFlightCost) }) : undefined} />
                <Fig label={t('Koszt aut')} value={money(x.totalCarCost)} />
                <Fig label={t('Koszt innych')} value={money(x.totalOtherCost)} />
              </Figs>
              <div className="sx-cols">
                <Ranked title={t('Dystans według środka')} unit=" km" rows={(ch.transportDistance ?? []).map((d: any) => ({ name: d.name, value: d.km }))} />
                <Ranked title={t('Najczęstsze połączenia')} rows={(x.topConnections ?? []).map((c: any) => ({
                  key: `${c.from}-${c.to}`, name: `${c.from} → ${c.to}`, value: c.count, label: `${c.count}×`,
                  sub: [byCode.get(c.from)?.city, byCode.get(c.to)?.city].filter(Boolean).join(' → ') || undefined,
                }))} />
                <Ranked title={t('Linie lotnicze')} unit="×" rows={(x.topAirlines ?? air.topAirlines ?? []).map((a: any) => ({ name: a.name, value: a.count }))} />
                <Ranked title={t('Samoloty')} unit="×" rows={(x.topAircraft ?? air.topAircraft ?? []).map((a: any) => ({ name: a.name, value: a.count }))} />
                <Ranked title={t('Klasy')} rows={classes.map(([k, v]) => ({ name: k, value: v, label: `${v}× · ${Math.round((v / Math.max(1, flights)) * 100)}%` }))} />
                <Ranked title={t('Inne środki transportu')} rows={(x.otherByType ?? []).map((e: any) => ({
                  key: e.name, name: transportTypeLabel(normalizeTransportType(e.name)), value: e.count, label: `${e.count}×`,
                  sub: [e.km ? `${nf.format(e.km)} km` : '', e.cost ? money(e.cost) : ''].filter(Boolean).join(' · ') || undefined,
                }))} />
                <Ranked title={t('Przewoźnicy')} unit="×" rows={(x.topOtherOperators ?? []).map((o: any) => ({ name: o.name, value: o.count }))} />
              </div>
            </Chapter>
          )}

          {/* ── Pieniądze ────────────────────────────────────────────── */}
          {chapters.some(c => c.id === 'pieniadze') && (
            <Chapter id="pieniadze" title={t('Pieniądze')}
              lead={<>{money(fin.totalPln)} {t('łącznie')}, {money(fin.avgPerDay)} {t('na dzień w drodze')}, {money(fin.avgPerCountry)} {t('na kraj')}.</>}>
              {splitTotal > 0 && (
                <div className="reg-split sx-split">
                  <div className="reg-split-track">
                    {split.map(p => <button key={p.label} type="button" tabIndex={-1} style={{ '--w': p.v, '--c': p.tone } as React.CSSProperties} title={`${p.label}: ${money(p.v)}`} />)}
                  </div>
                  <ul className="reg-split-legend">
                    {split.map(p => (
                      <li key={p.label} style={{ '--c': p.tone } as React.CSSProperties}>
                        <span className="sx-legend-item"><i />{p.label}<strong className="num">{money(p.v)}</strong><em className="num">{Math.round((p.v / splitTotal) * 100)}%</em></span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="sx-cols">
                <Ranked title={t('Najdroższe podróże')} rows={(ch.expenseByTravel ?? []).map((e: any) => ({
                  key: e.id, name: <Link to={`/travel/${e.id}`}>{e.name}</Link>, value: e.amount, label: money(e.amount),
                  sub: e.perDay ? t('{perDay} / dzień', { perDay: money(e.perDay) }) : undefined,
                }))} />
              </div>
            </Chapter>
          )}

          {/* ── Noclegi ──────────────────────────────────────────────── */}
          {chapters.some(c => c.id === 'noclegi') && (
            <Chapter id="noclegi" title={t('Noclegi')}
              lead={<>{pluralize(acc.totalStays ?? 0, 'nocleg', 'noclegi', 'noclegów')}, {pluralize(acc.totalNights ?? 0, 'noc', 'noce', 'nocy')}{acc.avgCostPerNight ? <>, {money(acc.avgCostPerNight)} {t('średnio za noc')}</> : null}.</>}>
              <Figs>
                <Fig label={t('Nocy na pobyt')} value={n1.format(acc.avgNightsPerStay ?? 0)} />
                <Fig label={t('Najdłuższy pobyt')} value={acc.longestStay?.nights ? pluralize(acc.longestStay.nights, 'noc', 'noce', 'nocy') : '—'} sub={acc.longestStay?.city} />
                <Fig label={t('Koszt noclegów')} value={money(acc.totalCost)} />
              </Figs>
              <div className="sx-cols">
                <Ranked title={t('Usługodawcy')} unit="×" rows={(ch.accommodationProviders ?? []).map((p: any) => ({ name: p.name, value: p.count }))} />
                <Ranked title={t('Udogodnienia')} unit="×" rows={Object.entries((acc.amenities ?? {}) as Record<string, number>).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ name: AMENITY[k] ?? k, value: v }))} />
              </div>
            </Chapter>
          )}

          {/* ── Na miejscu ───────────────────────────────────────────── */}
          {chapters.some(c => c.id === 'na-miejscu') && (
            <Chapter id="na-miejscu" title={t('Na miejscu')}
              lead={sentence([
                act.total ? pluralize(act.total, 'aktywność', 'aktywności', 'aktywności') : '',
                g.totalSouvenirs ? pluralize(g.totalSouvenirs, 'zakup', 'zakupy', 'zakupów') : '',
                pho.total ? pluralize(pho.total, 'zdjęcie', 'zdjęcia', 'zdjęć') : '',
              ])}>
              <Figs>
                <Fig label={t('Bezpłatne aktywności')} value={act.total ? `${Math.round((free / Math.max(1, free + paid)) * 100)}%` : '—'} sub={t('{free} z {all}', { free, all: free + paid })} />
                <Fig label={t('Średnio za aktywność')} value={money(act.avgCost)} />
                <Fig label={t('Na zakupy')} value={money(sov.totalCost)} sub={sov.avgCost ? t('{avgCost} średnio', { avgCost: money(sov.avgCost) }) : undefined} />
                <Fig label={t('Zdjęć na podróż')} value={g.totalTravels && pho.total ? nf.format(pho.total / g.totalTravels) : '—'} />
              </Figs>
              <div className="sx-cols">
                <Ranked title={t('Rodzaje aktywności')} unit="×" rows={(ch.activitySubcategories ?? []).map((a: any) => ({ name: a.name, value: a.count }))} />
                <Ranked title={t('Rodzaje zakupów')} unit="×" rows={(ch.souvenirTypes ?? []).map((s: any) => ({ name: s.name, value: s.count }))} />
                <Ranked title={t('Aparaty')} rows={Object.entries((pho.byCameras ?? {}) as Record<string, number>).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ name: k, value: v }))} />
              </div>
            </Chapter>
          )}

          {/* ── Rekordy ──────────────────────────────────────────────── */}
          <Chapter id="rekordy" title={t('Rekordy')}>
            <div className="sx-records">
              {rec.longestTravel && <Record icon="calendar" label={t('Najdłuższa podróż')} value={pluralize(rec.longestTravel.days, 'dzień', 'dni', 'dni')} sub={<Link to={`/travel/${rec.longestTravel.id}`}>{rec.longestTravel.name}</Link>} />}
              {expensiveTravel && <Record icon="wallet" label={t('Najdroższa podróż')} value={money(expensiveTravel.amount)} sub={<Link to={`/travel/${expensiveTravel.id}`}>{expensiveTravel.name}</Link>} />}
              {topCountry && <Record icon="countries" label={t('Najdłużej w kraju')} value={pluralize(topCountry.days, 'dzień', 'dni', 'dni')} sub={topCountry.name} />}
              {longestFlight?.distance > 0 && <Record icon="plane" label={t('Najdłuższy lot')} value={`${nf.format(longestFlight.distance)} km`} sub={[longestFlight.route, longestFlight.duration ? dur(longestFlight.duration) : ''].filter(Boolean).join(', ')} />}
              {priciestFlight && (priciestFlight.pricePln ?? priciestFlight.price) > 0 && <Record icon="ticket" label={t('Najdroższy lot')} value={money(priciestFlight.pricePln ?? priciestFlight.price)} sub={priciestFlight.route} />}
              {frequentRoute && <Record icon="route" label={t('Najczęstsza trasa')} value={`${frequentRoute.count}×`} sub={frequentRoute.route} />}
              {topAirport && <Record icon="pin" label={t('Najczęstsze lotnisko')} value={`${topAirport.visits}×`} sub={`${topAirport.code}${topAirport.city ? `, ${topAirport.city}` : ''}`} />}
              {(x.topAirlines ?? [])[0] && <Record icon="plane" label={t('Ulubiona linia')} value={`${x.topAirlines[0].count}×`} sub={x.topAirlines[0].name} />}
              {x.longestCarTrip?.distance > 0 && <Record icon="car" label={t('Najdłuższa jazda')} value={`${nf.format(x.longestCarTrip.distance)} km`} sub={[x.longestCarTrip.from, x.longestCarTrip.to].filter(Boolean).join(' → ')} />}
              {acc.topProvider && <Record icon="hotel" label={t('Ulubiony usługodawca')} value={`${acc.topProvider.count}×`} sub={acc.topProvider.name} />}
              {pho.topCamera && <Record icon="camera" label={t('Ulubiony aparat')} value={t('{count} zdjęć', { count: nf.format(pho.topCamera.count) })} sub={pho.topCamera.name} />}
            </div>
          </Chapter>
        </div>
      </div>
    </div>
  )
}
