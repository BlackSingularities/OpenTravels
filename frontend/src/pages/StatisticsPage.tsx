import { useQuery } from '@tanstack/react-query'
import { statisticsApi } from '../api/index'
import { queryKeys } from '../config/queryKeys'
import {
  PieChart, Pie, Cell, Tooltip, ResponsiveContainer,
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
} from 'recharts'
import { formatCurrency, formatDistance } from '../utils/formatters'
import { EXPENSE_CATEGORIES } from '../config/constants'

const GRADIENT_CYCLE = [
  'gradient-primary', 'gradient-secondary', 'gradient-tertiary',
  'gradient-quaternary', 'gradient-quinary', 'gradient-senary',
]

function StatCard({ emoji, value, label, sub, idx = 0 }: {
  emoji: string; value: string | number; label: string; sub?: string; idx?: number
}) {
  return (
    <div className={`stat-card ${GRADIENT_CYCLE[idx % 6]}`}>
      <div className="stat-emoji">{emoji}</div>
      <div className="stat-content">
        <div className="stat-value">{value}</div>
        <div className="stat-label">{label}</div>
        {sub && <div className="stat-subtext">{sub}</div>}
      </div>
    </div>
  )
}

const CHART_COLORS = [
  '#3b82f6', '#f59e0b', '#10b981', '#8b5cf6',
  '#ef4444', '#06b6d4', '#ec4899', '#84cc16',
]

const chartTooltipStyle = {
  background: 'var(--bg-tertiary)',
  border: '1px solid var(--border-color)',
  borderRadius: 8,
  fontSize: 12,
}

const axisStyle = { fontSize: 10, fill: 'var(--text-muted)' }

function ChartCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="stats-card">
      <h3 className="stats-card-title">{title}</h3>
      {children}
    </div>
  )
}

function StatsSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="stats-section">
      <h2 className="stats-section-title">{title}</h2>
      {children}
    </section>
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
  const oth = stats.otherTransport ?? {}
  const pat = stats.patterns ?? {}
  const geo = stats.geographic ?? {}
  const rec = stats.records ?? {}
  const ch = stats.charts ?? {}
  const loc = stats.locations ?? {}

  // â”€â”€ Expense pie â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const expensePieData = Object.entries((fin.byCategory ?? {}) as Record<string, number>)
    .map(([cat, val]) => ({
      name: EXPENSE_CATEGORIES[cat]?.label ?? cat,
      value: Math.round(Number(val) * 100) / 100,
      color: EXPENSE_CATEGORIES[cat]?.color ?? '#a0aec0',
    }))
    .filter(d => d.value > 0)
    .sort((a, b) => b.value - a.value)

  // â”€â”€ Aircraft pie â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const aircraftPieData = (air.topAircraft ?? []).map((a: any, i: number) => ({
    name: a.name, value: a.count, color: CHART_COLORS[i % CHART_COLORS.length],
  }))

  // â”€â”€ Country visits bar â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const countryBarData = (ch.countryVisits ?? []).map((c: any) => ({ name: c.name, wizyty: c.visits }))

  // â”€â”€ Airlines bar â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const airlinesBarData = (ch.airlineFlights ?? []).map((a: any) => ({ name: a.name, loty: a.count }))

  // â”€â”€ Transport types for chart â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const transportPieData = (() => {
    const map: Record<string, { label: string; color: string }> = {
      flight: { label: 'Lot', color: '#3b82f6' },
      car: { label: 'SamochĂłd', color: '#f59e0b' },
      train: { label: 'PociÄ…g', color: '#10b981' },
      bus: { label: 'Autobus', color: '#8b5cf6' },
      ferry: { label: 'Prom', color: '#06b6d4' },
      taxi: { label: 'TaksĂłwka', color: '#ec4899' },
      other: { label: 'Inne', color: '#718096' },
    }
    return Object.entries((tr.breakdown ?? {}) as Record<string, number>)
      .filter(([, v]) => v > 0)
      .map(([key, val], i) => ({
        name: map[key]?.label ?? key,
        value: val,
        color: map[key]?.color ?? CHART_COLORS[i % CHART_COLORS.length],
      }))
  })()

  const seasonal = pat.seasonalDistribution ?? {}
  const hasPatterns = Object.keys(seasonal).length > 0
  const hasCharts = countryBarData.length > 0 || expensePieData.length > 0 || airlinesBarData.length > 0
  const hasAdvanced = (pat.monthlyDistribution ?? []).length > 0

  return (
    <div className="page-container">

      <StatsSection title="Podsumowanie">
        <div className="global-stats stats-section-grid">
          <StatCard emoji="🌍" value={g.totalCountries ?? 0} label="Krajów" idx={0} />
          <StatCard emoji="🏙️" value={g.totalCities ?? 0} label="Miast" idx={1} />
          <StatCard emoji="🛣️" value={formatDistance(g.totalDistanceKm ?? 0)} label="Kilometrów" idx={2} />
          <StatCard emoji="📅" value={g.totalDays ?? 0} label="Dni w podróży" idx={3} />
          <StatCard emoji="💰" value={formatCurrency(fin.totalPln ?? 0)} label="Wydatków PLN" idx={4} />
          <StatCard emoji="🎁" value={g.totalSouvenirs ?? 0} label="Pamiątek" idx={5} />
        </div>
      </StatsSection>

      <StatsSection title="Transport i loty">
        <div className="global-stats stats-section-grid">
          <StatCard emoji="✈️" value={tr.totalFlights ?? 0} label="Lotów" idx={0} />
          <StatCard emoji="🛫" value={formatDistance(tr.totalFlightKm ?? 0)} label="Km w powietrzu" idx={1} />
          <StatCard emoji="⏱️" value={formatMinutes(tr.totalFlightMinutes ?? 0)} label="Czas lotów" idx={2} />
          <StatCard emoji="🚗" value={tr.totalCarRentals ?? 0} label="Wynajmów aut" idx={3} />
          {tr.totalAirports > 0 && <StatCard emoji="🛬" value={tr.totalAirports} label="Lotnisk" idx={4} />}
          {air.totalAirlines > 0 && <StatCard emoji="🛩️" value={air.totalAirlines} label="Linii lotniczych" idx={5} />}
          {tr.mostFrequentRoute && <StatCard emoji="🔁" value={tr.mostFrequentRoute.count + 'x'} label="Najcz. trasa" sub={tr.mostFrequentRoute.route} idx={0} />}
          {tr.mostUsedAirport && <StatCard emoji="⭐" value={tr.mostUsedAirport.code} label="Najcz. lotnisko" sub={`${tr.mostUsedAirport.city} (${tr.mostUsedAirport.total}x)`} idx={1} />}
          {air.longestFlight?.distance > 0 && <StatCard emoji="🌐" value={`${(air.longestFlight.distance as number).toLocaleString('pl-PL')} km`} label="Najdłuższy lot" sub={air.longestFlight.route ?? ''} idx={2} />}
          {tr.avgFlightCost > 0 && <StatCard emoji="💵" value={formatCurrency(tr.avgFlightCost)} label="PLN/lot średnio" idx={3} />}
        </div>
      </StatsSection>

      <StatsSection title="Noclegi">
        <div className="global-stats stats-section-grid">
          <StatCard emoji="🏨" value={acc.totalStays ?? 0} label="Noclegów" idx={0} />
          {acc.totalNights > 0 && <StatCard emoji="🌙" value={acc.totalNights} label="Nocy" idx={1} />}
          {acc.avgCostPerNight > 0 && <StatCard emoji="💵" value={formatCurrency(acc.avgCostPerNight)} label="PLN/noc" idx={2} />}
          {acc.topProvider && <StatCard emoji="🏢" value={acc.topProvider.count + 'x'} label="Ulubiony nocleg" sub={acc.topProvider.name} idx={3} />}
          {acc.longestStay?.nights > 0 && <StatCard emoji="📆" value={acc.longestStay.nights + ' nocy'} label="Najdłuższy pobyt" sub={acc.longestStay.city} idx={4} />}
          {acc.avgNightsPerStay > 0 && <StatCard emoji="🛏️" value={acc.avgNightsPerStay} label="Nocy/pobyt śr." idx={5} />}
        </div>
      </StatsSection>

      <StatsSection title="Pamiątki">
        <div className="global-stats stats-section-grid">
          <StatCard emoji="🎁" value={g.totalSouvenirs ?? 0} label="Pamiątek" idx={0} />
          {sov.totalCost > 0 && <StatCard emoji="💸" value={formatCurrency(sov.totalCost)} label="PLN na pamiątki" idx={1} />}
          {sov.avgCost > 0 && <StatCard emoji="🧮" value={formatCurrency(sov.avgCost)} label="PLN/pamiątkę" idx={2} />}
          {sov.topType && <StatCard emoji="🏷️" value={sov.topType.count + 'x'} label="Ulubiony typ" sub={sov.topType.name} idx={3} />}
          {sov.topCountry && <StatCard emoji="🌍" value={sov.topCountry.count + 'x'} label="Kraj pamiątek" sub={sov.topCountry.name} idx={4} />}
          {sov.topRecipient && <StatCard emoji="🎁" value={sov.topRecipient.count + 'x'} label="Ulubiony odbiorca" sub={sov.topRecipient.name} idx={5} />}
        </div>
      </StatsSection>

      <StatsSection title="Zdjęcia i atrakcje">
        <div className="global-stats stats-section-grid">
          <StatCard emoji="📷" value={pho.total ?? 0} label="Zdjęć" idx={0} />
          {pho.topCamera && <StatCard emoji="📸" value={pho.topCamera.count + 'x'} label="Aparat" sub={pho.topCamera.name} idx={1} />}
          <StatCard emoji="⭐" value={act.total ?? 0} label="Atrakcji" idx={2} />
          {act.freeCount > 0 && <StatCard emoji="🆓" value={act.freeCount} label="Atrakcji bezpł." idx={3} />}
          {act.paidCount > 0 && <StatCard emoji="🎟️" value={act.paidCount} label="Atrakcji płatnych" idx={4} />}
          {act.avgCost > 0 && <StatCard emoji="💵" value={formatCurrency(act.avgCost)} label="PLN/atrakcja śr." idx={5} />}
          {act.topSubcategory && <StatCard emoji="🏆" value={act.topSubcategory.count + 'x'} label="Ulub. kategoria" sub={act.topSubcategory.name} idx={0} />}
        </div>
      </StatsSection>

      <StatsSection title="Pozostały transport">
        <div className="global-stats stats-section-grid">
          {oth.typesCount > 0 && <StatCard emoji="🚌" value={oth.typesCount} label="Typy transportu" sub={`${oth.total} przejazdów`} idx={0} />}
          {oth.avgCost > 0 && <StatCard emoji="💵" value={formatCurrency(oth.avgCost)} label="PLN/przejazd" idx={1} />}
          {oth.topOperator && <StatCard emoji="🏢" value={oth.topOperator.count + 'x'} label="Ulub. operator" sub={oth.topOperator.name} idx={2} />}
          {oth.topType && <StatCard emoji="🚆" value={oth.topType.count + 'x'} label="Najcz. typ" sub={oth.topType.name} idx={3} />}
          {oth.totalCost > 0 && <StatCard emoji="💰" value={formatCurrency(oth.totalCost)} label="PLN na transport" idx={4} />}
        </div>
      </StatsSection>

      <StatsSection title="Geografia i rekordy">
        <div className="global-stats stats-section-grid">
          {(loc.topCountryByDays ?? geo.topCountryByDays) && (
            <StatCard
              emoji="👑"
              value={`${(loc.topCountryByDays ?? geo.topCountryByDays).days} dni`}
              label={`Dni w ${(loc.topCountryByDays ?? geo.topCountryByDays).name}`}
              sub="najcz. odwiedzany"
              idx={0}
            />
          )}
          {geo.extremes?.north && <StatCard emoji="🧭" value={`${geo.extremes.north.lat}°N`} label="Najdalej na północ" sub={geo.extremes.north.location} idx={1} />}
          {geo.extremes?.south && <StatCard emoji="🧭" value={`${Math.abs(geo.extremes.south.lat)}°S`} label="Najdalej na południe" sub={geo.extremes.south.location} idx={2} />}
          {geo.extremes?.east && <StatCard emoji="🧭" value={`${geo.extremes.east.lon}°E`} label="Najdalej na wschód" sub={geo.extremes.east.location} idx={3} />}
          {geo.extremes?.west && <StatCard emoji="🧭" value={`${Math.abs(geo.extremes.west.lon)}°W`} label="Najdalej na zachód" sub={geo.extremes.west.location} idx={4} />}
          {rec.longestTravel && <StatCard emoji="📅" value={`${rec.longestTravel.days} dni`} label="Najdłuższa podróż" sub={rec.longestTravel.name} idx={5} />}
          {rec.mostExpensiveFlight?.pricePln > 0 && <StatCard emoji="💰" value={formatCurrency(rec.mostExpensiveFlight.pricePln) + ' PLN'} label="Najdroższy lot" sub={rec.mostExpensiveFlight.route ?? ''} idx={0} />}
          {fin.avgPerDay > 0 && <StatCard emoji="📅" value={formatCurrency(fin.avgPerDay)} label="PLN za dzień" sub="średni koszt" idx={1} />}
          {fin.avgPerCountry > 0 && <StatCard emoji="🌍" value={formatCurrency(fin.avgPerCountry)} label="PLN za kraj" sub="średni koszt" idx={2} />}
          {g.avgTripDays > 0 && <StatCard emoji="🧳" value={g.avgTripDays} label="Dni/podróż" sub="średnio" idx={3} />}
        </div>
      </StatsSection>

      {/* â•â• SEASONAL DISTRIBUTION â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
      {hasPatterns && (
        <div className="stats-section">
          <div className="global-stats seasonal-stats">
            <StatCard emoji="đźŚ±" value={seasonal['Wiosna'] ?? 0} label="Wiosna" sub="podrĂłĹĽy" idx={0} />
            <StatCard emoji="â€ď¸Ź" value={seasonal['Lato'] ?? 0} label="Lato" sub="podrĂłĹĽy" idx={1} />
            <StatCard emoji="đźŤ‚" value={seasonal['JesieĹ„'] ?? 0} label="JesieĹ„" sub="podrĂłĹĽy" idx={2} />
            <StatCard emoji="âť„ď¸Ź" value={seasonal['Zima'] ?? 0} label="Zima" sub="podrĂłĹĽy" idx={3} />
          </div>
        </div>
      )}

      {/* â•â• CHARTS â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
      {hasCharts && (
        <div className="stats-section">
          <div className="charts-grid">

            {/* Countries visits */}
            {countryBarData.length > 0 && (
              <ChartCard title="đźŚŤ Kraje wedĹ‚ug liczby odwiedzin">
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={countryBarData} margin={{ top: 4, right: 8, left: -20, bottom: 40 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
                    <XAxis dataKey="name" tick={{ ...axisStyle, angle: -35, textAnchor: 'end' }} interval={0} />
                    <YAxis tick={axisStyle} allowDecimals={false} />
                    <Tooltip contentStyle={chartTooltipStyle} formatter={(v) => [`${v} wizyt`, 'Wizyty']} />
                    <Bar dataKey="wizyty" fill="#3b82f6" radius={[4, 4, 0, 0]} name="Wizyty" />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
            )}

            {/* Expenses pie */}
            {expensePieData.length > 0 && (
              <ChartCard title="đź’ł Wydatki wedĹ‚ug kategorii">
                <ResponsiveContainer width="100%" height={220}>
                  <PieChart>
                    <Pie data={expensePieData} cx="50%" cy="45%" outerRadius={80} innerRadius={30} dataKey="value">
                      {expensePieData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                    </Pie>
                    <Tooltip contentStyle={chartTooltipStyle} formatter={(v) => [formatCurrency(v as number), '']} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="stats-legend">
                  {expensePieData.map(d => (
                    <span key={d.name} className="stats-legend-item">
                      <span className="stats-legend-dot" style={{ background: d.color }} />
                      {d.name}
                    </span>
                  ))}
                </div>
              </ChartCard>
            )}

            {/* Airlines */}
            {airlinesBarData.length > 0 && (
              <ChartCard title="âśď¸Ź Linie lotnicze">
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={airlinesBarData} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" horizontal={false} />
                    <XAxis type="number" tick={axisStyle} allowDecimals={false} />
                    <YAxis type="category" dataKey="name" tick={axisStyle} width={80} />
                    <Tooltip contentStyle={chartTooltipStyle} formatter={(v) => [`${v} lotĂłw`, 'Loty']} />
                    <Bar dataKey="loty" fill="#8b5cf6" radius={[0, 4, 4, 0]} name="Loty" />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
            )}

            {/* Transport breakdown */}
            {transportPieData.length > 0 && (
              <ChartCard title="đźšŚ Dystans wedĹ‚ug typu transportu">
                <ResponsiveContainer width="100%" height={220}>
                  <PieChart>
                    <Pie data={transportPieData} cx="50%" cy="45%" outerRadius={80} dataKey="value" label={({ name, value }) => `${name}: ${value}`} labelLine={false}>
                      {transportPieData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                    </Pie>
                    <Tooltip contentStyle={chartTooltipStyle} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="stats-legend">
                  {transportPieData.map(d => (
                    <span key={d.name} className="stats-legend-item">
                      <span className="stats-legend-dot" style={{ background: d.color }} />
                      {d.name}: {d.value}Ă—
                    </span>
                  ))}
                </div>
              </ChartCard>
            )}
          </div>
        </div>
      )}

      {/* â•â• ADVANCED CHARTS â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
      {hasAdvanced && (
        <div className="stats-section">
          <div className="charts-grid">

            {/* Monthly distribution */}
            {(pat.monthlyDistribution ?? []).length > 0 && (
              <ChartCard title="đź• PodrĂłĹĽe w czasie (rozkĹ‚ad miesiÄ™czny)">
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={pat.monthlyDistribution} margin={{ top: 4, right: 8, left: -20, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
                    <XAxis dataKey="month" tick={axisStyle} />
                    <YAxis tick={axisStyle} allowDecimals={false} />
                    <Tooltip contentStyle={chartTooltipStyle} formatter={(v) => [`${v} podrĂłĹĽy`, 'PodrĂłĹĽe']} />
                    <Bar dataKey="count" fill="#10b981" radius={[4, 4, 0, 0]} name="PodrĂłĹĽe" />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
            )}

            {/* Yearly trends */}
            {(pat.yearlyDistribution ?? []).length > 0 && (
              <ChartCard title="đź“ Trendy roczne">
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={pat.yearlyDistribution} margin={{ top: 4, right: 8, left: -20, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
                    <XAxis dataKey="year" tick={axisStyle} />
                    <YAxis tick={axisStyle} allowDecimals={false} />
                    <Tooltip contentStyle={chartTooltipStyle} formatter={(v) => [`${v} podrĂłĹĽy`, 'PodrĂłĹĽe']} />
                    <Bar dataKey="count" fill="#f59e0b" radius={[4, 4, 0, 0]} name="PodrĂłĹĽe" />
                  </BarChart>
                </ResponsiveContainer>
              </ChartCard>
            )}

            {/* Aircraft types */}
            {aircraftPieData.length > 0 && (
              <ChartCard title="âśď¸Ź Typy samolotĂłw">
                <ResponsiveContainer width="100%" height={200}>
                  <PieChart>
                    <Pie data={aircraftPieData} cx="50%" cy="45%" outerRadius={75} dataKey="value">
                      {aircraftPieData.map((entry: { color: string }, i: number) => <Cell key={i} fill={entry.color} />)}
                    </Pie>
                    <Tooltip contentStyle={chartTooltipStyle} formatter={(v) => [`${v} lotĂłw`, '']} />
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

            {/* Expense categories detailed */}
            {expensePieData.length > 0 && (
              <ChartCard title="đź’° Kategorie wydatkĂłw (szczegĂłĹ‚owo)">
                <div className="breakdown-list" style={{ maxHeight: 200, overflowY: 'auto' }}>
                  {expensePieData.map(d => {
                    const total = expensePieData.reduce((s, x) => s + x.value, 0)
                    const pct = total > 0 ? (d.value / total * 100) : 0
                    return (
                      <div key={d.name} className="breakdown-item">
                        <div className="breakdown-row">
                          <span style={{ width: 12, height: 12, borderRadius: '50%', background: d.color, display: 'inline-block', flexShrink: 0 }} />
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
              </ChartCard>
            )}
          </div>
        </div>
      )}

      {/* â•â• AIRPORTS RANKING â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
      {(tr.topAirports ?? []).length > 0 && (
        <div className="stats-section">
          <h2 className="stats-section-title">âśď¸Ź Lotniska</h2>
          <div className="stats-card">
            <h3 className="stats-card-title">NajczÄ™Ĺ›ciej odwiedzane</h3>
            <div className="airport-ranking">
              {tr.topAirports.slice(0, 10).map((a: any, i: number) => (
                <div key={a.code} className="airport-row">
                  <span className="airport-rank">{i + 1}</span>
                  <div className="airport-bar-wrap">
                    <div className="airport-bar-fill" style={{ width: `${(a.visits / tr.topAirports[0].visits) * 100}%` }} />
                  </div>
                  <span className="airport-code">{a.code}</span>
                  <span className="airport-visits">{a.visits}Ă—</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* â•â• COUNTRIES â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
      {Object.keys(loc.continents ?? {}).length > 0 && (
        <div className="stats-section">
          <h2 className="stats-section-title">đźŚŤ Kraje wedĹ‚ug kontynentĂłw</h2>
          <div className="stats-card">
            <div className="continent-list">
              {Object.entries((loc.continents ?? {}) as Record<string, string[]>).map(([cont, countries]) => (
                <div key={cont} className="continent-row">
                  <div className="continent-header">
                    <span className="continent-name">{cont}</span>
                    <span className="continent-count">{countries.length} {countries.length === 1 ? 'kraj' : 'krajĂłw'}</span>
                  </div>
                  <div className="continent-chips">
                    {countries.map(c => <span key={c} className="continent-chip">{c}</span>)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

    </div>
  )
}
