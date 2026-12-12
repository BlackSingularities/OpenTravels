import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { statisticsApi } from '../api/index'
import { queryKeys } from '../config/queryKeys'
import { useChartPalette } from '../config/chartTheme'
import { transportTypeLabel } from '../config/constants'
import { formatCurrency, pluralize } from '../utils/formatters'
import { useTopBarSlot } from '../hooks/useTopBarSlot'
import { createPortal } from 'react-dom'
import { Panel, Fig, Figs, Ranked, Flag, Record } from '../components/statistics/ReportParts'
import BarStats from '../components/ui/BarStats'
import { locale, t } from '../i18n'

/**
 * Statystyki ogólne — one report page. Headline figures sit in the top bar;
 * each section pairs a few key numbers with ranked bars (single hue, value
 * labels on every row) instead of a wall of tiles and dual-axis charts.
 */

const EARTH_KM = 40075
const MOON_KM = 384400
const nf = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 })
const n1 = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 })
const hours = (min: number) => (min ? `${nf.format(Math.round(min / 60))} h` : '—')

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
    transport: { label: t('Transport'), tone: 'var(--cat-transport)' },
    zakwaterowanie: { label: t('Noclegi'), tone: 'var(--cat-stay)' },
    jedzenie: { label: t('Jedzenie'), tone: 'var(--cat-food)' },
    atrakcje: { label: t('Atrakcje'), tone: 'var(--cat-activity)' },
    zakupy: { label: t('Zakupy'), tone: 'var(--cat-shopping)' },
    pamiątki: { label: t('Zakupy'), tone: 'var(--cat-shopping)' },
    inne: { label: t('Inne'), tone: 'var(--ink-4)' },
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
    ? (ch.expenseByTravel ?? []).find((entry: any) => entry.id === rec.mostExpensiveTravel.id)
    : null
  const free = act.freeCount ?? 0, paid = act.paidCount ?? 0

  const headline = (
    <BarStats label={t('Podsumowanie wszystkich podróży')} stats={[
      { icon: 'trips', label: t('Podróży'), value: g.totalTravels ?? 0 },
      { icon: 'countries', label: t('Krajów'), value: g.totalCountries ?? 0 },
      { icon: 'city', label: t('Miast'), value: g.totalCities ?? 0 },
      { icon: 'calendar', label: t('Dni w drodze'), value: nf.format(g.totalDays ?? 0) },
      { icon: 'distance', label: t('Kilometrów'), value: nf.format(km) },
      { icon: 'wallet', label: t('Wydano'), value: formatCurrency(Math.round(fin.totalPln ?? 0)) },
    ]} />
  )

  return (
    <div className="page-container st-page" style={{ maxWidth: 'none' }}>
      {slot ? createPortal(headline, slot) : headline}

      <div className="st-grid">
        {/* ── the world ─────────────────────────────────────────── */}
        <Panel wide>
          <div className="st-world">
            <div className="st-orbit">
              <span className="st-orbit-label">{t('Przebyty dystans')}</span>
              <strong className="num">{nf.format(km)} km</strong>
              <div className="st-meter" title={t('{km} okrążenia Ziemi', { km: n1.format(km / EARTH_KM) })}>
                <span className="st-meter-label">{t('Okrążenia Ziemi')}</span>
                <div className="st-meter-track">
                  {Array.from({ length: Math.max(1, Math.ceil(km / EARTH_KM)) }).map((_, i) => (
                    <i key={i} style={{ '--f': Math.min(1, Math.max(0, km / EARTH_KM - i)) } as React.CSSProperties} />
                  ))}
                </div>
                <span className="st-meter-value num">{n1.format(km / EARTH_KM)}×</span>
              </div>
              <div className="st-meter" title={t('{km}% drogi na Księżyc', { km: n1.format((km / MOON_KM) * 100) })}>
                <span className="st-meter-label">{t('Droga na Księżyc')}</span>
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
                  ['north', t('Północ'), (e: any) => `${n1.format(e.lat)}°N`],
                  ['east', t('Wschód'), (e: any) => `${n1.format(e.lon)}°E`],
                  ['south', t('Południe'), (e: any) => `${n1.format(Math.abs(e.lat))}°${e.lat < 0 ? 'S' : 'N'}`],
                  ['west', t('Zachód'), (e: any) => `${n1.format(Math.abs(e.lon))}°${e.lon < 0 ? 'W' : 'E'}`],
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
        <Panel icon="calendar" title={t('Rytm podróżowania')}
          lead={<>{pluralize(g.totalDays ?? 0, 'dzień', 'dni', 'dni')} {t('w drodze, średnio')} {n1.format(g.avgTripDays ?? 0)} {t('na podróż')}{pat.mostActiveMonth ? t(', najczęściej w: {mostActiveMonth}', { mostActiveMonth: pat.mostActiveMonth }) : ''}</>}>
          {yearly.length > 0 && (
            <div className="st-years" role="img" aria-label={t('Dni w podróży w kolejnych latach')}>
              {yearly.map(y => (
                <div key={y.year} className="st-year" title={t('{year}: {days} dni, {count}', { year: y.year, days: y.days, count: pluralize(y.count, 'podróż', 'podróże', 'podróży') })}>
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
              <h3>{t('Dni w drodze według miesiąca')}</h3>
              <div className="st-months-row">
                {monthly.map(m => {
                  const timer = m.days / maxMonthDays
                  return (
                    <div key={m.month} className="st-month" title={t('{month}: {days} dni', { month: m.month, days: m.days })}>
                      <span className="st-month-cell" style={{ background: m.days ? palette.scale(timer) : 'var(--fill)', color: timer > 0.55 ? '#fff' : 'var(--ink-2)' }}>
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
              {seasons.map(([s, v]) => <Fig key={s} label={s} value={v} sub={t('{v}% podróży', { v: Math.round((v / seasonTotal) * 100) })} />)}
            </Figs>
          )}
        </Panel>

        {/* ── money ────────────────────────────────────────────── */}
        <Panel icon="wallet" title={t('Pieniądze')}
          lead={<>{formatCurrency(Math.round(fin.totalPln ?? 0))} {t('łącznie ·')} {formatCurrency(Math.round(fin.avgPerDay ?? 0))} {t('dziennie ·')} {formatCurrency(Math.round(fin.avgPerCountry ?? 0))} {t('na kraj')}</>}>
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
          <Ranked title={t('Najdroższe podróże')} rows={(ch.expenseByTravel ?? []).map((entry: any) => ({
            key: entry.id,
            name: <Link to={`/travel/${entry.id}`}>{entry.name}</Link>,
            value: entry.amount,
            label: formatCurrency(Math.round(entry.amount)),
            sub: entry.perDay ? t('{perDay} / dzień', { perDay: formatCurrency(Math.round(entry.perDay)) }) : undefined,
          }))} />
        </Panel>

        {/* ── transport ────────────────────────────────────────── */}
        <Panel icon="plane" title={t('Transport')}
          lead={<>{pluralize(tr.totalFlights ?? 0, 'lot', 'loty', 'lotów')}, {pluralize(tr.totalCarRentals ?? 0, 'przejazd autem', 'przejazdy autem', 'przejazdów autem')}, {pluralize(oth.total ?? 0, 'inny przejazd', 'inne przejazdy', 'innych przejazdów')}</>}>
          <Figs>
            <Fig label={t('W powietrzu')} value={hours(tr.totalFlightMinutes ?? 0)} sub={`${nf.format(tr.totalFlightKm ?? 0)} km`} />
            <Fig label={t('Lotniska')} value={tr.totalAirports ?? 0} sub={tr.mostUsedAirport ? t('najczęściej {code}{x}', { code: tr.mostUsedAirport.code, x: tr.mostUsedAirport.city ? ` · ${tr.mostUsedAirport.city}` : '' }) : undefined} />
            <Fig label={t('Linie lotnicze')} value={air.totalAirlines ?? 0} />
            <Fig label={t('Średnio za lot')} value={tr.avgFlightCost ? formatCurrency(Math.round(tr.avgFlightCost)) : '—'} />
          </Figs>
          <div className="st-two">
            <Ranked title={t('Dystans według środka')} unit=" km" rows={(ch.transportDistance ?? []).map((d: any) => ({ name: d.name, value: d.km }))} />
            <Ranked title={t('Inne przejazdy')} rows={Object.entries((oth.byType ?? {}) as Record<string, number>).map(([k, v]) => ({ name: transportTypeLabel(k), value: v }))} unit="×" />
            <Ranked title={t('Linie lotnicze')} rows={(air.topAirlines ?? []).map((a: any) => ({ name: a.name, value: a.count }))} unit="×" />
            <Ranked title={t('Samoloty')} rows={(air.topAircraft ?? []).map((a: any) => ({ name: a.name, value: a.count }))} unit="×" />
          </div>
        </Panel>

        {/* ── stays ────────────────────────────────────────────── */}
        <Panel icon="hotel" title={t('Noclegi')}
          lead={<>{pluralize(acc.totalStays ?? 0, 'nocleg', 'noclegi', 'noclegów')}, {pluralize(acc.totalNights ?? 0, 'noc', 'noce', 'nocy')}</>}>
          <Figs>
            <Fig label={t('Średnio za noc')} value={acc.avgCostPerNight ? formatCurrency(Math.round(acc.avgCostPerNight)) : '—'} />
            <Fig label={t('Nocy na pobyt')} value={n1.format(acc.avgNightsPerStay ?? 0)} />
            <Fig label={t('Najdłuższy pobyt')} value={acc.longestStay?.nights ? pluralize(acc.longestStay.nights, 'noc', 'noce', 'nocy') : '—'} sub={acc.longestStay?.city} />
            <Fig label={t('Koszt noclegów')} value={formatCurrency(Math.round(acc.totalCost ?? 0))} />
          </Figs>
          <div className="st-two">
            <Ranked title={t('Usługodawcy')} rows={(ch.accommodationProviders ?? []).map((p: any) => ({ name: p.name, value: p.count }))} unit="×" />
            <Ranked title={t('Udogodnienia')} rows={Object.entries((acc.amenities ?? {}) as Record<string, number>).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ name: AMENITY[k] ?? k, value: v }))} unit="×" />
          </div>
        </Panel>

        {/* ── on the ground ────────────────────────────────────── */}
        <Panel icon="attraction" title={t('Na miejscu')}
          lead={<>{pluralize(act.total ?? 0, 'aktywność', 'aktywności', 'aktywności')}, {pluralize(g.totalSouvenirs ?? 0, 'zakup', 'zakupy', 'zakupów')}, {pluralize(pho.total ?? 0, 'zdjęcie', 'zdjęcia', 'zdjęć')}</>}>
          <Figs>
            <Fig label={t('Bezpłatne aktywności')} value={act.total ? `${Math.round((free / Math.max(1, free + paid)) * 100)}%` : '—'} sub={`${free} z ${free + paid}`} />
            <Fig label={t('Średnio za aktywność')} value={act.avgCost ? formatCurrency(Math.round(act.avgCost)) : '—'} />
            <Fig label={t('Na zakupy')} value={formatCurrency(Math.round(sov.totalCost ?? 0))} sub={sov.avgCost ? t('{avgCost} średnio', { avgCost: formatCurrency(Math.round(sov.avgCost)) }) : undefined} />
            <Fig label={t('Zdjęć na podróż')} value={g.totalTravels ? nf.format((pho.total ?? 0) / g.totalTravels) : '—'} />
          </Figs>
          <div className="st-two">
            <Ranked title={t('Rodzaje aktywności')} rows={(ch.activitySubcategories ?? []).map((a: any) => ({ name: a.name, value: a.count }))} unit="×" />
            <Ranked title={t('Rodzaje zakupów')} rows={(ch.souvenirTypes ?? []).map((s: any) => ({ name: s.name, value: s.count }))} unit="×" />
            <Ranked title={t('Aparaty')} rows={Object.entries((pho.byCameras ?? {}) as Record<string, number>).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ name: k, value: v }))} />
            <Ranked title={t('Kraje według podróży')} rows={(ch.countryVisits ?? []).map((c: any) => ({ name: <><Flag country={c.name} />{c.name}</>, value: c.visits }))} unit="×" />
          </div>
        </Panel>

        {/* ── records ──────────────────────────────────────────── */}
        <Panel icon="crown" title={t('Rekordy')} wide>
          <div className="st-records">
            {rec.longestTravel && <Record icon="calendar" label={t('Najdłuższa podróż')} value={pluralize(rec.longestTravel.days, 'dzień', 'dni', 'dni')} sub={<Link to={`/travel/${rec.longestTravel.id}`}>{rec.longestTravel.name}</Link>} />}
            {expensiveTravel && <Record icon="wallet" label={t('Najdroższa podróż')} value={formatCurrency(Math.round(expensiveTravel.amount))} sub={<Link to={`/travel/${expensiveTravel.id}`}>{expensiveTravel.name}</Link>} />}
            {air.longestFlight?.distance > 0 && <Record icon="plane" label={t('Najdłuższy lot')} value={`${nf.format(air.longestFlight.distance)} km`} sub={air.longestFlight.route} />}
            {air.mostExpensiveFlight && <Record icon="ticket" label={t('Najdroższy lot')} value={formatCurrency(Math.round(air.mostExpensiveFlight.pricePln ?? air.mostExpensiveFlight.price ?? 0))} sub={air.mostExpensiveFlight.route} />}
            {tr.mostFrequentRoute && <Record icon="route" label={t('Najczęstsza trasa')} value={`${tr.mostFrequentRoute.count}×`} sub={tr.mostFrequentRoute.route} />}
            {(loc.topCountryByDays ?? geo.topCountryByDays) && <Record icon="countries" label={t('Najdłużej w kraju')} value={pluralize((loc.topCountryByDays ?? geo.topCountryByDays).days, 'dzień', 'dni', 'dni')} sub={(loc.topCountryByDays ?? geo.topCountryByDays).name} />}
            {acc.topProvider && <Record icon="hotel" label={t('Ulubiony usługodawca')} value={`${acc.topProvider.count}×`} sub={acc.topProvider.name} />}
            {pho.topCamera && <Record icon="camera" label={t('Ulubiony aparat')} value={t('{count} zdjęć', { count: nf.format(pho.topCamera.count) })} sub={pho.topCamera.name} />}
          </div>
        </Panel>
      </div>
    </div>
  )
}

const AMENITY: Record<string, string> = {
  wifi: 'Wi-Fi', airConditioning: t('Klimatyzacja'), kitchen: t('Kuchnia'), washingMachine: t('Pralka'), balcony: t('Balkon'), elevator: t('Winda'),
}
