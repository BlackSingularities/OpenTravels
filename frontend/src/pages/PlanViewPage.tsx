import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle, Backpack, Clock, Compass, Globe2, Loader2, MapPin, Printer,
  RefreshCw, Route, ShieldCheck, Sparkles, UtensilsCrossed, Wallet, Wand2,
} from 'lucide-react'
import { ClimateIcon } from '../components/icons/WeatherIcon'
import {
  Bar, CartesianGrid, Cell, ComposedChart, Legend, Line, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { plannerApi } from '../api/planner'
import { queryKeys } from '../config/queryKeys'
import { axisStyle, chartTooltipStyle, useChartPalette } from '../config/chartTheme'
import { formatCurrency, formatDate, formatDistance } from '../utils/formatters'
import CountryFlag from '../components/ui/CountryFlag'
import MarkdownText from '../components/ui/MarkdownText'
import OperationAlert from '../components/ui/OperationAlert'
import PlanConvertModal from '../components/planner/PlanConvertModal'
import type { PlanDay, PlanSection, TravelPlan } from '../types/planner'
import { t } from '../i18n'
import { MAIN } from '../config/currency'

const SECTION_NAV: Array<{ id: string; label: string }> = [
  { id: 'przeglad', label: t('Przegląd') },
  { id: 'plan-dni', label: t('Plan dnia po dniu') },
  { id: 'budzet', label: t('Budżet') },
  { id: 'klimat', label: t('Klimat') },
  { id: 'noclegi', label: t('Noclegi') },
  { id: 'transport', label: t('Transport') },
  { id: 'jedzenie', label: t('Jedzenie') },
  { id: 'praktyczne', label: t('Praktyczne') },
  { id: 'kultura', label: t('Kultura') },
  { id: 'pakowanie', label: t('Pakowanie') },
  { id: 'ryzyka', label: t('Ryzyka i warianty') },
  { id: 'checklista', label: t('Checklista') },
  { id: 'zrodla', label: t('Źródła') },
]

const has = (value: unknown): boolean => {
  if (value === null || value === undefined || value === '') return false
  if (Array.isArray(value)) return value.length > 0
  return true
}

/** AI output is persisted JSON and older plans may contain a scalar/object where
 * the schema expects an array. Keep the detail page usable instead of letting a
 * single malformed optional field crash the entire React tree. */
function asArray<T>(value: T[] | null | undefined): T[] {
  return Array.isArray(value) ? value.filter((item): item is T => item != null) : []
}

function Section({ id, icon: Icon, title, children, onRegenerate, regenerating }: {
  id: string
  icon: React.ComponentType<{ size: number }>
  title: string
  children: React.ReactNode
  onRegenerate?: () => void
  regenerating?: boolean
}) {
  return (
    <section className="info-section plan-section" id={id}>
      <div className="info-section-title">
        <Icon size={16} />
        {title}
        {onRegenerate && (
          <button type="button" className="plan-regen" onClick={onRegenerate} disabled={regenerating}>
            {regenerating ? <Loader2 size={12} className="spin-icon" /> : <RefreshCw size={12} />}
            {t('Regeneruj')}
          </button>
        )}
      </div>
      {children}
    </section>
  )
}

function Bullets({ title, items }: { title?: string; items?: string[] }) {
  const safeItems = asArray(items)
  if (safeItems.length === 0) return null
  return (
    <div className="plan-bullets">
      {title && <h5>{title}</h5>}
      <ul>{safeItems.map((item, i) => <li key={i}>{item}</li>)}</ul>
    </div>
  )
}

function Definition({ label, value }: { label: string; value?: string | null }) {
  if (!has(value)) return null
  return <div className="summary-definition"><dt>{label}</dt><dd>{value}</dd></div>
}

function DayCard({ day, currency }: { day: PlanDay; currency: string }) {
  const blocks = asArray(day.blocks)
  const meals = asArray(day.meals)
  const transportLegs = asArray(day.transportLegs)
  const intensity = Math.min(5, Math.max(0, Number(day.intensity) || 0))
  const dayCost = blocks.reduce((sum, block) => sum + (Number(block.costEstimate) || 0), 0)
  return (
    <details className="plan-day" open={day.day <= 2}>
      <summary>
        <span className="plan-day-number">{day.day}</span>
        <span className="plan-day-head">
          <strong>{day.theme || day.city || t('Dzień {day}', { day: day.day })}</strong>
          <span className="plan-day-meta">
            {day.date && <span>{formatDate(day.date)}</span>}
            {day.city && <span><MapPin size={11} /> {day.city}</span>}
            {intensity > 0 && <span className="plan-intensity" title={t('Intensywność {intensity}/5', { intensity })}>
              {'●'.repeat(intensity)}<span className="dim">{'●'.repeat(5 - intensity)}</span>
            </span>}
            {dayCost > 0 && <span>{formatCurrency(dayCost, currency)}</span>}
            {day.walkingKmEstimate != null && <span>{formatDistance(day.walkingKmEstimate)} {t('pieszo')}</span>}
          </span>
        </span>
      </summary>

      <div className="plan-day-body">
        {blocks.length > 0 && (
          <ol className="plan-blocks">
            {blocks.map((block, i) => (
              <li key={i} className="plan-block">
                <div className="plan-block-time">
                  {block.time || block.partOfDay || '—'}
                  {block.durationMin != null && <span><Clock size={10} /> {block.durationMin} min</span>}
                </div>
                <div className="plan-block-body">
                  <div className="plan-block-head">
                    <strong>{block.name}</strong>
                    {block.type && <span className="plan-block-type">{block.type}</span>}
                    {block.bookingNeeded && <span className="plan-badge">{t('rezerwacja')}</span>}
                  </div>
                  {block.description && <p>{block.description}</p>}
                  {block.tip && <p className="plan-block-tip">{block.tip}</p>}
                  {block.costEstimate != null && (
                    <span className="plan-block-cost">{formatCurrency(block.costEstimate, block.currency ?? currency)}</span>
                  )}
                </div>
              </li>
            ))}
          </ol>
        )}

        <div className="plan-day-extras">
          {meals.length > 0 && (
            <div className="plan-bullets">
              <h5>{t('Jedzenie')}</h5>
              <ul>
                {meals.map((meal, i) => (
                  <li key={i}>
                    <strong>{meal.type}</strong>: {meal.suggestion}
                    {meal.cuisine && <> · {meal.cuisine}</>}
                    {meal.priceBand && <> · {meal.priceBand}</>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {transportLegs.length > 0 && (
            <div className="plan-bullets">
              <h5>{t('Przejazdy')}</h5>
              <ul>
                {transportLegs.map((leg, i) => (
                  <li key={i}>
                    {leg.from} → {leg.to} · {leg.mode}
                    {leg.durationMin != null && <> · {leg.durationMin} min</>}
                    {leg.costEstimate != null && <> · {formatCurrency(leg.costEstimate, currency)}</>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {day.accommodationSuggestion && (
            <div className="plan-bullets"><h5>{t('Nocleg')}</h5><p>{day.accommodationSuggestion}</p></div>
          )}
          {day.backupPlan && (
            <div className="plan-bullets"><h5>{t('Plan awaryjny')}</h5><p>{day.backupPlan}</p></div>
          )}
        </div>
      </div>
    </details>
  )
}

export default function PlanViewPage() {
  const { planId } = useParams<{ planId: string }>()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const palette = useChartPalette()
  const [regenerating, setRegenerating] = useState<PlanSection | null>(null)
  const [converting, setConverting] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const { data: plan, isLoading } = useQuery({
    queryKey: queryKeys.planner.plan(planId!),
    queryFn: () => plannerApi.get(planId!),
    enabled: !!planId,
  })

  const regenerate = useMutation({
    mutationFn: (section: PlanSection) => plannerApi.regenerate(planId!, section),
    onMutate: section => setRegenerating(section),
    onSuccess: updated => qc.setQueryData(queryKeys.planner.plan(planId!), updated),
    onError: (err: any) => setError(err?.response?.data?.detail || t('Nie udało się zregenerować sekcji.')),
    onSettled: () => setRegenerating(null),
  })

  /** Checklist ticks are part of the plan, so they persist. */
  const toggleChecklistItem = useMutation({
    mutationFn: async ({ groupIndex, itemIndex }: { groupIndex: number; itemIndex: number }) => {
      const checklist = asArray(plan?.checklist).map((group, gi) => gi !== groupIndex ? group : {
        ...group,
        items: asArray(group.items).map((item, ii) => ii !== itemIndex ? item : { ...item, done: !item.done }),
      })
      await plannerApi.update(planId!, { checklist })
      return checklist
    },
    onSuccess: checklist => qc.setQueryData(queryKeys.planner.plan(planId!), (prev?: TravelPlan) =>
      prev ? { ...prev, checklist } : prev),
  })

  const budgetData = useMemo(
    () => asArray(plan?.budget?.breakdown).map((entry, i) => ({
      name: entry.category,
      value: Math.round(entry.amountPln),
      color: palette.seriesAt(i),
    })),
    [plan, palette],
  )

  const climateData = useMemo(
    () => asArray(plan?.climate?.monthlyNormals).map(entry => ({
      month: entry.monthName ?? String(entry.month),
      tempMax: entry.tempMax,
      tempMin: entry.tempMin,
      precip: entry.precipMm,
    })),
    [plan],
  )

  if (isLoading) return <PlanViewLoading />
  if (!plan) {
    return (
      <div className="info-section">
        <p>{t('Nie znaleziono planu.')}</p>
        <Link to="/planner" className="btn-secondary">{t('Wróć do generatora')}</Link>
      </div>
    )
  }

  const meta = plan.meta ?? {}
  const currency = meta.currency || MAIN
  const itinerary = asArray(plan.itinerary)
  const dayCostData = itinerary.map(day => ({
    label: `D${day.day}`,
    cost: asArray(day.blocks).reduce((sum, block) => sum + (Number(block.costEstimate) || 0), 0),
    intensity: day.intensity ?? 0,
  }))

  return (
    <div className="page-container plan-view">
      <header className="plan-hero">
        <div>
          <div className="plan-hero-eyebrow">
            <Wand2 size={13} /> {t('Plan wygenerowany')}
            {meta.generatedAt && <> · {formatDate(String(meta.generatedAt).slice(0, 10))}</>}
          </div>
          <h1>{meta.title || t('Plan podróży')}</h1>
          <div className="summary-chips">
            {meta.destination?.country && <span><CountryFlag country={meta.destination.country} /> {meta.destination.country}</span>}
            {!!meta.days && <span>{meta.days} {t('dni')}</span>}
            {meta.startDate && <span>{formatDate(meta.startDate)}{meta.endDate && ` – ${formatDate(meta.endDate)}`}</span>}
            {!!meta.travelers && <span>{meta.travelers} {t('os.')}</span>}
            {meta.pace && <span>{t('tempo:')} {meta.pace}</span>}
            {meta.budgetBand && <span>{meta.budgetBand}</span>}
            {asArray(meta.destination?.cities).map(city => <span key={city}><MapPin size={12} /> {city}</span>)}
          </div>
        </div>
        <div className="plan-hero-actions">
          <button type="button" className="btn-primary" onClick={() => setConverting(true)}>
            <Compass size={15} /> {t('Utwórz podróż z planu')}
          </button>
          <button type="button" className="btn-secondary" onClick={() => window.print()}>
            <Printer size={14} /> {t('Drukuj / PDF')}
          </button>
        </div>
      </header>

      {plan.convertedTravelId && (
        <OperationAlert
          tone="info"
          message={t('Z tego planu utworzono już podróż.')}
          onClose={undefined}
        />
      )}
      {error && <OperationAlert tone="danger" message={error} onClose={() => setError(null)} />}
      {message && <OperationAlert tone="success" message={message} onClose={() => setMessage(null)} />}

      <nav className="plan-toc">
        {SECTION_NAV.map(entry => <a key={entry.id} href={`#${entry.id}`}>{entry.label}</a>)}
      </nav>

      {/* ── overview ── */}
      <Section id="przeglad" icon={Sparkles} title={t('Przegląd')} onRegenerate={() => regenerate.mutate('overview')} regenerating={regenerating === 'overview'}>
        {plan.overview?.pitch && <MarkdownText text={plan.overview.pitch} />}
        {asArray(plan.overview?.atAGlance).length > 0 && (
          <div className="plan-glance">
            {asArray(plan.overview?.atAGlance).map((entry, i) => (
              <div key={i}><span>{entry.label}</span><strong>{entry.value}</strong></div>
            ))}
          </div>
        )}
        {asArray(plan.overview?.whyItFitsYou).length > 0 && (
          <div className="plan-fit">
            <h5>{t('Dlaczego pasuje do Ciebie')}</h5>
            <ul>{asArray(plan.overview?.whyItFitsYou).map((item, i) => <li key={i}>{item}</li>)}</ul>
          </div>
        )}
        <dl className="summary-definitions summary-two-col">
          <Definition label={t('Najlepszy czas na wyjazd')} value={plan.overview?.bestTimeToGo} />
          <Definition label={t('Twoje daty')} value={plan.overview?.ourDatesVerdict} />
          <Definition label={t('Dopasowanie do stylu')} value={meta.styleMatchNotes} />
        </dl>
      </Section>

      {/* ── itinerary ── */}
      {itinerary.length > 0 && (
        <Section id="plan-dni" icon={Route} title={t('Plan dnia po dniu ({itinerary})', { itinerary: itinerary.length })} onRegenerate={() => regenerate.mutate('itinerary')} regenerating={regenerating === 'itinerary'}>
          <div className="plan-days">
            {itinerary.map((day, i) => <DayCard key={day.day ?? i} day={day} currency={currency} />)}
          </div>
        </Section>
      )}

      {/* ── budget ── */}
      {has(plan.budget) && (
        <Section id="budzet" icon={Wallet} title={t('Budżet')} onRegenerate={() => regenerate.mutate('budget')} regenerating={regenerating === 'budget'}>
          <div className="plan-budget-head">
            {plan.budget!.estimatedTotalPln != null && (
              <div><span>{t('Szacowany koszt')}</span><strong>{formatCurrency(plan.budget!.estimatedTotalPln)}</strong></div>
            )}
            {plan.budget!.perDayPln != null && (
              <div><span>{t('Na dzień')}</span><strong>{formatCurrency(plan.budget!.perDayPln)}</strong></div>
            )}
          </div>
          {plan.budget!.comparedToYourAverage && <p className="summary-note">{plan.budget!.comparedToYourAverage}</p>}

          <div className="summary-chart-grid">
            {budgetData.length > 0 && (
              <div>
                <h5>{t('Rozkład kosztów')}</h5>
                <ResponsiveContainer width="100%" height={220}>
                  <PieChart>
                    <Pie data={budgetData} dataKey="value" cx="50%" cy="50%" outerRadius={78} paddingAngle={2} stroke={palette.surface} strokeWidth={2}>
                      {budgetData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                    </Pie>
                    <Tooltip contentStyle={chartTooltipStyle} formatter={(value) => [formatCurrency(value as number), t('Szacunek')]} />
                    <Legend formatter={(value) => <span style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>{value}</span>} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
            {dayCostData.some(d => d.cost > 0) && (
              <div>
                <h5>{t('Szacowany koszt dnia')}</h5>
                <ResponsiveContainer width="100%" height={220}>
                  <ComposedChart data={dayCostData} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                    <CartesianGrid stroke="var(--border-light)" vertical={false} />
                    <XAxis dataKey="label" tick={axisStyle} tickLine={false} axisLine={false} />
                    <YAxis tick={axisStyle} tickLine={false} axisLine={false} width={40} />
                    <Tooltip contentStyle={chartTooltipStyle} formatter={(value) => [formatCurrency(value as number), t('Koszt')]} />
                    <Bar dataKey="cost" fill={palette.seriesAt(0)} radius={[4, 4, 0, 0]} maxBarSize={22} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {asArray(plan.budget!.breakdown).length > 0 && (
            <div className="tab-table-container">
              <table className="tab-table">
                <thead><tr><th>{t('Kategoria')}</th><th style={{ textAlign: 'right' }}>{MAIN}</th><th>{t('Uwagi')}</th></tr></thead>
                <tbody>
                  {asArray(plan.budget!.breakdown).map((entry, i) => (
                    <tr key={i}>
                      <td>{entry.category}</td>
                      <td style={{ textAlign: 'right' }}>{formatCurrency(entry.amountPln)}</td>
                      <td style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>{entry.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="summary-two-col">
            <Bullets title={t('Jak zaoszczędzić')} items={plan.budget!.savingTips} />
            <Bullets title={t('Warte dopłaty')} items={plan.budget!.splurgeWorthIt} />
          </div>
        </Section>
      )}

      {/* ── climate ── */}
      {(climateData.length > 0 || has(plan.climate?.whatToExpect)) && (
        <Section id="klimat" icon={ClimateIcon} title={t('Klimat i pogoda')}>
          {plan.climate?.whatToExpect && <p className="summary-note">{plan.climate.whatToExpect}</p>}
          {climateData.length > 0 && (
            <ResponsiveContainer width="100%" height={240}>
              <ComposedChart data={climateData} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid stroke="var(--border-light)" vertical={false} />
                <XAxis dataKey="month" tick={axisStyle} tickLine={false} axisLine={false} />
                <YAxis tick={axisStyle} tickLine={false} axisLine={false} width={38} />
                <Tooltip contentStyle={chartTooltipStyle} />
                <Legend formatter={(value) => <span style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>{value}</span>} />
                <Bar dataKey="precip" name={t('Opady (mm)')} fill={palette.seriesAt(2)} radius={[4, 4, 0, 0]} maxBarSize={18} />
                <Line dataKey="tempMax" name={t('Temp. maks. (°C)')} stroke={palette.seriesAt(1)} strokeWidth={2} dot={false} />
                <Line dataKey="tempMin" name={t('Temp. min. (°C)')} stroke={palette.seriesAt(0)} strokeWidth={2} dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          )}
          {asArray(plan.climate?.forecast).length > 0 && (
            <div className="plan-forecast">
              {asArray(plan.climate?.forecast).map((day, i) => (
                <div key={day.date ?? i}>
                  <span>{day.date ? String(day.date).slice(5) : '—'}</span>
                  <strong>{day.tempMax != null ? `${Math.round(day.tempMax)}°` : '—'}</strong>
                  <small>{day.tempMin != null ? `${Math.round(day.tempMin)}°` : ''}</small>
                  {(day.precipMm ?? 0) >= 1 && <em>{day.precipMm} {t('mm')}</em>}
                </div>
              ))}
            </div>
          )}
          <Bullets title={t('Co zabrać na taką pogodę')} items={plan.climate?.clothing} />
        </Section>
      )}

      {/* ── accommodation ── */}
      {asArray(plan.accommodationOptions).length > 0 && (
        <Section id="noclegi" icon={MapPin} title={t('Gdzie się zatrzymać')} onRegenerate={() => regenerate.mutate('accommodation')} regenerating={regenerating === 'accommodation'}>
          <div className="plan-card-grid">
            {asArray(plan.accommodationOptions).map((option, i) => (
              <article key={i} className="plan-card">
                <h4>{option.area}</h4>
                <div className="plan-card-meta">
                  {option.type && <span>{option.type}</span>}
                  {option.priceBand && <span>{option.priceBand}</span>}
                </div>
                {option.whyThisArea && <p>{option.whyThisArea}</p>}
                <div className="summary-two-col">
                  <Bullets title={t('Plusy')} items={option.pros} />
                  <Bullets title={t('Minusy')} items={option.cons} />
                </div>
              </article>
            ))}
          </div>
        </Section>
      )}

      {/* ── transport ── */}
      {has(plan.transport) && (
        <Section id="transport" icon={Route} title={t('Transport')} onRegenerate={() => regenerate.mutate('transport')} regenerating={regenerating === 'transport'}>
          {asArray(plan.transport!.gettingThere).length > 0 && (
            <>
              <h5>{t('Jak dojechać')}</h5>
              <div className="plan-card-grid">
                {asArray(plan.transport!.gettingThere).map((entry, i) => (
                  <article key={i} className="plan-card">
                    <h4>{entry.mode}</h4>
                    <div className="plan-card-meta">
                      {(entry.from || entry.to) && <span>{entry.from} → {entry.to}</span>}
                      {entry.durationMin != null && <span>{Math.round(entry.durationMin / 60)} h</span>}
                      {entry.priceBand && <span>{entry.priceBand}</span>}
                    </div>
                    {entry.notes && <p>{entry.notes}</p>}
                  </article>
                ))}
              </div>
            </>
          )}
          {asArray(plan.transport!.gettingAround).length > 0 && (
            <>
              <h5>{t('Na miejscu')}</h5>
              <div className="plan-card-grid">
                {asArray(plan.transport!.gettingAround).map((entry, i) => (
                  <article key={i} className="plan-card">
                    <h4>{entry.mode}</h4>
                    <div className="plan-card-meta">
                      {entry.cost && <span>{entry.cost}</span>}
                      {entry.passes && <span>{entry.passes}</span>}
                    </div>
                    {entry.tips && <p>{entry.tips}</p>}
                  </article>
                ))}
              </div>
            </>
          )}
        </Section>
      )}

      {/* ── food ── */}
      {has(plan.food) && (
        <Section id="jedzenie" icon={UtensilsCrossed} title={t('Jedzenie')} onRegenerate={() => regenerate.mutate('food')} regenerating={regenerating === 'food'}>
          {asArray(plan.food!.mustTry).length > 0 && (
            <ul className="summary-dish-list">
              {asArray(plan.food!.mustTry).map((dish, i) => (
                <li key={i}>
                  <strong>{dish.dish}</strong>
                  {dish.description && <> — {dish.description}</>}
                  {dish.whereTypically && <em> ({dish.whereTypically})</em>}
                  {dish.priceBand && <> · {dish.priceBand}</>}
                </li>
              ))}
            </ul>
          )}
          <div className="summary-two-col">
            <Bullets title={t('Napoje')} items={plan.food!.drinks} />
            <Bullets title={t('Przy stole')} items={plan.food!.etiquette} />
          </div>
          {plan.food!.dietaryNotes && <p className="summary-note">{plan.food!.dietaryNotes}</p>}
        </Section>
      )}

      {/* ── practical ── */}
      {has(plan.practical) && (
        <Section id="praktyczne" icon={ShieldCheck} title={t('Informacje praktyczne')} onRegenerate={() => regenerate.mutate('practical')} regenerating={regenerating === 'practical'}>
          <dl className="summary-definitions summary-two-col">
            <Definition label={t('Wiza')} value={plan.practical!.visa} />
            <Definition label={t('Wjazd')} value={plan.practical!.entryRequirements} />
            <Definition label={t('Waluta')} value={[plan.practical!.currency?.code, plan.practical!.currency?.cashVsCard].filter(Boolean).join(' — ') || null} />
            <Definition label={t('Internet / SIM')} value={plan.practical!.connectivity} />
            <Definition label={t('Gniazdko')} value={[plan.practical!.power?.plug, plan.practical!.power?.voltage].filter(Boolean).join(', ') || null} />
            <Definition label={t('Napiwki')} value={plan.practical!.tipping} />
            <Definition label={t('Strefa czasowa')} value={plan.practical!.timezone} />
            <Definition label={t('Godziny otwarcia')} value={plan.practical!.businessHours} />
            <Definition label={t('Bezpieczeństwo')} value={plan.practical!.safety?.level} />
            <Definition label={t('Woda')} value={plan.practical!.health?.water} />
            <Definition label={t('Apteki')} value={plan.practical!.health?.pharmacy} />
          </dl>
          <div className="summary-two-col">
            <Bullets title={t('Uważaj na')} items={plan.practical!.safety?.watchOutFor} />
            <Bullets title={t('Numery alarmowe')} items={plan.practical!.safety?.emergencyNumbers} />
            <Bullets title={t('Szczepienia')} items={plan.practical!.health?.vaccines} />
            <Bullets title={t('Święta i dni wolne')} items={plan.practical!.publicHolidays} />
          </div>
          {asArray(plan.practical!.phrases).length > 0 && (
            <div className="plan-phrases">
              <h5>{t('Zwroty')}</h5>
              <table className="tab-table">
                <thead><tr><th>{t('Po polsku')}</th><th>{t('Lokalnie')}</th><th>{t('Wymowa')}</th></tr></thead>
                <tbody>
                  {asArray(plan.practical!.phrases).map((phrase, i) => (
                    <tr key={i}>
                      <td>{phrase.pl}</td>
                      <td style={{ fontWeight: 600 }}>{phrase.local}</td>
                      <td style={{ color: 'var(--text-muted)' }}>{phrase.pronunciation}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>
      )}

      {/* ── culture ── */}
      {has(plan.culture) && (
        <Section id="kultura" icon={Globe2} title={t('Kultura')} onRegenerate={() => regenerate.mutate('culture')} regenerating={regenerating === 'culture'}>
          <div className="summary-two-col">
            <Bullets title={t('Etykieta')} items={plan.culture!.etiquette} />
            <Bullets title={t('Czego nie robić')} items={plan.culture!.taboos} />
          </div>
          <dl className="summary-definitions summary-two-col">
            <Definition label={t('Ubiór')} value={plan.culture!.dressCode} />
            <Definition label={t('Powitania')} value={plan.culture!.greetings} />
          </dl>
          {asArray(plan.culture!.festivals).length > 0 && (
            <div className="summary-events">
              {asArray(plan.culture!.festivals).map((festival, i) => (
                <div key={i} className="summary-event">
                  <div className="summary-event-head"><strong>{festival.name}</strong></div>
                  <div className="summary-event-meta"><span>{festival.date}</span></div>
                  <p>{festival.description}</p>
                </div>
              ))}
            </div>
          )}
        </Section>
      )}

      {/* ── packing ── */}
      {has(plan.packing) && (
        <Section id="pakowanie" icon={Backpack} title={t('Pakowanie')} onRegenerate={() => regenerate.mutate('packing')} regenerating={regenerating === 'packing'}>
          <div className="summary-two-col">
            <Bullets title={t('Niezbędnik')} items={plan.packing!.essentials} />
            <Bullets title={t('Pod tę pogodę')} items={plan.packing!.climateSpecific} />
            <Bullets title={t('Dokumenty')} items={plan.packing!.documents} />
            <Bullets title={t('Elektronika')} items={plan.packing!.gadgets} />
          </div>
        </Section>
      )}

      {/* ── risks & alternatives ── */}
      {(has(plan.risks) || has(plan.alternatives)) && (
        <Section id="ryzyka" icon={AlertTriangle} title={t('Ryzyka i warianty')} onRegenerate={() => regenerate.mutate('alternatives')} regenerating={regenerating === 'alternatives'}>
          {asArray(plan.risks).length > 0 && (
            <div className="tab-table-container">
              <table className="tab-table">
                <thead><tr><th>{t('Ryzyko')}</th><th>{t('Prawdopodobieństwo')}</th><th>{t('Jak ograniczyć')}</th></tr></thead>
                <tbody>
                  {asArray(plan.risks).map((risk, i) => (
                    <tr key={i}>
                      <td>{risk.risk}</td>
                      <td>{risk.likelihood}</td>
                      <td style={{ color: 'var(--text-secondary)' }}>{risk.mitigation}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="summary-two-col">
            <Bullets title={t('Gdy pada')} items={plan.alternatives?.ifRainy} />
            <Bullets title={t('Gdy masz mniej czasu')} items={plan.alternatives?.ifShorter} />
            <Bullets title={t('Gdy masz więcej czasu')} items={plan.alternatives?.ifLonger} />
          </div>
          {asArray(plan.alternatives?.nearbyDayTrips).length > 0 && (
            <div className="plan-card-grid">
              {asArray(plan.alternatives?.nearbyDayTrips).map((trip, i) => (
                <article key={i} className="plan-card">
                  <h4>{trip.name}</h4>
                  <div className="plan-card-meta">
                    {trip.distanceKm != null && <span>{formatDistance(trip.distanceKm)}</span>}
                    {trip.durationMin != null && <span>{trip.durationMin} min</span>}
                  </div>
                  {trip.why && <p>{trip.why}</p>}
                </article>
              ))}
            </div>
          )}
        </Section>
      )}

      {/* ── checklist ── */}
      {asArray(plan.checklist).length > 0 && (
        <Section id="checklista" icon={Clock} title={t('Checklista przygotowań')}>
          <div className="plan-checklist">
            {asArray(plan.checklist).map((group, groupIndex) => (
              <div key={groupIndex} className="plan-checklist-group">
                <h5>{group.when}</h5>
                {asArray(group.items).map((item, itemIndex) => (
                  <label key={itemIndex} className={item.done ? 'done' : ''}>
                    <input
                      type="checkbox"
                      checked={!!item.done}
                      onChange={() => toggleChecklistItem.mutate({ groupIndex, itemIndex })}
                    />
                    <span>{item.text}</span>
                  </label>
                ))}
              </div>
            ))}
          </div>
        </Section>
      )}

      {/* ── sources ── */}
      {asArray(plan.sources).length > 0 && (
        <Section id="zrodla" icon={Globe2} title={t('Źródła')}>
          <ul className="summary-sources">
            {asArray(plan.sources).map((source, i) => (
              <li key={i}>
                <a href={source.url} target="_blank" rel="noopener noreferrer">{source.label}</a>
                {source.licence && <span> · {source.licence}</span>}
              </li>
            ))}
          </ul>
          {(plan.sustainability || plan.accessibility) && (
            <dl className="summary-definitions summary-two-col">
              <Definition label={t('Zrównoważona podróż')} value={plan.sustainability} />
              <Definition label={t('Dostępność')} value={plan.accessibility} />
            </dl>
          )}
        </Section>
      )}

      {converting && (
        <PlanConvertModal
          plan={plan}
          onClose={() => setConverting(false)}
          onConverted={result => {
            setConverting(false)
            qc.invalidateQueries()
            setMessage(t('Utworzono podróż z {created} elementami.', { created: result.created.length }))
            navigate(`/travel/${result.travelId}`)
          }}
        />
      )}
    </div>
  )
}

function PlanViewLoading() {
  return (
    <div className="page-container plan-view plan-view-loading" role="status" aria-live="polite">
      <header className="plan-hero planner-skeleton-card">
        <div className="planner-skeleton-lines">
          <div className="planner-loading-label"><Loader2 size={15} className="spin-icon" /> {t('Wczytywanie planu podróży…')}</div>
          <span className="planner-skeleton-line hero" />
          <span className="planner-skeleton-line medium" />
        </div>
        <span className="planner-skeleton-button" aria-hidden="true" />
      </header>
      <div className="plan-toc planner-skeleton-card" aria-hidden="true">
        {Array.from({ length: 6 }).map((_, i) => <span key={i} className="planner-skeleton-pill" />)}
      </div>
      <div className="planner-loading-content" aria-hidden="true">
        <section className="info-section planner-skeleton-card">
          <span className="planner-skeleton-line medium" />
          <span className="planner-skeleton-line wide" />
          <span className="planner-skeleton-line wide" />
          <span className="planner-skeleton-line short" />
        </section>
        <section className="info-section planner-skeleton-card">
          <span className="planner-skeleton-line medium" />
          <div className="planner-skeleton-chart" />
        </section>
      </div>
    </div>
  )
}
