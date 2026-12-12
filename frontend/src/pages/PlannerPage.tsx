import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  CalendarDays, Compass, Loader2, MapPin, Sparkles, Trash2, Users, Wallet, Wand2,
} from 'lucide-react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { plannerApi } from '../api/planner'
import { queryKeys } from '../config/queryKeys'
import { axisStyle, chartTooltipStyle, useChartPalette } from '../config/chartTheme'
import { formatCurrency, formatDate } from '../utils/formatters'
import CountryFlag from '../components/ui/CountryFlag'
import TagInput from '../components/ui/TagInput'
import LocationPicker from '../components/ui/LocationPicker'
import OperationAlert from '../components/ui/OperationAlert'
import EmptyState from '../components/ui/EmptyState'
import { confirm } from '../components/ui/confirm'
import type { PlanRequest } from '../types/planner'
import { t } from '../i18n'
import { MAIN } from '../config/currency'

const PACES: Array<{ id: PlanRequest['pace']; label: string; hint: string }> = [
  { id: 'spokojne', label: t('Spokojne'), hint: t('1–2 punkty dziennie') },
  { id: 'umiarkowane', label: t('Umiarkowane'), hint: t('2–3 punkty dziennie') },
  { id: 'intensywne', label: t('Intensywne'), hint: t('4+ punktów dziennie') },
]

const MONTHS = [t('sty'), t('lut'), t('mar'), t('kwi'), t('maj'), t('cze'), t('lip'), t('sie'), t('wrz'), t('paź'), t('lis'), t('gru')]

const emptyRequest: PlanRequest = {
  destination: '',
  country: '',
  startDate: '',
  endDate: '',
  days: 7,
  travelers: 2,
  pace: 'umiarkowane',
  interests: [],
  mustSee: [],
  avoid: [],
  constraints: [],
  notes: '',
}

export default function PlannerPage() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const palette = useChartPalette()
  const [form, setForm] = useState<PlanRequest>(emptyRequest)
  const [coordinates, setCoordinates] = useState('')
  const [error, setError] = useState<string | null>(null)

  const { data: profile, isLoading: profileLoading } = useQuery({
    queryKey: queryKeys.planner.style(),
    queryFn: () => plannerApi.style(),
  })
  const { data: plans = [], isLoading: plansLoading } = useQuery({
    queryKey: queryKeys.planner.plans(),
    queryFn: () => plannerApi.list(),
  })

  const generate = useMutation({
    mutationFn: () => plannerApi.generate({
      ...form,
      coordinates: parseCoords(coordinates),
      // Only one of the two budget inputs is filled in; drop the empty one.
      budgetPerDayPln: form.budgetPerDayPln || undefined,
      budgetTotalPln: form.budgetTotalPln || undefined,
    }),
    onSuccess: plan => {
      qc.invalidateQueries({ queryKey: queryKeys.planner.plans() })
      navigate(`/planner/${plan.id}`)
    },
    onError: (err: any) => setError(err?.response?.data?.detail || err?.message || t('Nie udało się wygenerować planu.')),
  })

  const remove = useMutation({
    mutationFn: (id: string) => plannerApi.remove(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.planner.plans() }),
  })

  const set = <K extends keyof PlanRequest>(key: K, value: PlanRequest[K]) =>
    setForm(prev => ({ ...prev, [key]: value }))

  const monthData = (profile?.seasonality?.tripsByMonth ?? []).map(entry => ({
    month: MONTHS[entry.month - 1],
    trips: entry.trips,
  }))

  const canGenerate = form.destination.trim().length > 1 && !generate.isPending

  return (
    <div className="page-container planner-page">
      <div className="planner-grid">
        {/* ── request ── */}
        <section className="planner-form info-section">
          <div className="info-section-title"><Compass size={16} /> {t('Czego szukasz')}</div>

          <div className="planner-field-grid">
            <div className="field">
              <label htmlFor="planner-destination">{t('Cel podróży')}</label>
              <input
                id="planner-destination"
                value={form.destination}
                placeholder={t('np. Lizbona, Andaluzja, Hokkaido')}
                onChange={e => set('destination', e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="planner-country">{t('Kraj')}</label>
              <input
                id="planner-country"
                value={form.country ?? ''}
                placeholder={t('np. Portugalia')}
                onChange={e => set('country', e.target.value)}
              />
            </div>
          </div>

          <LocationPicker
            label={t('Współrzędne celu (opcjonalnie — inaczej wyszukamy po nazwie)')}
            coordinates={coordinates}
            onChange={coords => setCoordinates(coords)}
          />

          <div className="planner-field-grid">
            <div className="field">
              <label htmlFor="planner-start">{t('Data wyjazdu')}</label>
              <input id="planner-start" type="date" value={form.startDate ?? ''} onChange={e => set('startDate', e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="planner-end">{t('Data powrotu')}</label>
              <input id="planner-end" type="date" value={form.endDate ?? ''} onChange={e => set('endDate', e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="planner-days">{t('Albo liczba dni')}</label>
              <input
                id="planner-days" type="number" min={1} max={30}
                value={form.days ?? ''} onChange={e => set('days', Number(e.target.value) || undefined)}
              />
            </div>
            <div className="field">
              <label htmlFor="planner-travelers">{t('Ile osób')}</label>
              <input
                id="planner-travelers" type="number" min={1}
                value={form.travelers ?? ''} onChange={e => set('travelers', Number(e.target.value) || undefined)}
              />
            </div>
          </div>

          <div className="planner-field-grid">
            <div className="field">
              <label htmlFor="planner-budget-day">{t('Budżet na dzień ({currency})', { currency: MAIN })}</label>
              <input
                id="planner-budget-day" type="number" min={0}
                placeholder={profile?.budget?.avgPerDayPln ? t('Twoja średnia: {avgPerDayPln}', { avgPerDayPln: Math.round(profile.budget.avgPerDayPln) }) : undefined}
                value={form.budgetPerDayPln ?? ''} onChange={e => set('budgetPerDayPln', Number(e.target.value) || undefined)}
              />
            </div>
            <div className="field">
              <label htmlFor="planner-budget-total">{t('Albo budżet całkowity ({currency})', { currency: MAIN })}</label>
              <input
                id="planner-budget-total" type="number" min={0}
                value={form.budgetTotalPln ?? ''} onChange={e => set('budgetTotalPln', Number(e.target.value) || undefined)}
              />
            </div>
          </div>

          <div className="field">
            <label>{t('Tempo')}</label>
            <div className="planner-pace-strip">
              {PACES.map(pace => (
                <button
                  key={pace.id}
                  type="button"
                  className={`planner-pace${form.pace === pace.id ? ' active' : ''}`}
                  onClick={() => set('pace', pace.id)}
                >
                  <strong>{pace.label}</strong>
                  <span>{pace.hint}</span>
                </button>
              ))}
            </div>
          </div>

          <TagInput label={t('Zainteresowania')} values={form.interests ?? []} onChange={v => set('interests', v)} placeholder={t('architektura, targi, szlaki…')} />
          <TagInput label={t('Musi się znaleźć')} values={form.mustSee ?? []} onChange={v => set('mustSee', v)} placeholder={t('konkretne miejsca')} />
          <TagInput label={t('Czego unikać')} values={form.avoid ?? []} onChange={v => set('avoid', v)} placeholder={t('tłumy, wczesne pobudki…')} />
          <TagInput label={t('Ograniczenia')} values={form.constraints ?? []} onChange={v => set('constraints', v)} placeholder={t('dieta, mobilność, dzieci…')} />

          <div className="field">
            <label htmlFor="planner-notes">{t('Dodatkowe uwagi')}</label>
            <textarea
              id="planner-notes" rows={4}
              placeholder={t('Opisz swobodnie, czego oczekujesz od tego wyjazdu.')}
              value={form.notes ?? ''} onChange={e => set('notes', e.target.value)}
            />
          </div>

          {error && <OperationAlert tone="danger" message={error} onClose={() => setError(null)} />}

          <button type="button" className="btn-primary planner-generate" onClick={() => { setError(null); generate.mutate() }} disabled={!canGenerate}>
            {generate.isPending ? <Loader2 size={16} className="spin-icon" /> : <Sparkles size={16} />}
            {generate.isPending ? t('Generowanie planu…') : t('Wygeneruj plan')}
          </button>
          {generate.isPending && (
            <p className="planner-hint">
              {t('Zbieramy dane o kierunku (Wikipedia, Wikivoyage, OSM, klimat) i układamy plan — to może potrwać minutę.')}
            </p>
          )}
        </section>

        {/* ── style profile ── */}
        <aside className="planner-profile info-section">
          <div className="info-section-title"><Sparkles size={16} /> {t('Twój styl podróżowania')}</div>
          {profileLoading ? (
            <PlannerProfileLoading />
          ) : !profile || profile.travelCount === 0 ? (
            <p className="planner-hint">
              {t('Brak historii podróży — plan powstanie wyłącznie na podstawie Twojego zapytania.')}
            </p>
          ) : (
            <>
              <ul className="planner-signals">
                {(profile.signals ?? []).map((signal, i) => <li key={i}>{signal}</li>)}
              </ul>

              <div className="planner-profile-stats">
                {profile.pace?.avgTripDays ? (
                  <div><CalendarDays size={14} /><strong>{profile.pace.avgTripDays}</strong><span>{t('dni / wyjazd')}</span></div>
                ) : null}
                {profile.budget?.avgPerDayPln ? (
                  <div><Wallet size={14} /><strong>{formatCurrency(profile.budget.avgPerDayPln)}</strong><span>{t('na dzień')}</span></div>
                ) : null}
                {profile.party?.typicalSize ? (
                  <div><Users size={14} /><strong>{profile.party.typicalSize}</strong><span>{t('osób')}</span></div>
                ) : null}
                {profile.accommodation?.avgNightsPerStay ? (
                  <div><MapPin size={14} /><strong>{profile.accommodation.avgNightsPerStay}</strong><span>{t('nocy / miejsce')}</span></div>
                ) : null}
              </div>

              {monthData.length > 0 && (
                <>
                  <h5>{t('Kiedy wyjeżdżasz')}</h5>
                  <ResponsiveContainer width="100%" height={140}>
                    <BarChart data={monthData} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
                      <CartesianGrid stroke="var(--border-light)" vertical={false} />
                      <XAxis dataKey="month" tick={axisStyle} tickLine={false} axisLine={false} />
                      <YAxis tick={axisStyle} tickLine={false} axisLine={false} width={24} allowDecimals={false} />
                      <Tooltip contentStyle={chartTooltipStyle} formatter={(value) => [value, t('Wyjazdów')]} />
                      <Bar dataKey="trips" fill={palette.seriesAt(0)} radius={[4, 4, 0, 0]} maxBarSize={18} />
                    </BarChart>
                  </ResponsiveContainer>
                </>
              )}

              {!!profile.interests?.topSubcategories?.length && (
                <>
                  <h5>{t('Najczęstsze typy miejsc')}</h5>
                  <div className="planner-chips">
                    {profile.interests.topSubcategories.slice(0, 8).map(entry => (
                      <span key={entry.name}>{entry.name} <b>{entry.count}</b></span>
                    ))}
                  </div>
                </>
              )}

              {!!profile.geography?.countriesVisited?.length && (
                <>
                  <h5>{t('Byłeś już w')}</h5>
                  <div className="planner-chips">
                    {profile.geography.countriesVisited.slice(0, 12).map(entry => (
                      <span key={entry.country}><CountryFlag country={entry.country} /> {entry.country}</span>
                    ))}
                  </div>
                </>
              )}
            </>
          )}
        </aside>
      </div>

      {/* ── saved plans ── */}
      <section className="info-section">
        <div className="info-section-title"><Compass size={16} /> {t('Zapisane plany (')}{plans.length})</div>
        {plansLoading ? (
          <div className="planner-loading-block" role="status" aria-live="polite">
            <div className="planner-loading-label"><Loader2 size={15} className="spin-icon" /> {t('Wczytywanie zapisanych planów…')}</div>
            <div className="planner-plan-grid" aria-hidden="true">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="planner-plan-card planner-skeleton-card">
                  <span className="planner-skeleton-line wide" />
                  <span className="planner-skeleton-line medium" />
                  <span className="planner-skeleton-line short" />
                </div>
              ))}
            </div>
          </div>
        ) : plans.length === 0 ? (
          <EmptyState icon={Wand2} title={t('Brak planów')} description={t('Wygeneruj pierwszy plan, korzystając z formularza powyżej.')} />
        ) : (
          <div className="planner-plan-grid">
            {plans.map(plan => (
              <article key={plan.id} className="planner-plan-card">
                <button type="button" className="planner-plan-open" onClick={() => navigate(`/planner/${plan.id}`)}>
                  <strong>{plan.meta?.title || t('Plan bez tytułu')}</strong>
                  <div className="planner-plan-meta">
                    {plan.meta?.destination?.country && (
                      <span><CountryFlag country={plan.meta.destination.country} /> {plan.meta.destination.country}</span>
                    )}
                    <span>{plan.dayCount} {t('dni')}</span>
                    {plan.meta?.startDate && <span>{formatDate(plan.meta.startDate)}</span>}
                    {plan.convertedTravelId && <span className="planner-plan-badge">{t('przekształcony')}</span>}
                  </div>
                  {plan.createdAt && <small>{t('utworzono')} {formatDate(plan.createdAt.slice(0, 10))}</small>}
                </button>
                <button
                  type="button"
                  className="planner-plan-delete"
                  title={t('Usuń plan')}
                  onClick={async () => {
                    if (await confirm(plan.meta?.title ?? t('Ten plan'), { title: t('Usunąć plan?') })) remove.mutate(plan.id)
                  }}
                >
                  <Trash2 size={14} />
                </button>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

function PlannerProfileLoading() {
  return (
    <div className="planner-loading-block planner-profile-loading" role="status" aria-live="polite">
      <div className="planner-loading-label"><Loader2 size={15} className="spin-icon" /> {t('Analizowanie historii podróży…')}</div>
      <div className="planner-skeleton-lines" aria-hidden="true">
        <span className="planner-skeleton-line wide" />
        <span className="planner-skeleton-line medium" />
        <span className="planner-skeleton-line wide" />
      </div>
      <div className="planner-profile-stats" aria-hidden="true">
        {Array.from({ length: 3 }).map((_, i) => <div key={i} className="planner-skeleton-stat" />)}
      </div>
    </div>
  )
}

function parseCoords(raw: string): [number, number] | undefined {
  const parts = raw.split(',').map(p => parseFloat(p.trim()))
  return parts.length === 2 && parts.every(n => !isNaN(n)) ? [parts[0], parts[1]] : undefined
}
