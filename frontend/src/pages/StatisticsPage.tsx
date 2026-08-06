import { useQuery } from '@tanstack/react-query'
import { statisticsApi } from '../api/index'
import { queryKeys } from '../config/queryKeys'
import {
  PieChart, Pie, Cell, Tooltip, ResponsiveContainer,
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
  ComposedChart, Line, Legend,
} from 'recharts'
import { formatCurrency, formatDistance } from '../utils/formatters'
import { EXPENSE_CATEGORIES } from '../config/constants'
import { getFlagEmoji } from '../utils/countryFlags'
import { Bed, Building2, CalendarDays, Camera, Car, CheckCircle, Compass, CreditCard, Gift, Globe, MapPin, Plane, Route, ShoppingBag, Sun, Trophy } from 'lucide-react'

const GRADIENT_CYCLE = [
  'gradient-primary', 'gradient-secondary', 'gradient-tertiary',
  'gradient-quaternary', 'gradient-quinary', 'gradient-senary',
]

const CHART_COLORS = [
  '#2563eb', '#f59e0b', '#10b981', '#8b5cf6',
  '#ef4444', '#06b6d4', '#ec4899', '#84cc16',
]

const chartTooltipStyle = {
  background: 'var(--bg-tertiary)',
  border: '1px solid var(--border-color)',
  borderRadius: 8,
  fontSize: 12,
}

const axisStyle = { fontSize: 10, fill: 'var(--text-muted)' }
type StatCardData = { emoji: string; value: string | number; label: string; sub?: string; idx?: number }

function StatCard({ emoji, value, label, sub, idx = 0 }: {
  emoji: string
  value: string | number
  label: string
  sub?: string
  idx?: number
}) {
  const Icon = label.includes('Kraj') || label.includes('kontyn') ? Globe
    : label.includes('Miast') || label.includes('Aktyw') ? MapPin
      : label.includes('Kilometr') || label.includes('północ') || label.includes('południe') || label.includes('wschód') || label.includes('zachód') ? Compass
        : label.includes('Lot') || label.includes('lot') || label.includes('Linii') ? Plane
          : label.includes('aut') ? Car
            : label.includes('Noc') || label.includes('nocleg') || label.includes('pobyt') ? Bed
              : label.includes('Zdję') || label.includes('Aparat') ? Camera
                : label.includes('Pami') || label.includes('zakup') || label.includes('typ') ? Gift
                  : label.includes('PLN') || label.includes('koszt') ? CreditCard
                    : label.includes('Dni') || label.includes('dzień') || label.includes('podróż') ? CalendarDays
                      : label.includes('Darmowe') ? CheckCircle
                        : label.includes('Wiosna') || label.includes('Lato') || label.includes('Jesień') || label.includes('Zima') ? Sun
                          : label.includes('Ulub') ? Trophy
                            : label.includes('budyn') ? Building2
                              : label.includes('sklep') ? ShoppingBag : Route
  return (
    <div className={`stat-card ${GRADIENT_CYCLE[idx % 6]}`}>
      <div className="stat-emoji" data-legacy-icon={emoji || undefined}><Icon /></div>
      <div className="stat-content">
        <div className="stat-value">{value}</div>
        <div className="stat-label">{label}</div>
        {sub && <div className="stat-subtext">{sub}</div>}
      </div>
    </div>
  )
}

function ChartCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="stats-card chart-card">
      <h3 className="stats-card-title">{title}</h3>
      {children}
    </div>
  )
}

function formatMinutes(min: number) {
  if (!min) return '0h'
  const h = Math.floor(min / 60)
  const m = min % 60
  return m > 0 ? `${h}h ${m}m` : `${h}h`
}

export default function StatisticsPage() {
  const { data: stats, isLoading } = useQuery({
    queryKey: queryKeys.statistics.general(),
    queryFn: statisticsApi.general,
  })

  if (isLoading) {
    return (
      <div className="page-container">
        <div className="global-stats" style={{ marginBottom: '1.5rem' }}>
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="stat-card" style={{ height: 80, animation: 'pulse 2s infinite' }} />
          ))}
        </div>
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

  const pat = stats.patterns ?? {}
  const geo = stats.geographic ?? {}
  const rec = stats.records ?? {}
  const ch = stats.charts ?? {}
  const loc = stats.locations ?? {}

  const expensePieData = Object.entries((fin.byCategory ?? {}) as Record<string, number>)
    .map(([cat, val]) => ({
      name: EXPENSE_CATEGORIES[cat]?.label ?? cat,
      value: Math.round(Number(val) * 100) / 100,
      color: EXPENSE_CATEGORIES[cat]?.color ?? '#64748b',
    }))
    .filter(d => d.value > 0)
    .sort((a, b) => b.value - a.value)

  const aircraftPieData = (air.topAircraft ?? []).map((a: any, i: number) => ({
    name: a.name,
    value: a.count,
    color: CHART_COLORS[i % CHART_COLORS.length],
  }))

  const countryBarData = (ch.countryVisits ?? []).map((c: any) => ({ name: c.name, wizyty: c.visits }))
  const airlinesBarData = (ch.airlineFlights ?? []).map((a: any) => ({ name: a.name, loty: a.count }))
  const monthlyData = (pat.monthlyDistribution ?? []).map((m: any) => ({
    ...m,
    aktywne: m.count ?? 0,
    dni: m.days ?? 0,
    starty: m.starts ?? 0,
  }))
  const yearlyData = (pat.yearlyDistribution ?? []).map((y: any) => ({
    ...y,
    aktywne: y.count ?? 0,
    dni: y.days ?? 0,
    starty: y.starts ?? 0,
  }))
  const travelExpenseData = (ch.expenseByTravel ?? []).map((t: any) => ({
    name: t.name,
    koszt: t.amount ?? 0,
    dzien: t.perDay ?? 0,
    dni: t.days ?? 0,
  }))
  const activityCategoryData = (ch.activitySubcategories ?? []).map((a: any) => ({ name: a.name, liczba: a.count }))
  const accommodationProviderData = (ch.accommodationProviders ?? []).map((a: any) => ({ name: a.name, liczba: a.count }))
  const souvenirTypeData = (ch.souvenirTypes ?? []).map((s: any) => ({ name: s.name, liczba: s.count }))
  const transportDistanceData = (ch.transportDistance ?? [])
    .filter((d: any) => (d.km ?? 0) > 0)
    .map((d: any) => ({ name: d.name, km: d.km }))

  const transportPieData = (() => {
    const map: Record<string, { label: string; color: string }> = {
      flight: { label: 'Lot', color: '#2563eb' },
      car: { label: 'Samochód', color: '#f59e0b' },
      train: { label: 'Pociąg', color: '#10b981' },
      bus: { label: 'Autobus', color: '#8b5cf6' },
      ferry: { label: 'Prom', color: '#06b6d4' },
      taxi: { label: 'Taksówka', color: '#ec4899' },
      other: { label: 'Inne', color: '#64748b' },
    }
    return Object.entries((tr.breakdown ?? {}) as Record<string, number>)
      .filter(([, value]) => value > 0)
      .map(([key, value], i) => ({
        name: map[key]?.label ?? key,
        value,
        color: map[key]?.color ?? CHART_COLORS[i % CHART_COLORS.length],
      }))
  })()

  const seasonal = pat.seasonalDistribution ?? {}
  const hasPatterns = Object.keys(seasonal).length > 0
  const hasCharts = countryBarData.length > 0 || expensePieData.length > 0 || airlinesBarData.length > 0 || transportPieData.length > 0
  const hasAdvanced = (
    monthlyData.length > 0 ||
    yearlyData.length > 0 ||
    aircraftPieData.length > 0 ||
    travelExpenseData.length > 0 ||
    activityCategoryData.length > 0 ||
    accommodationProviderData.length > 0 ||
    souvenirTypeData.length > 0 ||
    transportDistanceData.length > 0
  )

  const statCards: Array<false | StatCardData> = [
    { emoji: '', value: g.totalCountries ?? 0, label: 'Krajów', sub: Object.keys(loc.continents ?? {}).length > 0 ? `${Object.keys(loc.continents).length} kontynentów` : undefined, idx: 0 },
    { emoji: '', value: g.totalCities ?? 0, label: 'Miast', sub: 'odwiedzonych', idx: 1 },
    { emoji: '', value: formatDistance(g.totalDistanceKm ?? 0), label: 'Kilometrów', sub: g.totalDistanceKm > 0 ? `${((g.totalDistanceKm) / 40075).toFixed(1)}x wokół Ziemi` : undefined, idx: 2 },
    { emoji: '', value: g.totalDays ?? 0, label: 'Dni w podróży', sub: g.totalTravels > 0 ? `${g.totalTravels} podróży` : undefined, idx: 3 },
    { emoji: '', value: tr.totalFlights ?? 0, label: 'Lotów', sub: tr.totalFlightMinutes > 0 ? `${formatMinutes(tr.totalFlightMinutes)} w powietrzu` : undefined, idx: 4 },
    { emoji: '', value: tr.totalCarRentals ?? 0, label: 'Wynajmów aut', sub: tr.totalCarKm > 0 ? `${formatDistance(tr.totalCarKm)} km` : undefined, idx: 5 },
    { emoji: '', value: formatCurrency(fin.totalPln ?? 0), label: 'PLN wydanych', sub: fin.avgPerDay > 0 ? `${formatCurrency(fin.avgPerDay)} PLN/dzień` : undefined, idx: 0 },
    { emoji: '', value: acc.totalStays ?? 0, label: 'Noclegów', sub: acc.totalCost > 0 ? `${formatCurrency(acc.totalCost)} PLN` : undefined, idx: 1 },
    { emoji: '', value: pho.total ?? 0, label: 'Zdjęć', sub: g.totalTravels > 0 ? `${Math.round((pho.total ?? 0) / g.totalTravels)} śr./podróż` : undefined, idx: 2 },
    { emoji: '', value: act.total ?? 0, label: 'Aktywności', sub: 'zwiedzonych miejsc', idx: 3 },
    { emoji: '', value: g.totalSouvenirs ?? 0, label: 'Pamiątek', sub: sov.totalCost > 0 ? `${formatCurrency(sov.totalCost)} PLN` : 'zebranych', idx: 4 },
    air.totalAirlines > 0 && { emoji: '', value: air.totalAirlines, label: 'Linii lotniczych', sub: 'użytych', idx: 5 },
    air.longestFlight?.distance > 0 && { emoji: '', value: `${(air.longestFlight.distance as number).toLocaleString('pl-PL')} km`, label: 'Najdłuższy lot', sub: air.longestFlight.route ?? '', idx: 5 },
    acc.totalNights > 0 && { emoji: '', value: acc.totalNights, label: 'Nocy', idx: 2 },
    acc.avgCostPerNight > 0 && { emoji: '', value: formatCurrency(acc.avgCostPerNight), label: 'PLN/noc', idx: 2 },
    acc.topProvider && { emoji: '', value: `${acc.topProvider.count}x`, label: 'Ulubiony nocleg', sub: acc.topProvider.name, idx: 3 },
    acc.longestStay?.nights > 0 && { emoji: '', value: `${acc.longestStay.nights} nocy`, label: 'Najdłuższy pobyt', sub: acc.longestStay.city, idx: 4 },
    acc.avgNightsPerStay > 0 && { emoji: '', value: acc.avgNightsPerStay, label: 'Nocy/pobyt śr.', idx: 5 },
    sov.totalCost > 0 && { emoji: '', value: formatCurrency(sov.totalCost), label: 'PLN na zakupy', idx: 0 },
    sov.avgCost > 0 && { emoji: '', value: formatCurrency(sov.avgCost), label: 'PLN/zakup', idx: 1 },
    sov.topType && { emoji: '', value: `${sov.topType.count}x`, label: 'Ulubiony typ', sub: sov.topType.name, idx: 2 },
    sov.topCountry && { emoji: '', value: `${sov.topCountry.count}x`, label: 'Kraj pamiątek', sub: sov.topCountry.name, idx: 3 },
    pho.topCamera && { emoji: '', value: `${pho.topCamera.count}x`, label: 'Aparat', sub: pho.topCamera.name, idx: 5 },
    act.freeCount > 0 && { emoji: '', value: act.freeCount, label: 'Darmowe aktywności', sub: act.total > 0 ? `${Math.round(act.freeCount / act.total * 100)}% ogółu` : undefined, idx: 0 },
    act.paidCount > 0 && { emoji: '', value: act.paidCount, label: 'Płatne aktywności', sub: act.totalCost > 0 ? `${formatCurrency(act.totalCost)} PLN` : undefined, idx: 1 },
    act.avgCost > 0 && { emoji: '', value: formatCurrency(act.avgCost), label: 'PLN średnio', sub: 'za aktywność', idx: 2 },
    act.topSubcategory && { emoji: '', value: `${act.topSubcategory.count}x`, label: 'Ulub. kategoria', sub: act.topSubcategory.name, idx: 3 },
    (loc.topCountryByDays ?? geo.topCountryByDays) && { emoji: '', value: `${(loc.topCountryByDays ?? geo.topCountryByDays).days} dni`, label: `Dni w ${(loc.topCountryByDays ?? geo.topCountryByDays).name}`, sub: 'najcz. odwiedzany', idx: 3 },
    geo.extremes?.north && { emoji: '', value: `${geo.extremes.north.lat}°N`, label: 'Najdalej na północ', sub: geo.extremes.north.location, idx: 4 },
    geo.extremes?.south && { emoji: '', value: `${Math.abs(geo.extremes.south.lat)}°S`, label: 'Najdalej na południe', sub: geo.extremes.south.location, idx: 5 },
    geo.extremes?.east && { emoji: '', value: `${geo.extremes.east.lon}°E`, label: 'Najdalej na wschód', sub: geo.extremes.east.location, idx: 0 },
    geo.extremes?.west && { emoji: '', value: `${Math.abs(geo.extremes.west.lon)}°W`, label: 'Najdalej na zachód', sub: geo.extremes.west.location, idx: 1 },
    rec.longestTravel && { emoji: '', value: `${rec.longestTravel.days} dni`, label: 'Najdłuższa podróż', sub: rec.longestTravel.name, idx: 2 },
    fin.avgPerDay > 0 && { emoji: '', value: formatCurrency(fin.avgPerDay), label: 'PLN za dzień', sub: 'średni koszt', idx: 4 },
    fin.avgPerCountry > 0 && { emoji: '', value: formatCurrency(fin.avgPerCountry), label: 'PLN za kraj', sub: 'średni koszt', idx: 5 },
    g.avgTripDays > 0 && { emoji: '', value: g.avgTripDays, label: 'Dni/podróż', sub: 'średnio', idx: 0 },
    hasPatterns && { emoji: '', value: seasonal.Wiosna ?? 0, label: 'Wiosna', sub: 'podróży', idx: 1 },
    hasPatterns && { emoji: '', value: seasonal.Lato ?? 0, label: 'Lato', sub: 'podróży', idx: 2 },
    hasPatterns && { emoji: '', value: seasonal.Jesień ?? 0, label: 'Jesień', sub: 'podróży', idx: 3 },
    hasPatterns && { emoji: '', value: seasonal.Zima ?? 0, label: 'Zima', sub: 'podróży', idx: 4 },
  ]

  return (
    <div className="page-container">
      <div className="global-stats" style={{ marginBottom: '1.5rem' }}>
        {statCards.filter((card): card is StatCardData => Boolean(card)).map((card, index) => (
          <StatCard key={index} {...card} />
        ))}
      </div>

      {Object.keys(loc.continents ?? {}).length > 0 && (
        <div className="stats-section">
          <div className="stats-card">
            <h3 className="stats-card-title">Kraje według kontynentów</h3>
            <div className="continent-list">
              {Object.entries((loc.continents ?? {}) as Record<string, string[]>).map(([continent, countries]) => (
                <div key={continent} className="continent-row">
                  <div className="continent-header">
                    <span className="continent-name">{continent}</span>
                    <span className="continent-count">{countries.length} {countries.length === 1 ? 'kraj' : 'krajów'}</span>
                  </div>
                  <div className="continent-chips">
                    {countries.map(country => {
                      const emoji = getFlagEmoji(country)
                      return (
                        <span key={country} className="continent-flag-chip" title={country} aria-label={country}>
                          {emoji
                            ? <span className={`continent-flag-emoji ${emoji}`}></span>
                            : <span className="continent-flag-fallback">{country.slice(0, 2).toUpperCase()}</span>}
                          <span className="continent-flag-label">{country}</span>
                        </span>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {hasCharts && (
        <div className="stats-section">
          <div className="charts-grid stats-charts-grid">
            {countryBarData.length > 0 && (
              <ChartCard title="Kraje według liczby odwiedzin">
                <ResponsiveContainer width="100%" height={250}>
                  <BarChart data={countryBarData} margin={{ top: 8, right: 8, left: -20, bottom: 48 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
                    <XAxis dataKey="name" tick={{ ...axisStyle, angle: -35, textAnchor: 'end' }} interval={0} />
                    <YAxis tick={axisStyle} allowDecimals={false} />
                    <Tooltip contentStyle={chartTooltipStyle} formatter={(v) => [`${v} wizyt`, 'Wizyty']} />
                    <Bar dataKey="wizyty" fill="#2563eb" radius={[5, 5, 0, 0]} name="Wizyty" />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
            )}

            {expensePieData.length > 0 && (
              <ChartCard title="Wydatki według kategorii">
                <div className="stats-chart-split">
                  <ResponsiveContainer width="100%" height={250}>
                    <PieChart>
                      <Pie data={expensePieData} cx="50%" cy="50%" outerRadius={84} innerRadius={44} dataKey="value">
                        {expensePieData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                      </Pie>
                      <Tooltip contentStyle={chartTooltipStyle} formatter={(v) => [formatCurrency(v as number), '']} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="breakdown-list compact">
                    {expensePieData.slice(0, 8).map(d => {
                      const total = expensePieData.reduce((s, x) => s + x.value, 0)
                      const pct = total > 0 ? d.value / total * 100 : 0
                      return (
                        <div key={d.name} className="breakdown-item">
                          <div className="breakdown-row">
                            <span className="breakdown-dot" style={{ background: d.color }} />
                            <span className="breakdown-name">{d.name}</span>
                            <span className="breakdown-pct">{pct.toFixed(1)}%</span>
                            <span className="breakdown-amount">{formatCurrency(d.value)}</span>
                          </div>
                          <div className="breakdown-bar">
                            <div className="breakdown-fill" style={{ width: `${pct}%`, background: d.color }} />
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              </ChartCard>
            )}

            {airlinesBarData.length > 0 && (
              <ChartCard title="Linie lotnicze">
                <ResponsiveContainer width="100%" height={250}>
                  <BarChart data={airlinesBarData} layout="vertical" margin={{ top: 8, right: 16, left: 8, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" horizontal={false} />
                    <XAxis type="number" tick={axisStyle} allowDecimals={false} />
                    <YAxis type="category" dataKey="name" tick={axisStyle} width={82} />
                    <Tooltip contentStyle={chartTooltipStyle} formatter={(v) => [`${v} lotów`, 'Loty']} />
                    <Bar dataKey="loty" fill="#8b5cf6" radius={[0, 5, 5, 0]} name="Loty" />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
            )}

            {transportPieData.length > 0 && (
              <ChartCard title="Transport według typu">
                <ResponsiveContainer width="100%" height={250}>
                  <PieChart>
                    <Pie data={transportPieData} cx="50%" cy="50%" outerRadius={82} dataKey="value">
                      {transportPieData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                    </Pie>
                    <Tooltip contentStyle={chartTooltipStyle} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="stats-legend">
                  {transportPieData.map(d => (
                    <span key={d.name} className="stats-legend-item">
                      <span className="stats-legend-dot" style={{ background: d.color }} />
                      {d.name}: {d.value}x
                    </span>
                  ))}
                </div>
              </ChartCard>
            )}
          </div>
        </div>
      )}

      {hasAdvanced && (
        <div className="stats-section">
          <div className="charts-grid stats-charts-grid">
            {monthlyData.length > 0 && (
              <ChartCard title="Rytm miesięczny">
                <ResponsiveContainer width="100%" height={260}>
                  <ComposedChart data={monthlyData} margin={{ top: 8, right: 8, left: -20, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
                    <XAxis dataKey="month" tick={axisStyle} />
                    <YAxis yAxisId="left" tick={axisStyle} allowDecimals={false} />
                    <YAxis yAxisId="right" orientation="right" tick={axisStyle} allowDecimals={false} />
                    <Tooltip contentStyle={chartTooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar yAxisId="left" dataKey="aktywne" fill="#10b981" radius={[5, 5, 0, 0]} name="Aktywne podróże" />
                    <Bar yAxisId="left" dataKey="starty" fill="#93c5fd" radius={[5, 5, 0, 0]} name="Starty podróży" />
                    <Line yAxisId="right" type="monotone" dataKey="dni" stroke="#f59e0b" strokeWidth={3} dot={{ r: 3 }} name="Dni w podróży" />
                  </ComposedChart>
                </ResponsiveContainer>
              </ChartCard>
            )}

            {yearlyData.length > 0 && (
              <ChartCard title="Trendy roczne">
                <ResponsiveContainer width="100%" height={260}>
                  <ComposedChart data={yearlyData} margin={{ top: 8, right: 8, left: -20, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
                    <XAxis dataKey="year" tick={axisStyle} />
                    <YAxis yAxisId="left" tick={axisStyle} allowDecimals={false} />
                    <YAxis yAxisId="right" orientation="right" tick={axisStyle} allowDecimals={false} />
                    <Tooltip contentStyle={chartTooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar yAxisId="left" dataKey="aktywne" fill="#f59e0b" radius={[5, 5, 0, 0]} name="Aktywne podróże" />
                    <Bar yAxisId="left" dataKey="starty" fill="#fdba74" radius={[5, 5, 0, 0]} name="Starty podróży" />
                    <Line yAxisId="right" type="monotone" dataKey="dni" stroke="#2563eb" strokeWidth={3} dot={{ r: 3 }} name="Dni w podróży" />
                  </ComposedChart>
                </ResponsiveContainer>
              </ChartCard>
            )}

            {aircraftPieData.length > 0 && (
              <ChartCard title="Typy samolotów">
                <ResponsiveContainer width="100%" height={240}>
                  <PieChart>
                    <Pie data={aircraftPieData} cx="50%" cy="50%" outerRadius={82} dataKey="value">
                      {aircraftPieData.map((entry: { color: string }, i: number) => <Cell key={i} fill={entry.color} />)}
                    </Pie>
                    <Tooltip contentStyle={chartTooltipStyle} formatter={(v) => [`${v} lotów`, '']} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="stats-legend">
                  {aircraftPieData.map((d: { name: string; color: string }) => (
                    <span key={d.name} className="stats-legend-item">
                      <span className="stats-legend-dot" style={{ background: d.color }} />
                      {d.name}
                    </span>
                  ))}
                </div>
              </ChartCard>
            )}

            {travelExpenseData.length > 0 && (
              <ChartCard title="Najdroższe podróże">
                <ResponsiveContainer width="100%" height={280}>
                  <ComposedChart data={travelExpenseData} margin={{ top: 8, right: 12, left: -12, bottom: 64 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
                    <XAxis dataKey="name" tick={{ ...axisStyle, angle: -35, textAnchor: 'end' }} interval={0} height={72} />
                    <YAxis yAxisId="left" tick={axisStyle} />
                    <YAxis yAxisId="right" orientation="right" tick={axisStyle} />
                    <Tooltip contentStyle={chartTooltipStyle} formatter={(v, name) => [
                      name === 'Koszt' || name === 'PLN/dzień' ? formatCurrency(v as number) : v,
                      name,
                    ]} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar yAxisId="left" dataKey="koszt" fill="#ef4444" radius={[5, 5, 0, 0]} name="Koszt" />
                    <Line yAxisId="right" type="monotone" dataKey="dzien" stroke="#2563eb" strokeWidth={3} dot={{ r: 3 }} name="PLN/dzień" />
                  </ComposedChart>
                </ResponsiveContainer>
              </ChartCard>
            )}

            {activityCategoryData.length > 0 && (
              <ChartCard title="Aktywności według typu">
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={activityCategoryData} layout="vertical" margin={{ top: 8, right: 16, left: 8, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" horizontal={false} />
                    <XAxis type="number" tick={axisStyle} allowDecimals={false} />
                    <YAxis type="category" dataKey="name" tick={axisStyle} width={96} />
                    <Tooltip contentStyle={chartTooltipStyle} formatter={(v) => [`${v}`, 'Aktywności']} />
                    <Bar dataKey="liczba" fill="#06b6d4" radius={[0, 5, 5, 0]} name="Aktywności" />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
            )}

            {accommodationProviderData.length > 0 && (
              <ChartCard title="Noclegi według usługodawcy">
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={accommodationProviderData} layout="vertical" margin={{ top: 8, right: 16, left: 8, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" horizontal={false} />
                    <XAxis type="number" tick={axisStyle} allowDecimals={false} />
                    <YAxis type="category" dataKey="name" tick={axisStyle} width={96} />
                    <Tooltip contentStyle={chartTooltipStyle} formatter={(v) => [`${v}`, 'Noclegi']} />
                    <Bar dataKey="liczba" fill="#8b5cf6" radius={[0, 5, 5, 0]} name="Noclegi" />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
            )}

            {transportDistanceData.length > 0 && (
              <ChartCard title="Dystans według transportu">
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={transportDistanceData} margin={{ top: 8, right: 8, left: -12, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
                    <XAxis dataKey="name" tick={axisStyle} />
                    <YAxis tick={axisStyle} />
                    <Tooltip contentStyle={chartTooltipStyle} formatter={(v) => [formatDistance(v as number), 'Dystans']} />
                    <Bar dataKey="km" fill="#2563eb" radius={[5, 5, 0, 0]} name="Kilometry" />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
            )}

            {souvenirTypeData.length > 0 && (
              <ChartCard title="Zakupy według typu">
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={souvenirTypeData} margin={{ top: 8, right: 8, left: -20, bottom: 48 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
                    <XAxis dataKey="name" tick={{ ...axisStyle, angle: -30, textAnchor: 'end' }} interval={0} />
                    <YAxis tick={axisStyle} allowDecimals={false} />
                    <Tooltip contentStyle={chartTooltipStyle} formatter={(v) => [`${v}`, 'Zakupy']} />
                    <Bar dataKey="liczba" fill="#ec4899" radius={[5, 5, 0, 0]} name="Zakupy" />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
            )}
          </div>
        </div>
      )}

    </div>
  )
}
