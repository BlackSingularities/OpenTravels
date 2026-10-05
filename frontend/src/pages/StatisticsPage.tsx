import type { ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { statisticsApi } from '../api/index'
import { queryKeys } from '../config/queryKeys'
import { useChartPalette } from '../config/chartTheme'
import { transportTypeLabel } from '../config/constants'
import { formatCurrency, pluralize } from '../utils/formatters'
import { getCountryCode } from '../utils/countryUtils'
import { useTopBarSlot } from '../hooks/useTopBarSlot'
import { createPortal } from 'react-dom'
import AppIcon, { type AppIconName } from '../components/icons/AppIcon'
import BarStats from '../components/ui/BarStats'

/**
 * Statystyki ogólne — one report page. Headline figures sit in the top bar;
 * each section pairs a few key numbers with ranked bars (single hue, value
 * labels on every row) instead of a wall of tiles and dual-axis charts.
 */

const EARTH_KM = 40075
const MOON_KM = 384400
const nf = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 0 })
const n1 = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 1 })
const cap = (v: string) => v.charAt(0).toUpperCase() + v.slice(1)
const hours = (min: number) => (min ? `${nf.format(Math.round(min / 60))} h` : '—')

// ── building blocks ─────────────────────────────────────────────────────────

function Panel({ icon, title, lead, wide, children }: { icon: AppIconName; title: string; lead?: ReactNode; wide?: boolean; children: ReactNode }) {
  return (
    <section className={`st-panel${wide ? ' is-wide' : ''}`}>
      <header className="st-panel-head">
        <h2><AppIcon name={icon} size={16} />{title}</h2>
        {lead && <p>{lead}</p>}
      </header>
      {children}
    </section>
  )
}

/** A key number with its label and an optional line of context. */
function Fig({ value, label, sub }: { value: ReactNode; label: string; sub?: ReactNode }) {
  // a figure with nothing to say is left out rather than shown as a dash
  if (value === '—' || value === null || value === undefined) return null
  return (
    <div className="st-fig">
      <span className="st-fig-label">{label}</span>
      <strong className="num">{value}</strong>
      {sub && <span className="st-fig-sub">{sub}</span>}
    </div>
  )
}

function Figs({ children }: { children: ReactNode }) {
  return <div className="st-figs">{children}</div>
}

interface Row { name: ReactNode; value: number; label?: string; sub?: string; key?: string }

/** Ranked horizontal bars — one hue, the value printed on every row, so colour never carries meaning alone. */
function Ranked({ title, rows, unit = '', limit = 8 }: { title: string; rows: Row[]; unit?: string; limit?: number }) {
  const shown = rows.filter(r => r.value > 0).slice(0, limit)
  if (!shown.length) return null
  const max = Math.max(...shown.map(r => r.value))
  return (
    <div className="st-ranked">
      <h3>{title}</h3>
      <ol>
        {shown.map((r, i) => (
          <li key={r.key ?? i} title={`${typeof r.name === 'string' ? r.name : ''}: ${r.label ?? `${nf.format(r.value)}${unit}`}`}>
            <span className="st-ranked-name">{typeof r.name === 'string' ? cap(r.name) : r.name}</span>
            <span className="st-ranked-track"><i style={{ width: `${Math.max(2, (r.value / max) * 100)}%` }} /></span>
            <span className="st-ranked-value num">{r.label ?? `${nf.format(r.value)}${unit}`}{r.sub && <small>{r.sub}</small>}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}

function Flag({ country }: { country: string }) {
  const code = getCountryCode(country)
  return code ? <img className="st-flag" src={`https://flagcdn.com/${code}.svg`} alt="" loading="lazy" /> : null
}

// ── page ────────────────────────────────────────────────────────────────────

export default function StatisticsPage() {
  const slot = useTopBarSlot()
  const palette = useChartPalette()
  const { data: stats, isLoading } = useQuery({ queryKey: queryKeys.statistics.general(), queryFn: statisticsApi.general })

  if (isLoading) {
    return (
      <div className="page-container st-page">
        <div className="st-grid">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="st-panel is-skeleton" />)}</div>
      </div>
    )
  }
  if (!stats) return null

  const g = stats.general ?? {}
  const tr = stats.transport ?? {}
  const fin = stats.financial ?? {}
  const pho = stats.photos ?? {}
  const air = stats.airlines ?? {}
  const acc = stats.accommodation ?? {}
  const act = stats.activities ?? {}
  const sov = stats.souvenirStats ?? {}
  const oth = stats.otherTransport ?? {}
  const pat = stats.patterns ?? {}
  const geo = stats.geographic ?? {}
  const rec = stats.records ?? {}
  const ch = stats.charts ?? {}
  const loc = stats.locations ?? {}

  const km = g.totalDistanceKm ?? 0
  const continents = Object.entries((loc.continents ?? {}) as Record<string, string[]>).sort((a, b) => b[1].length - a[1].length)
  const yearly: Array<{ year: string; count: number; days: number }> = pat.yearlyDistribution ?? []
  const monthly: Array<{ month: string; count: number; days: number }> = pat.monthlyDistribution ?? []
  const maxYearDays = Math.max(1, ...yearly.map(y => y.days))
  const maxMonthDays = Math.max(1, ...monthly.map(m => m.days))
  const seasons = Object.entries((pat.seasonalDistribution ?? {}) as Record<string, number>)
  const seasonTotal = seasons.reduce((s, [, v]) => s + v, 0)

  const CAT: Record<string, { label: string; tone: string }> = {
    transport: { label: 'Transport', tone: 'var(--cat-transport)' },
    zakwaterowanie: { label: 'Noclegi', tone: 'var(--cat-stay)' },
    jedzenie: { label: 'Jedzenie', tone: 'var(--cat-food)' },
    atrakcje: { label: 'Atrakcje', tone: 'var(--cat-activity)' },
    zakupy: { label: 'Zakupy', tone: 'var(--cat-shopping)' },
    pamiątki: { label: 'Zakupy', tone: 'var(--cat-shopping)' },
    inne: { label: 'Inne', tone: 'var(--ink-4)' },
  }
  const split = Object.values(
    Object.entries((fin.byCategory ?? {}) as Record<string, number>).reduce<Record<string, { label: string; tone: string; v: number }>>((m, [k, v]) => {
      const c = CAT[k] ?? CAT.inne
      ;(m[c.label] ??= { ...c, v: 0 }).v += Number(v) || 0
      return m
    }, {}),
  ).filter(p => p.v > 0).sort((a, b) => b.v - a.v)
  const splitTotal = split.reduce((s, p) => s + p.v, 0)

  const expensiveTravel = rec.mostExpensiveTravel
    ? (ch.expenseByTravel ?? []).find((t: any) => t.id === rec.mostExpensiveTravel.id)
    : null
  const free = act.freeCount ?? 0, paid = act.paidCount ?? 0

  const headline = (
    <BarStats label="Podsumowanie wszystkich podróży" stats={[
      { icon: 'trips', label: 'Podróży', value: g.totalTravels ?? 0 },
      { icon: 'countries', label: 'Krajów', value: g.totalCountries ?? 0 },
      { icon: 'city', label: 'Miast', value: g.totalCities ?? 0 },
      { icon: 'calendar', label: 'Dni w drodze', value: nf.format(g.totalDays ?? 0) },
      { icon: 'distance', label: 'Kilometrów', value: nf.format(km) },
      { icon: 'wallet', label: 'Wydano', value: formatCurrency(Math.round(fin.totalPln ?? 0)) },
    ]} />
  )

  return (
    <div className="page-container st-page" style={{ maxWidth: 'none' }}>
      {slot ? createPortal(headline, slot) : headline}

      <div className="st-grid">
        {/* ── the world ─────────────────────────────────────────── */}
        <Panel icon="countries" title="Świat" wide
          lead={<>{pluralize(g.totalCountries ?? 0, 'kraj', 'kraje', 'krajów')} na {pluralize(continents.length, 'kontynencie', 'kontynentach', 'kontynentach')}, {pluralize(g.totalCities ?? 0, 'miasto', 'miasta', 'miast')}</>}>
          <div className="st-world">
            <div className="st-orbit">
              <span className="st-orbit-label">Przebyty dystans</span>
              <strong className="num">{nf.format(km)} km</strong>
              <div className="st-meter" title={`${n1.format(km / EARTH_KM)} okrążenia Ziemi`}>
                <span className="st-meter-label">Okrążenia Ziemi</span>
                <div className="st-meter-track">
                  {Array.from({ length: Math.max(1, Math.ceil(km / EARTH_KM)) }).map((_, i) => (
                    <i key={i} style={{ '--f': Math.min(1, Math.max(0, km / EARTH_KM - i)) } as React.CSSProperties} />
                  ))}
                </div>
                <span className="st-meter-value num">{n1.format(km / EARTH_KM)}×</span>
              </div>
              <div className="st-meter" title={`${n1.format((km / MOON_KM) * 100)}% drogi na Księżyc`}>
                <span className="st-meter-label">Droga na Księżyc</span>
                <div className="st-meter-track is-single"><i style={{ '--f': Math.min(1, km / MOON_KM) } as React.CSSProperties} /></div>
                <span className="st-meter-value num">{n1.format(Math.min(999, (km / MOON_KM) * 100))}%</span>
              </div>
            </div>

            <div className="st-continents">
              {continents.map(([name, countries]) => (
                <div key={name} className="st-continent">
                  <h3>{name} <span className="num">{countries.length}</span></h3>
                  <div className="st-countries">
                    {countries.map(c => <span key={c} className="st-country"><Flag country={c} />{c}</span>)}
                  </div>
                </div>
              ))}
            </div>

            {geo.extremes && (
              <div className="st-compass">
                {([
                  ['north', 'Północ', (e: any) => `${n1.format(e.lat)}°N`],
                  ['east', 'Wschód', (e: any) => `${n1.format(e.lon)}°E`],
                  ['south', 'Południe', (e: any) => `${n1.format(Math.abs(e.lat))}°${e.lat < 0 ? 'S' : 'N'}`],
                  ['west', 'Zachód', (e: any) => `${n1.format(Math.abs(e.lon))}°${e.lon < 0 ? 'W' : 'E'}`],
                ] as const).map(([k, label, fmt]) => geo.extremes[k] && (
                  <div key={k} className={`st-extreme is-${k}`}>
                    <span>{label}</span>
                    <strong className="num">{fmt(geo.extremes[k])}</strong>
                    <em>{geo.extremes[k].location}</em>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Panel>

        {/* ── rhythm ───────────────────────────────────────────── */}
        <Panel icon="calendar" title="Rytm podróżowania"
          lead={<>{pluralize(g.totalDays ?? 0, 'dzień', 'dni', 'dni')} w drodze, średnio {n1.format(g.avgTripDays ?? 0)} na podróż{pat.mostActiveMonth ? `, najczęściej w: ${pat.mostActiveMonth}` : ''}</>}>
          {yearly.length > 0 && (
            <div className="st-years" role="img" aria-label="Dni w podróży w kolejnych latach">
              {yearly.map(y => (
                <div key={y.year} className="st-year" title={`${y.year}: ${y.days} dni, ${pluralize(y.count, 'podróż', 'podróże', 'podróży')}`}>
                  <span className="st-year-value num">{y.days}</span>
                  <span className="st-year-bar"><i style={{ height: `${Math.max(3, (y.days / maxYearDays) * 100)}%`, background: y.year === pat.mostActiveYear ? 'var(--copper)' : undefined }} /></span>
                  <span className="st-year-label num">{y.year}</span>
                  <span className="st-year-sub">{y.count}×</span>
                </div>
              ))}
            </div>
          )}
          {monthly.length > 0 && (
            <div className="st-months">
              <h3>Dni w drodze według miesiąca</h3>
              <div className="st-months-row">
                {monthly.map(m => {
                  const t = m.days / maxMonthDays
                  return (
                    <div key={m.month} className="st-month" title={`${m.month}: ${m.days} dni`}>
                      <span className="st-month-cell" style={{ background: m.days ? palette.scale(t) : 'var(--fill)', color: t > 0.55 ? '#fff' : 'var(--ink-2)' }}>
                        <b className="num">{m.days || ''}</b>
                      </span>
                      <span className="st-month-label">{m.month.slice(0, 3)}</span>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
          {seasonTotal > 0 && (
            <Figs>
              {seasons.map(([s, v]) => <Fig key={s} label={s} value={v} sub={`${Math.round((v / seasonTotal) * 100)}% podróży`} />)}
            </Figs>
          )}
        </Panel>

        {/* ── money ────────────────────────────────────────────── */}
        <Panel icon="wallet" title="Pieniądze"
          lead={<>{formatCurrency(Math.round(fin.totalPln ?? 0))} łącznie · {formatCurrency(Math.round(fin.avgPerDay ?? 0))} dziennie · {formatCurrency(Math.round(fin.avgPerCountry ?? 0))} na kraj</>}>
          {splitTotal > 0 && (
            <div className="exp-split st-split">
              <div className="exp-split-track">
                {split.map(p => <span key={p.label} style={{ '--w': p.v, '--c': p.tone } as React.CSSProperties} title={`${p.label}: ${formatCurrency(Math.round(p.v))}`} />)}
              </div>
              <ul className="exp-split-legend">
                {split.map(p => (
                  <li key={p.label} style={{ '--c': p.tone } as React.CSSProperties}>
                    <i />{p.label}<strong className="num">{formatCurrency(Math.round(p.v))}</strong><em className="num">{Math.round((p.v / splitTotal) * 100)}%</em>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <Ranked title="Najdroższe podróże" rows={(ch.expenseByTravel ?? []).map((t: any) => ({
            key: t.id,
            name: <Link to={`/travel/${t.id}`}>{t.name}</Link>,
            value: t.amount,
            label: formatCurrency(Math.round(t.amount)),
            sub: t.perDay ? `${formatCurrency(Math.round(t.perDay))} / dzień` : undefined,
          }))} />
        </Panel>

        {/* ── transport ────────────────────────────────────────── */}
        <Panel icon="plane" title="Transport"
          lead={<>{pluralize(tr.totalFlights ?? 0, 'lot', 'loty', 'lotów')}, {pluralize(tr.totalCarRentals ?? 0, 'przejazd autem', 'przejazdy autem', 'przejazdów autem')}, {pluralize(oth.total ?? 0, 'inny przejazd', 'inne przejazdy', 'innych przejazdów')}</>}>
          <Figs>
            <Fig label="W powietrzu" value={hours(tr.totalFlightMinutes ?? 0)} sub={`${nf.format(tr.totalFlightKm ?? 0)} km`} />
            <Fig label="Lotniska" value={tr.totalAirports ?? 0} sub={tr.mostUsedAirport ? `najczęściej ${tr.mostUsedAirport.code}${tr.mostUsedAirport.city ? ` · ${tr.mostUsedAirport.city}` : ''}` : undefined} />
            <Fig label="Linie lotnicze" value={air.totalAirlines ?? 0} />
            <Fig label="Średnio za lot" value={tr.avgFlightCost ? formatCurrency(Math.round(tr.avgFlightCost)) : '—'} />
          </Figs>
          <div className="st-two">
            <Ranked title="Dystans według środka" unit=" km" rows={(ch.transportDistance ?? []).map((d: any) => ({ name: d.name, value: d.km }))} />
            <Ranked title="Inne przejazdy" rows={Object.entries((oth.byType ?? {}) as Record<string, number>).map(([k, v]) => ({ name: transportTypeLabel(k), value: v }))} unit="×" />
            <Ranked title="Linie lotnicze" rows={(air.topAirlines ?? []).map((a: any) => ({ name: a.name, value: a.count }))} unit="×" />
            <Ranked title="Samoloty" rows={(air.topAircraft ?? []).map((a: any) => ({ name: a.name, value: a.count }))} unit="×" />
          </div>
        </Panel>

        {/* ── stays ────────────────────────────────────────────── */}
        <Panel icon="hotel" title="Noclegi"
          lead={<>{pluralize(acc.totalStays ?? 0, 'nocleg', 'noclegi', 'noclegów')}, {pluralize(acc.totalNights ?? 0, 'noc', 'noce', 'nocy')}</>}>
          <Figs>
            <Fig label="Średnio za noc" value={acc.avgCostPerNight ? formatCurrency(Math.round(acc.avgCostPerNight)) : '—'} />
            <Fig label="Nocy na pobyt" value={n1.format(acc.avgNightsPerStay ?? 0)} />
            <Fig label="Najdłuższy pobyt" value={acc.longestStay?.nights ? pluralize(acc.longestStay.nights, 'noc', 'noce', 'nocy') : '—'} sub={acc.longestStay?.city} />
            <Fig label="Koszt noclegów" value={formatCurrency(Math.round(acc.totalCost ?? 0))} />
          </Figs>
          <div className="st-two">
            <Ranked title="Usługodawcy" rows={(ch.accommodationProviders ?? []).map((p: any) => ({ name: p.name, value: p.count }))} unit="×" />
            <Ranked title="Udogodnienia" rows={Object.entries((acc.amenities ?? {}) as Record<string, number>).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ name: AMENITY[k] ?? k, value: v }))} unit="×" />
          </div>
        </Panel>

        {/* ── on the ground ────────────────────────────────────── */}
        <Panel icon="attraction" title="Na miejscu"
          lead={<>{pluralize(act.total ?? 0, 'aktywność', 'aktywności', 'aktywności')}, {pluralize(g.totalSouvenirs ?? 0, 'zakup', 'zakupy', 'zakupów')}, {pluralize(pho.total ?? 0, 'zdjęcie', 'zdjęcia', 'zdjęć')}</>}>
          <Figs>
            <Fig label="Bezpłatne aktywności" value={act.total ? `${Math.round((free / Math.max(1, free + paid)) * 100)}%` : '—'} sub={`${free} z ${free + paid}`} />
            <Fig label="Średnio za aktywność" value={act.avgCost ? formatCurrency(Math.round(act.avgCost)) : '—'} />
            <Fig label="Na zakupy" value={formatCurrency(Math.round(sov.totalCost ?? 0))} sub={sov.avgCost ? `${formatCurrency(Math.round(sov.avgCost))} średnio` : undefined} />
            <Fig label="Zdjęć na podróż" value={g.totalTravels ? nf.format((pho.total ?? 0) / g.totalTravels) : '—'} />
          </Figs>
          <div className="st-two">
            <Ranked title="Rodzaje aktywności" rows={(ch.activitySubcategories ?? []).map((a: any) => ({ name: a.name, value: a.count }))} unit="×" />
            <Ranked title="Rodzaje zakupów" rows={(ch.souvenirTypes ?? []).map((s: any) => ({ name: s.name, value: s.count }))} unit="×" />
            <Ranked title="Aparaty" rows={Object.entries((pho.byCameras ?? {}) as Record<string, number>).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ name: k, value: v }))} />
            <Ranked title="Kraje według podróży" rows={(ch.countryVisits ?? []).map((c: any) => ({ name: <><Flag country={c.name} />{c.name}</>, value: c.visits }))} unit="×" />
          </div>
        </Panel>

        {/* ── records ──────────────────────────────────────────── */}
        <Panel icon="crown" title="Rekordy" wide>
          <div className="st-records">
            {rec.longestTravel && <Record icon="calendar" label="Najdłuższa podróż" value={pluralize(rec.longestTravel.days, 'dzień', 'dni', 'dni')} sub={<Link to={`/travel/${rec.longestTravel.id}`}>{rec.longestTravel.name}</Link>} />}
            {expensiveTravel && <Record icon="wallet" label="Najdroższa podróż" value={formatCurrency(Math.round(expensiveTravel.amount))} sub={<Link to={`/travel/${expensiveTravel.id}`}>{expensiveTravel.name}</Link>} />}
            {air.longestFlight?.distance > 0 && <Record icon="plane" label="Najdłuższy lot" value={`${nf.format(air.longestFlight.distance)} km`} sub={air.longestFlight.route} />}
            {air.mostExpensiveFlight && <Record icon="ticket" label="Najdroższy lot" value={formatCurrency(Math.round(air.mostExpensiveFlight.pricePln ?? air.mostExpensiveFlight.price ?? 0))} sub={air.mostExpensiveFlight.route} />}
            {tr.mostFrequentRoute && <Record icon="route" label="Najczęstsza trasa" value={`${tr.mostFrequentRoute.count}×`} sub={tr.mostFrequentRoute.route} />}
            {(loc.topCountryByDays ?? geo.topCountryByDays) && <Record icon="countries" label="Najdłużej w kraju" value={pluralize((loc.topCountryByDays ?? geo.topCountryByDays).days, 'dzień', 'dni', 'dni')} sub={(loc.topCountryByDays ?? geo.topCountryByDays).name} />}
            {acc.topProvider && <Record icon="hotel" label="Ulubiony usługodawca" value={`${acc.topProvider.count}×`} sub={acc.topProvider.name} />}
            {pho.topCamera && <Record icon="camera" label="Ulubiony aparat" value={`${nf.format(pho.topCamera.count)} zdjęć`} sub={pho.topCamera.name} />}
          </div>
        </Panel>
      </div>
    </div>
  )
}

const AMENITY: Record<string, string> = {
  wifi: 'Wi-Fi', airConditioning: 'Klimatyzacja', kitchen: 'Kuchnia', washingMachine: 'Pralka', balcony: 'Balkon', elevator: 'Winda',
}

function Record({ icon, label, value, sub }: { icon: AppIconName; label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="st-record">
      <span className="st-record-icon"><AppIcon name={icon} size={16} /></span>
      <span className="st-record-label">{label}</span>
      <strong className="num">{value}</strong>
      {sub && <span className="st-record-sub">{sub}</span>}
    </div>
  )
}
