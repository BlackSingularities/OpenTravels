import { useMemo } from 'react'
import { createPortal } from 'react-dom'
import { useQuery } from '@tanstack/react-query'
import { statisticsApi } from '../api/index'
import { queryKeys } from '../config/queryKeys'
import { TRANSPORT_CONFIG, transportTypeLabel, normalizeTransportType } from '../config/constants'
import { formatCurrency, pluralize } from '../utils/formatters'
import { useTopBarSlot } from '../hooks/useTopBarSlot'
import BarStats from '../components/ui/BarStats'
import { Panel, Fig, Figs, Ranked, Record } from '../components/statistics/ReportParts'
import RouteMap, { greatCircle, toLatLng, type MapLayer, type MapPin } from '../features/journey/RouteMap'
import { locale, t } from '../i18n'

/** Statystyki transportu — the flight network, airports, airlines, cars and other modes as one report. */

const nf = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 })
const dur = (min?: number) => {
  if (!min) return '—'
  const h = Math.floor(min / 60), m = Math.round(min % 60)
  return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`
}

export default function TransportStatisticsPage() {
  const slot = useTopBarSlot()
  const { data, isLoading } = useQuery({ queryKey: queryKeys.statistics.transport(), queryFn: statisticsApi.transport })

  const airports: any[] = data?.airports ?? []
  const byCode = useMemo(() => new Map(airports.map(a => [a.code, a])), [airports])

  // the flight network: one great-circle arc per flown pair, a pin per airport
  const { layers, pins } = useMemo(() => {
    const conns: any[] = data?.connections ?? data?.topConnections ?? []
    const color = TRANSPORT_CONFIG.flight.color
    const layers: MapLayer[] = []
    for (const c of conns) {
      const a = toLatLng(byCode.get(c.from)?.coordinates), b = toLatLng(byCode.get(c.to)?.coordinates)
      if (a && b) layers.push({ id: `${c.from}-${c.to}`, points: greatCircle(a, b), color })
    }
    const pins: MapPin[] = airports
      .map(a => ({ a, at: toLatLng(a.coordinates) }))
      .filter((x): x is { a: any; at: [number, number] } => !!x.at)
      .map(({ a, at }) => ({ id: a.code, at, color, label: `${a.code}${a.city ? ` · ${a.city}` : ''} — ${a.visits}×` }))
    return { layers, pins }
  }, [data, airports, byCode])

  if (isLoading) {
    return (
      <div className="page-container st-page">
        <div className="st-grid">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="st-panel is-skeleton" />)}</div>
      </div>
    )
  }
  if (!data) return null

  const years: Array<{ year: number | string; count: number; km: number }> = data.flightsByYear ?? []
  const maxYear = Math.max(1, ...years.map(y => y.count))
  const classes = Object.entries((data.flightClasses ?? {}) as Record<string, number>).sort((a, b) => b[1] - a[1])
  const top = airports[0]

  const headline = (
    <BarStats label={t('Podsumowanie transportu')} stats={[
      { icon: 'route', label: t('Przejazdów'), value: nf.format(data.totalTransports ?? 0) },
      { icon: 'distance', label: t('Kilometrów'), value: nf.format(data.totalKm ?? 0) },
      { icon: 'plane', label: t('Lotów'), value: data.totalFlights ?? 0 },
      { icon: 'clock', label: t('W powietrzu'), value: data.totalFlightMinutes ? `${nf.format(data.totalFlightMinutes / 60)} h` : '—' },
      { icon: 'pin', label: t('Lotnisk'), value: data.totalAirports ?? airports.length },
      { icon: 'wallet', label: t('Koszt lotów'), value: formatCurrency(Math.round(data.totalFlightCost ?? 0)) },
    ]} />
  )

  return (
    <div className="page-container st-page" style={{ maxWidth: 'none' }}>
      {slot ? createPortal(headline, slot) : headline}

      <div className="st-grid">
        {/* ── the network ──────────────────────────────────────── */}
        {data.totalFlights > 0 && (
          <Panel icon="plane" title={t('Siatka połączeń')} wide
            lead={<>{pluralize((data.connections ?? data.topConnections ?? []).length, 'połączenie', 'połączenia', 'połączeń')} {t('między')} {pluralize(airports.length, 'lotniskiem', 'lotniskami', 'lotniskami')} · {nf.format(data.totalFlightKm ?? 0)} {t('km w powietrzu')}</>}>
            <div className="sx-network">
              {layers.length > 0 && <RouteMap layers={layers} pins={pins} className="sx-map" />}
              <Ranked title={t('Najczęstsze połączenia')} limit={10} rows={(data.topConnections ?? []).map((c: any) => ({
                key: `${c.from}-${c.to}`,
                name: `${c.from} → ${c.to}`,
                value: c.count,
                label: `${c.count}×`,
                sub: [byCode.get(c.from)?.city, byCode.get(c.to)?.city].filter(Boolean).join(' → ') || undefined,
              }))} />
            </div>
          </Panel>
        )}

        {/* ── airports ─────────────────────────────────────────── */}
        {airports.length > 0 && (
          <Panel icon="pin" title={t('Lotniska')}
            lead={top ? <>{t('najczęściej')} {top.code}{top.city ? ` (${top.city})` : ''} — {pluralize(top.visits, 'raz', 'razy', 'razy')}</> : undefined}>
            <Ranked title={t('Ranking lotnisk')} limit={12} rows={airports.map(a => ({
              key: a.code,
              name: <><b className="sx-code">{a.code}</b>{a.city}</>,
              value: a.visits,
              label: `${a.visits}×`,
              sub: t('{departures} wylotów · {arrivals} przylotów', { departures: a.departures, arrivals: a.arrivals }),
            }))} />
          </Panel>
        )}

        {/* ── flights ──────────────────────────────────────────── */}
        {data.totalFlights > 0 && (
          <Panel icon="plane" title={t('Loty')} lead={<>{pluralize(data.totalFlights, 'lot', 'loty', 'lotów')} · {dur(data.totalFlightMinutes)} {t('w powietrzu')}</>}>
            <Figs>
              <Fig label={t('Średni lot')} value={data.avgFlightKm ? `${nf.format(data.avgFlightKm)} km` : '—'} sub={dur(data.avgFlightDuration) !== '—' ? dur(data.avgFlightDuration) : undefined} />
              <Fig label={t('Średnio za lot')} value={data.avgFlightCost ? formatCurrency(Math.round(data.avgFlightCost)) : '—'} />
              <Fig label={t('Koszt lotów')} value={data.totalFlightCost ? formatCurrency(Math.round(data.totalFlightCost)) : '—'} />
              <Fig label={t('Linie lotnicze')} value={(data.topAirlines ?? []).length || '—'} />
            </Figs>
            {years.length > 1 && (
              <div className="st-years sx-years" role="img" aria-label={t('Loty w kolejnych latach')}>
                {years.map(y => (
                  <div key={y.year} className="st-year" title={`${y.year}: ${pluralize(y.count, 'lot', 'loty', 'lotów')}, ${nf.format(y.km)} km`}>
                    <span className="st-year-value num">{y.count}</span>
                    <span className="st-year-bar"><i style={{ height: `${Math.max(4, (y.count / maxYear) * 100)}%` }} /></span>
                    <span className="st-year-label num">{y.year}</span>
                    <span className="st-year-sub">{nf.format(y.km)} km</span>
                  </div>
                ))}
              </div>
            )}
            <div className="st-two">
              <Ranked title={t('Linie lotnicze')} unit="×" rows={(data.topAirlines ?? []).map((a: any) => ({ name: a.name, value: a.count }))} />
              <Ranked title={t('Samoloty')} unit="×" rows={(data.topAircraft ?? []).map((a: any) => ({ name: a.name, value: a.count }))} />
              <Ranked title={t('Klasy')} rows={classes.map(([k, v]) => ({ name: k, value: v, label: `${v}× · ${Math.round((v / data.totalFlights) * 100)}%` }))} />
              <Ranked title={t('Trasy')} unit="×" rows={(data.topRoutes ?? []).map((r: any) => ({ name: r.route, value: r.count }))} />
            </div>
          </Panel>
        )}

        {/* ── ground ───────────────────────────────────────────── */}
        {(data.totalCarRentals > 0 || data.totalOther > 0) && (
          <Panel icon="car" title={t('Po ziemi')}
            lead={<>{pluralize(data.totalCarRentals ?? 0, 'przejazd autem', 'przejazdy autem', 'przejazdów autem')} · {pluralize(data.totalOther ?? 0, 'inny przejazd', 'inne przejazdy', 'innych przejazdów')}</>}>
            <Figs>
              <Fig label={t('Autem')} value={data.totalCarKm ? `${nf.format(data.totalCarKm)} km` : '—'} sub={data.avgCarKm ? t('średnio {avgCarKm} km', { avgCarKm: nf.format(data.avgCarKm) }) : undefined} />
              <Fig label={t('Koszt aut')} value={data.totalCarCost ? formatCurrency(Math.round(data.totalCarCost)) : '—'} />
              <Fig label={t('Inne środki')} value={data.totalOtherKm ? `${nf.format(data.totalOtherKm)} km` : '—'} />
              <Fig label={t('Koszt innych')} value={data.totalOtherCost ? formatCurrency(Math.round(data.totalOtherCost)) : '—'} />
            </Figs>
            <div className="st-two">
              <Ranked title={t('Środki transportu')} rows={(data.otherByType ?? []).map((entry: any) => ({
                key: entry.name,
                name: transportTypeLabel(normalizeTransportType(entry.name)),
                value: entry.count,
                label: `${entry.count}×`,
                sub: [entry.km ? `${nf.format(entry.km)} km` : '', entry.cost ? formatCurrency(Math.round(entry.cost)) : ''].filter(Boolean).join(' · ') || undefined,
              }))} />
              <Ranked title={t('Przewoźnicy')} unit="×" rows={(data.topOtherOperators ?? []).map((o: any) => ({ name: o.name, value: o.count }))} />
            </div>
          </Panel>
        )}

        {/* ── records ──────────────────────────────────────────── */}
        <Panel icon="crown" title={t('Rekordy')} wide>
          <div className="st-records">
            {data.longestFlight?.distance > 0 && <Record icon="plane" label={t('Najdłuższy lot')} value={`${nf.format(data.longestFlight.distance)} km`} sub={[data.longestFlight.route, data.longestFlight.duration ? dur(data.longestFlight.duration) : ''].filter(Boolean).join(' · ')} />}
            {data.mostExpensiveFlight?.pricePln > 0 && <Record icon="ticket" label={t('Najdroższy lot')} value={formatCurrency(Math.round(data.mostExpensiveFlight.pricePln))} sub={data.mostExpensiveFlight.route} />}
            {data.mostFrequentRoute && <Record icon="route" label={t('Najczęstsza trasa')} value={`${data.mostFrequentRoute.count}×`} sub={data.mostFrequentRoute.route} />}
            {top && <Record icon="pin" label={t('Najczęstsze lotnisko')} value={`${top.visits}×`} sub={`${top.code}${top.city ? ` · ${top.city}` : ''}`} />}
            {data.longestCarTrip?.distance > 0 && <Record icon="car" label={t('Najdłuższa jazda')} value={`${nf.format(data.longestCarTrip.distance)} km`} sub={[data.longestCarTrip.from, data.longestCarTrip.to].filter(Boolean).join(' → ')} />}
            {(data.topAirlines ?? [])[0] && <Record icon="plane" label={t('Ulubiona linia')} value={`${data.topAirlines[0].count}×`} sub={data.topAirlines[0].name} />}
          </div>
        </Panel>
      </div>
    </div>
  )
}
