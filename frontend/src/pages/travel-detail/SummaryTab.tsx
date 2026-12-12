import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import {
  BookOpen, CalendarDays, Coins, Compass, Globe2, Landmark,
  MapPin, Plus, Route, Sparkles, Users, UtensilsCrossed,
} from 'lucide-react'
import { Footprints } from '../../components/icons/vehicleIcons'
import { ClimateIcon } from '../../components/icons/WeatherIcon'
import {
  Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { travelsApi } from '../../api/travels'
import { queryKeys } from '../../config/queryKeys'
import { axisStyle, chartTooltipStyle, useChartPalette } from '../../config/chartTheme'
import { EXPENSE_CATEGORIES } from '../../config/constants'
import { formatCurrency, formatDate, formatDistance } from '../../utils/formatters'
import CountryFlag from '../../components/ui/CountryFlag'
import MarkdownText from '../../components/ui/MarkdownText'
import EmptyState from '../../components/ui/EmptyState'
import type { Travel } from '../../types'
import type { SummaryMetrics, SummaryPlace, TravelSummary } from '../../types/summary'
import { t } from '../../i18n'
import { MAIN } from '../../config/currency'

interface Props {
  travel: Travel & { summary?: TravelSummary }
  travelId: string
}

const SOURCE_LABELS: Record<string, string> = {
  accommodation: t('Noclegi'),
  flight: t('Loty'),
  car: t('Samochód'),
  transport: t('Transport'),
  activity: t('Aktywności'),
  purchase: t('Zakupy'),
}

const MODE_LABELS: Record<string, string> = {
  flight: t('Lot'), car: t('Samochód'), train: t('Pociąg'), bus: t('Autobus'), ferry: t('Prom'),
  metro: t('Metro'), tram: t('Tramwaj'), taxi: t('Taksówka'), walk: t('Pieszo'), other: t('Inne'),
}

const slug = (value: string) => `miasto-${value.toLowerCase().replace(/[^a-z0-9]+/gi, '-')}`

/** Non-empty string, list or object — the templates skip anything the model left null. */
const has = (value: unknown): boolean => {
  if (value === null || value === undefined || value === '') return false
  if (Array.isArray(value)) return value.length > 0
  return true
}

function Section({ id, icon: Icon, title, children, action }: {
  id?: string
  icon: React.ComponentType<{ size: number }>
  title: string
  children: React.ReactNode
  action?: React.ReactNode
}) {
  return (
    <section className="info-section summary-section" id={id}>
      <div className="info-section-title">
        <Icon size={16} />
        {title}
        {action && <span className="summary-section-action">{action}</span>}
      </div>
      {children}
    </section>
  )
}

function FactList({ title, items }: { title: string; items?: string[] }) {
  if (!has(items)) return null
  return (
    <div className="summary-fact-block">
      <h5>{title}</h5>
      <ul>{items!.map((item, i) => <li key={i}>{item}</li>)}</ul>
    </div>
  )
}

function Definition({ label, value }: { label: string; value?: string | null }) {
  if (!has(value)) return null
  return (
    <div className="summary-definition">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}

// ── charts ──────────────────────────────────────────────────────────────────

function CostBreakdown({ metrics }: { metrics: SummaryMetrics }) {
  const palette = useChartPalette()
  const data = metrics.cost.byCategory.map((entry, i) => ({
    name: EXPENSE_CATEGORIES[entry.category]?.label ?? entry.category,
    value: Math.round(entry.amountPln * 100) / 100,
    color: EXPENSE_CATEGORIES[entry.category]?.color ?? palette.seriesAt(i),
  }))
  if (!data.length) return null
  return (
    <ResponsiveContainer width="100%" height={230}>
      <PieChart>
        <Pie data={data} dataKey="value" cx="50%" cy="50%" outerRadius={80} paddingAngle={2} stroke={palette.surface} strokeWidth={2}>
          {data.map((entry, i) => <Cell key={i} fill={entry.color} />)}
        </Pie>
        <Tooltip contentStyle={chartTooltipStyle} formatter={(value) => [formatCurrency(value as number), t('Kwota')]} />
        <Legend formatter={(value) => <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{value}</span>} />
      </PieChart>
    </ResponsiveContainer>
  )
}

function DailyCosts({ metrics }: { metrics: SummaryMetrics }) {
  const palette = useChartPalette()
  if (metrics.daily.length < 2) return null
  const data = metrics.daily.map(day => ({ ...day, label: day.date.slice(5) }))
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid stroke="var(--border-light)" vertical={false} />
        <XAxis dataKey="label" tick={axisStyle} tickLine={false} axisLine={false} interval="preserveStartEnd" />
        <YAxis tick={axisStyle} tickLine={false} axisLine={false} width={44} />
        <Tooltip
          contentStyle={chartTooltipStyle}
          formatter={(value, name) => name === 'costPln' ? [formatCurrency(value as number), t('Koszt')] : [value, t('Wydarzeń')]}
        />
        <Bar dataKey="costPln" fill={palette.seriesAt(0)} radius={[4, 4, 0, 0]} maxBarSize={24} />
      </BarChart>
    </ResponsiveContainer>
  )
}

function IntensityStrip({ metrics }: { metrics: SummaryMetrics }) {
  const palette = useChartPalette()
  const max = Math.max(1, ...metrics.daily.map(d => d.events))
  if (!metrics.daily.length) return null
  return (
    <div className="summary-heatmap">
      {metrics.daily.map(day => (
        <div
          key={day.date}
          className="summary-heatmap-cell"
          style={{ background: day.events ? palette.scale(day.events / max) : 'var(--bg-tertiary)' }}
          title={t('{date} — {events} wydarzeń, {costPln}', { date: formatDate(day.date), events: day.events, costPln: formatCurrency(day.costPln) })}
        >
          <span>{day.date.slice(8)}</span>
        </div>
      ))}
    </div>
  )
}

function ClimateChart({ normals, actual, city }: {
  normals: NonNullable<SummaryPlaceClimate['monthlyNormals']>
  actual: NonNullable<SummaryPlaceClimate['actualDuringTrip']>
  city: string
}) {
  const palette = useChartPalette()
  const data = normals.map(entry => ({
    month: entry.monthName ?? String(entry.month),
    tempMax: entry.tempMax,
    tempMin: entry.tempMin,
    precip: entry.precipMm,
  }))
  const tripAvgMax = actual.length
    ? Math.round((actual.reduce((sum, d) => sum + (d.tempMax ?? 0), 0) / actual.length) * 10) / 10
    : null
  return (
    <div className="summary-climate-city">
      <h5>{city}</h5>
      <ResponsiveContainer width="100%" height={220}>
        <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--border-light)" vertical={false} />
          <XAxis dataKey="month" tick={axisStyle} tickLine={false} axisLine={false} />
          <YAxis tick={axisStyle} tickLine={false} axisLine={false} width={38} />
          <Tooltip contentStyle={chartTooltipStyle} />
          <Legend formatter={(value) => <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>{value}</span>} />
          <Bar dataKey="precip" name={t('Opady (mm)')} fill={palette.seriesAt(2)} radius={[4, 4, 0, 0]} maxBarSize={18} />
          <Line dataKey="tempMax" name={t('Temp. maks. (°C)')} stroke={palette.seriesAt(1)} strokeWidth={2} dot={false} />
          <Line dataKey="tempMin" name={t('Temp. min. (°C)')} stroke={palette.seriesAt(0)} strokeWidth={2} dot={false} />
        </ComposedChart>
      </ResponsiveContainer>
      {actual.length > 0 && (
        <p className="summary-climate-actual">
          {t('W dniach podróży: średnia maks.')} <strong>{tripAvgMax}°C</strong>{t(', dni z opadem:')}{' '}
          <strong>{actual.filter(d => (d.precipMm ?? 0) >= 1).length}</strong> z {actual.length}.
        </p>
      )}
    </div>
  )
}

type SummaryPlaceClimate = NonNullable<NonNullable<TravelSummary['climate']>['byCity']>[number]

// ── place card ──────────────────────────────────────────────────────────────

function PlaceCard({ place, activityIds }: { place: SummaryPlace; activityIds: Map<string, string> }) {
  return (
    <article className="summary-place" id={slug(place.city)}>
      <header className="summary-place-head">
        <h3>
          <CountryFlag country={place.country} />
          {place.city}
        </h3>
        <div className="summary-place-meta">
          {place.region && <span>{place.region}</span>}
          {!!place.nights && <span>{place.nights} {t('nocy')}</span>}
          {place.coordinates && <span>{place.coordinates[0].toFixed(3)}, {place.coordinates[1].toFixed(3)}</span>}
        </div>
      </header>

      {has(place.intro) && <p className="summary-place-intro">{place.intro}</p>}

      <div className="summary-place-prose">
        {has(place.history) && <div><h5>{t('Historia')}</h5><p>{place.history}</p></div>}
        {has(place.layout) && <div><h5>{t('Układ miasta')}</h5><p>{place.layout}</p></div>}
        {has(place.rhythm) && <div><h5>{t('Rytm miasta')}</h5><p>{place.rhythm}</p></div>}
        {has(place.gettingAround) && <div><h5>{t('Poruszanie się')}</h5><p>{place.gettingAround}</p></div>}
      </div>

      {has(place.landmarks) && (
        <div className="summary-fact-block">
          <h5>{t('Obiekty')}</h5>
          <div className="summary-landmark-grid">
            {place.landmarks!.map((landmark, i) => (
              <div key={i} className={`summary-landmark${landmark.visitedByUs ? ' visited' : ''}`}>
                <div className="summary-landmark-head">
                  <strong>{landmark.name}</strong>
                  {landmark.visitedByUs && <span className="summary-badge">{t('odwiedzone')}</span>}
                </div>
                {landmark.type && <span className="summary-landmark-type">{landmark.type}</span>}
                {landmark.whatItIs && <p>{landmark.whatItIs}</p>}
                <div className="summary-landmark-meta">
                  {landmark.builtWhen && <span>{landmark.builtWhen}</span>}
                  {landmark.visitedByUs && activityIds.has(landmark.name.toLowerCase()) && (
                    <Link to={`/travel/${activityIds.get(landmark.name.toLowerCase())}`}>{t('w wydatkach')}</Link>
                  )}
                </div>
                {landmark.whyItMatters && <p className="summary-landmark-why">{landmark.whyItMatters}</p>}
              </div>
            ))}
          </div>
        </div>
      )}

      {has(place.localFood) && (
        <div className="summary-fact-block">
          <h5>{t('Kuchnia lokalna')}</h5>
          <ul className="summary-dish-list">
            {place.localFood!.map((dish, i) => (
              <li key={i}>
                <strong>{dish.dish}</strong>
                {dish.description && <> — {dish.description}</>}
                {dish.whereFrom && <em> ({dish.whereFrom})</em>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {has(place.nearby) && (
        <div className="summary-fact-block">
          <h5>{t('W okolicy')}</h5>
          <ul>
            {place.nearby!.map((entry, i) => (
              <li key={i}>
                <strong>{entry.name}</strong>
                {entry.distanceKm != null && <> — {formatDistance(entry.distanceKm)}</>}
                {entry.whatItIs && <>: {entry.whatItIs}</>}
              </li>
            ))}
          </ul>
        </div>
      )}

      <FactList title={t('Ciekawostki')} items={place.facts} />

      {has(place.sources) && (
        <footer className="summary-place-sources">
          {t('Źródła:')} {place.sources!.map((source, i) => (
            <span key={i}>
              {i > 0 && ' · '}
              <a href={source.url} target="_blank" rel="noopener noreferrer">{source.label}</a>
            </span>
          ))}
        </footer>
      )}
    </article>
  )
}

// ── tab ─────────────────────────────────────────────────────────────────────

export default function SummaryTab({ travel, travelId }: Props) {
  const palette = useChartPalette()
  const [showTable, setShowTable] = useState(false)
  const summary = travel.summary ?? {}

  const { data: metrics, isLoading } = useQuery({
    queryKey: queryKeys.travels.summaryMetrics(travelId),
    queryFn: () => travelsApi.summaryMetrics(travelId),
  })

  /** Landmark name → expense id, so a visited landmark links to its record. */
  const activityIds = useMemo(() => {
    const map = new Map<string, string>()
    for (const activity of metrics?.activities ?? []) {
      if (activity.name && activity.id) map.set(activity.name.toLowerCase(), activity.id)
    }
    return map
  }, [metrics])

  const hasSummary = Object.keys(summary).some(key => !['generatedAt', 'generatedBy', 'editedAt'].includes(key))

  if (isLoading) {
    return <div className="info-section" style={{ height: 320, animation: 'pulse 2s infinite' }} />
  }

  const modeData = (metrics?.distance.byMode ?? []).map((entry, i) => ({
    name: MODE_LABELS[entry.mode] ?? entry.mode,
    km: entry.km,
    color: palette.seriesAt(i),
  }))

  return (
    <div className="summary-tab">
      {/* ── on screen: just the lead — the travel header lives in the top bar ── */}
      {summary.lead && <div className="summary-screen-head"><p className="summary-lead">{summary.lead}</p></div>}

      {/* ── print only: title, dates and countries head the PDF ── */}
      <header className="summary-hero">
        <div>
          <h2>{summary.headline || travel.name}</h2>
          {summary.lead && <p className="summary-lead">{summary.lead}</p>}
          <div className="summary-chips">
            <span><CalendarDays size={13} /> {formatDate(travel.startDate)} – {formatDate(travel.endDate)}</span>
            {!!metrics?.days && <span>{metrics.days} {t('dni')}</span>}
            {(travel.countries ?? []).map(country => (
              <span key={country}><CountryFlag country={country} /> {country}</span>
            ))}
            {!!metrics?.counts.cities && <span><MapPin size={13} /> {metrics.counts.cities} {t('miast')}</span>}
            {!!travel.participants?.length && <span><Users size={13} /> {travel.participants.join(', ')}</span>}
          </div>
        </div>
      </header>

      {/* ── metrics ── */}
      {metrics && (
        <div className="summary-metric-grid">
          <MetricTile icon={Coins} value={formatCurrency(metrics.cost.totalPln)} label={t('Koszt całkowity')} />
          {metrics.cost.perDayPln != null && (
            <MetricTile icon={Coins} value={formatCurrency(metrics.cost.perDayPln)} label={t('Koszt na dzień')} />
          )}
          <MetricTile icon={Route} value={formatDistance(metrics.distance.totalKm)} label={t('Przebyty dystans')} />
          <MetricTile icon={CalendarDays} value={metrics.days} label={t('Dni')} />
          <MetricTile icon={Landmark} value={metrics.counts.nights} label={t('Nocy w obiektach')} />
          <MetricTile icon={Compass} value={metrics.counts.activities} label={t('Aktywności')} />
          <MetricTile icon={Footprints} value={metrics.counts.otherTransports + metrics.counts.flights + metrics.counts.carTrips} label={t('Przejazdów')} />
          <MetricTile icon={BookOpen} value={metrics.counts.photos} label={t('Zdjęć')} />
        </div>
      )}

      {!hasSummary && (
        <EmptyState
          icon={Sparkles}
          title={t('Brak podsumowania')}
          description={t('Wygeneruj rozbudowany opis podróży i odwiedzonych miejsc w edytorze albo uzupełnij go ręcznie.')}
        />
      )}

      {/* ── route ── */}
      {has(summary.route) && (
        <Section icon={Route} title={t('Trasa')} id="trasa">
          <ol className="summary-route">
            {summary.route!.map((leg, i) => (
              <li key={i}>
                <a href={`#${slug(leg.city)}`} className="summary-route-city">
                  <CountryFlag country={leg.country} />
                  {leg.city}
                </a>
                <div className="summary-route-meta">
                  {leg.transportIn && <span>{leg.transportIn}</span>}
                  {!!leg.nights && <span>{leg.nights} {t('nocy')}</span>}
                  {leg.arrival && <span>{formatDate(leg.arrival)}</span>}
                </div>
                {has(leg.whatWasDone) && <p>{leg.whatWasDone!.join(' · ')}</p>}
              </li>
            ))}
          </ol>
        </Section>
      )}

      {/* ── narrative ── */}
      {has(summary.narrative) && (
        <Section icon={BookOpen} title={t('Przebieg podróży')} id="przebieg">
          <MarkdownText text={summary.narrative!} />
          {has(summary.phases) && (
            <div className="summary-phases">
              {summary.phases!.map((phase, i) => (
                <div key={i} className="summary-phase">
                  <strong>{phase.label}</strong>
                  <span>{[phase.dateFrom, phase.dateTo].filter(Boolean).join(' – ')}</span>
                  {phase.description && <p>{phase.description}</p>}
                </div>
              ))}
            </div>
          )}
        </Section>
      )}

      {/* ── places ── */}
      {has(summary.places) && (
        <Section icon={MapPin} title={t('Miejscowości ({x})', { x: summary.places!.length })} id="miejscowosci">
          <div className="summary-places">
            {summary.places!.map((place, i) => (
              <PlaceCard key={`${place.city}-${i}`} place={place} activityIds={activityIds} />
            ))}
          </div>
        </Section>
      )}

      {/* ── attractions ── */}
      {has(summary.attractions) && (
        <Section icon={Landmark} title={t('Odwiedzone obiekty')} id="obiekty">
          <div className="summary-attractions">
            {summary.attractions!.map((attraction, i) => (
              <details key={i} className="summary-attraction">
                <summary>
                  <Plus size={18} className="summary-attraction-toggle" />
                  <strong>{attraction.name}</strong>
                  {attraction.city && <span>{attraction.city}</span>}
                </summary>
                {attraction.whatItIs && <p>{attraction.whatItIs}</p>}
                {attraction.history && <p>{attraction.history}</p>}
                <FactList title={t('Co zobaczyć')} items={attraction.whatToSee} />
                {attraction.practical && (
                  <dl className="summary-definitions">
                    <Definition label={t('Godziny')} value={attraction.practical.opening} />
                    <Definition label={t('Bilety')} value={attraction.practical.tickets} />
                    <Definition label={t('Ile czasu')} value={attraction.practical.howLong} />
                  </dl>
                )}
                <FactList title={t('Wskazówki')} items={attraction.practical?.tips} />
                <FactList title={t('Ciekawostki')} items={attraction.facts} />
              </details>
            ))}
          </div>
        </Section>
      )}

      {/* ── climate ── */}
      {has(summary.climate?.byCity) && (
        <Section icon={ClimateIcon} title={t('Klimat i pogoda')} id="klimat">
          {summary.seasonContext && <p className="summary-note">{summary.seasonContext}</p>}
          <div className="summary-climate-grid">
            {summary.climate!.byCity!.map((entry, i) => (
              <ClimateChart
                key={i}
                city={entry.city}
                normals={entry.monthlyNormals ?? []}
                actual={entry.actualDuringTrip ?? []}
              />
            ))}
          </div>
        </Section>
      )}

      {/* ── charts ── */}
      {metrics && (
        <Section
          icon={Coins}
          title={t('Przebieg w liczbach')}
          id="liczby"
          action={
            <button type="button" className="summary-toggle" onClick={() => setShowTable(v => !v)}>
              {showTable ? t('Pokaż wykresy') : t('Pokaż tabelę')}
            </button>
          }
        >
          {showTable ? (
            <div className="tab-table-container">
              <table className="tab-table">
                <thead><tr><th>{t('Data')}</th><th style={{ textAlign: 'right' }}>{t('Koszt ({currency})', { currency: MAIN })}</th><th style={{ textAlign: 'right' }}>{t('Wydarzeń')}</th></tr></thead>
                <tbody>
                  {metrics.daily.map(day => (
                    <tr key={day.date}>
                      <td>{formatDate(day.date)}</td>
                      <td style={{ textAlign: 'right' }}>{formatCurrency(day.costPln)}</td>
                      <td style={{ textAlign: 'right' }}>{day.events}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="summary-chart-grid">
              <div>
                <h5>{t('Koszty według kategorii')}</h5>
                <CostBreakdown metrics={metrics} />
              </div>
              <div>
                <h5>{t('Koszt dzień po dniu')}</h5>
                <DailyCosts metrics={metrics} />
              </div>
              <div>
                <h5>{t('Intensywność dni')}</h5>
                <IntensityStrip metrics={metrics} />
              </div>
              <div>
                <h5>{t('Dystans według środka transportu')}</h5>
                <ul className="summary-bar-list">
                  {modeData.map(entry => {
                    const max = Math.max(...modeData.map(m => m.km), 1)
                    return (
                      <li key={entry.name}>
                        <span className="summary-bar-label">{entry.name}</span>
                        <span className="summary-bar-track">
                          <span className="summary-bar-fill" style={{ width: `${(entry.km / max) * 100}%`, background: entry.color }} />
                        </span>
                        <span className="summary-bar-value">{formatDistance(entry.km)}</span>
                      </li>
                    )
                  })}
                </ul>
                <h5 style={{ marginTop: '1rem' }}>{t('Koszty według źródła')}</h5>
                <ul className="summary-bar-list">
                  {metrics.cost.bySource.map((entry, i) => {
                    const max = Math.max(...metrics.cost.bySource.map(s => s.amountPln), 1)
                    return (
                      <li key={entry.source}>
                        <span className="summary-bar-label">{SOURCE_LABELS[entry.source] ?? entry.source}</span>
                        <span className="summary-bar-track">
                          <span className="summary-bar-fill" style={{ width: `${(entry.amountPln / max) * 100}%`, background: palette.seriesAt(i) }} />
                        </span>
                        <span className="summary-bar-value">{formatCurrency(entry.amountPln)}</span>
                      </li>
                    )
                  })}
                </ul>
              </div>
            </div>
          )}
        </Section>
      )}

      {/* ── culture ── */}
      {(has(summary.culture) || has(summary.events) || has(summary.context)) && (
        <Section icon={Globe2} title={t('Kultura i kontekst')} id="kultura">
          <div className="summary-two-col">
            <dl className="summary-definitions">
              <Definition label={t('Język')} value={summary.culture?.languageNotes} />
              <Definition label={t('Religia')} value={summary.culture?.religion} />
              <Definition label={t('Sztuka i architektura')} value={summary.culture?.artAndArchitecture} />
              <Definition label={t('Muzyka i film')} value={summary.culture?.musicAndFilm} />
              <Definition label={t('Gospodarka')} value={summary.context?.economy} />
              <Definition label={t('Życie codzienne')} value={summary.context?.dailyLife} />
              <Definition label={t('Najnowsza historia')} value={summary.context?.recentHistory} />
            </dl>
            <div>
              <FactList title={t('Etykieta')} items={summary.culture?.etiquette} />
              <FactList title={t('Zwyczaje')} items={summary.culture?.customs} />
            </div>
          </div>
          {has(summary.events) && (
            <div className="summary-events">
              {summary.events!.map((event, i) => (
                <div key={i} className={`summary-event${event.happenedDuringTrip ? ' during' : ''}`}>
                  <div className="summary-event-head">
                    <strong>{event.name}</strong>
                    {event.happenedDuringTrip && <span className="summary-badge">{t('w trakcie podróży')}</span>}
                  </div>
                  <div className="summary-event-meta">
                    {event.when && <span>{event.when}</span>}
                    {event.city && <span>{event.city}</span>}
                  </div>
                  {event.description && <p>{event.description}</p>}
                </div>
              ))}
            </div>
          )}
        </Section>
      )}

      {/* ── practical ── */}
      {(has(summary.practical) || has(summary.glossary)) && (
        <Section icon={UtensilsCrossed} title={t('Informacje praktyczne')} id="praktyczne">
          <dl className="summary-definitions summary-two-col">
            <Definition label={t('Waluta')} value={[summary.practical?.currency?.code, summary.practical?.currency?.notes].filter(Boolean).join(' — ') || null} />
            <Definition label={t('Płatności')} value={summary.practical?.payments} />
            <Definition label={t('Język')} value={summary.practical?.language} />
            <Definition label={t('Internet / SIM')} value={summary.practical?.connectivity} />
            <Definition label={t('Gniazdko')} value={[summary.practical?.power?.plug, summary.practical?.power?.voltage].filter(Boolean).join(', ') || null} />
            <Definition label={t('Godziny otwarcia')} value={summary.practical?.openingHours} />
            <Definition label={t('Napiwki')} value={summary.practical?.tipping} />
            <Definition label={t('Bezpieczeństwo')} value={summary.practical?.safetyNotes} />
            <Definition label={t('Zdrowie')} value={summary.practical?.healthNotes} />
            <Definition label={t('Strefa czasowa')} value={summary.practical?.timezone} />
            <Definition label={t('Wjazd')} value={summary.practical?.entryRules} />
          </dl>
          <FactList title={t('Transport między miastami')} items={summary.practical?.transportBetweenCities} />
          {has(summary.glossary) && (
            <div className="summary-fact-block">
              <h5>{t('Słowniczek')}</h5>
              <dl className="summary-definitions summary-two-col">
                {summary.glossary!.map((entry, i) => (
                  <div className="summary-definition" key={i}>
                    <dt>{entry.term}</dt>
                    <dd>{entry.meaning}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </Section>
      )}

      {/* ── sources ── */}
      {has(summary.sources) && (
        <Section icon={BookOpen} title={t('Źródła')} id="zrodla">
          <ul className="summary-sources">
            {summary.sources!.map((source, i) => (
              <li key={i}>
                <a href={source.url} target="_blank" rel="noopener noreferrer">{source.label}</a>
                {source.licence && <span> · {source.licence}</span>}
              </li>
            ))}
          </ul>
          {summary.generatedAt && (
            <p className="summary-note">
              {t('Wygenerowano')} {formatDate(summary.generatedAt.slice(0, 10))}
              {summary.generatedBy && ` ${t('modelem {generatedBy}', { generatedBy: summary.generatedBy })}`}
              {summary.editedAt && t(', edytowano {x}', { x: formatDate(summary.editedAt.slice(0, 10)) })}.
            </p>
          )}
        </Section>
      )}
    </div>
  )
}

function MetricTile({ icon: Icon, value, label }: { icon: typeof Coins; value: string | number; label: string }) {
  return (
    <div className="summary-metric">
      <Icon size={18} />
      <div>
        <div className="summary-metric-value">{value}</div>
        <div className="summary-metric-label">{label}</div>
      </div>
    </div>
  )
}
