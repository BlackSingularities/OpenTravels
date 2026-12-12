import { useState, useEffect } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { travelsApi } from '../api/travels'
import TravelPlanTab from '../components/travel/TravelPlanTab'
import StepBasicInfo from './editor/StepBasicInfo'
import StepAccommodation from './editor/StepAccommodation'
import StepTransport from './editor/StepTransport'
import StepExpenses from './editor/StepExpenses'
import StepPhotos from './editor/StepPhotos'
import StepTravelSummary from './editor/StepTravelSummary'
import { Bed, Camera, Check, ChevronRight, Clipboard, CreditCard, Eye, LockKeyhole, BookOpen, type LucideIcon } from '../components/icons/symbols'
import { Plane } from '../components/icons/vehicleIcons'
import { queryKeys } from '../config/queryKeys'
import { accommodationNights } from '../utils/accommodation'
import { EdEmpty, EdStep, fmtShortDate } from '../features/editor-kit/EditorKit'
import { t, tn } from '../i18n'
interface Step {
  icon: LucideIcon
  label: string
}

const STEPS: Step[] = [
  { icon: Clipboard, label: t('Podstawowe info') },
  { icon: Bed, label: t('Noclegi') },
  { icon: Plane, label: t('Transport') },
  { icon: CreditCard, label: t('Aktywności i zakupy') },
  { icon: Camera, label: t('Zdjęcia') },
  { icon: BookOpen, label: t('Podsumowanie') },
  { icon: Eye, label: t('Przegląd') },
  { icon: Clipboard, label: t('Plan') },
]

export default function TravelEditorPage() {
  const { travelId: routeTravelId } = useParams<{ travelId?: string }>()
  const navigate = useNavigate()
  const isEditing = !!routeTravelId

  const [currentStep, setCurrentStep] = useState<number>(() => new URLSearchParams(window.location.search).get('tab') === 'plan' ? 7 : 0)
  const [travelId, setTravelId] = useState<string | null>(routeTravelId ?? null)
  const [completedSteps, setCompletedSteps] = useState<Set<number>>(new Set())
  const [travelData, setTravelData] = useState<Record<string, unknown> | null>(null)
  const [refreshKey] = useState(0)

  const { data: existingTravel } = useQuery({
    queryKey: ['travel', routeTravelId],
    queryFn: () => travelsApi.get(routeTravelId!),
    enabled: !!routeTravelId,
  })

  useEffect(() => {
    if (existingTravel) {
      setTravelData(existingTravel as Record<string, unknown>)
      setTravelId(routeTravelId!)
      setCompletedSteps(new Set([0, 1, 2, 3, 4, 5]))
    }
  }, [existingTravel, routeTravelId])

  useEffect(() => {
    document.querySelector('.editor-topnav-btn.active')?.scrollIntoView({ inline: 'nearest', block: 'nearest' })
  }, [currentStep])

  const handleBasicInfoSaved = (savedId: string, data: Record<string, unknown>) => {
    setTravelId(savedId)
    setTravelData(data)
    setCompletedSteps(prev => new Set([...prev, 0]))
    if (!isEditing) {
      navigate(`/travel/${savedId}/edit`, { replace: true })
      setCurrentStep(1)
    }
  }

  const handleDataChange = (stepIndex: number) => {
    setCompletedSteps(prev => new Set([...prev, stepIndex]))
  }

  const goToStep = (i: number) => {
    // Can always go to step 0. Steps 1+ require travelId.
    if (i === 0 || travelId) {
      // Leaving a step via the tab bar marks it done () — this used to be
      // the bottom Wstecz/Dalej bar's job, but every step is now reachable
      // directly from the tabs, so that bar was pure duplicate navigation.
      if (i !== currentStep) {
        setCompletedSteps(prev => new Set([...prev, currentStep]))
      }
      setCurrentStep(i)
    }
  }

  const renderStep = () => {
    switch (currentStep) {
      case 0:
        return (
          <StepBasicInfo
            key={refreshKey}
            travelId={travelId}
            initialData={travelData ?? undefined}
            onSaved={handleBasicInfoSaved}
          />
        )
      case 1:
        return travelId ? (
          <StepAccommodation
            key={refreshKey}
            travelId={travelId}
            tripStart={tripStart}
            onDataChange={() => handleDataChange(1)}
          />
        ) : <LockedStep onGo={() => setCurrentStep(0)} />
      case 2:
        return travelId ? (
          <StepTransport key={refreshKey} travelId={travelId} tripStart={tripStart} />
        ) : <LockedStep onGo={() => setCurrentStep(0)} />
      case 3:
        return travelId ? (
          <StepExpenses key={refreshKey} travelId={travelId} tripStart={tripStart} />
        ) : <LockedStep onGo={() => setCurrentStep(0)} />
      case 4:
        return travelId ? (
          <StepPhotos key={refreshKey} travelId={travelId} />
        ) : <LockedStep onGo={() => setCurrentStep(0)} />
      case 5:
        return travelId ? (
          <StepTravelSummary key={refreshKey} travelId={travelId} />
        ) : <LockedStep onGo={() => setCurrentStep(0)} />
      case 7:
        return travelId ? <TravelPlanTab key={travelId} travelId={travelId} editable /> : <LockedStep onGo={() => setCurrentStep(0)} />
      case 6:
        return <RecapStep travelId={travelId} travelData={travelData} onGo={goToStep} />
      default:
        return null
    }
  }

  const canNavigateTo = (i: number) => i === 0 || !!travelId
  const tripStart = (existingTravel?.startDate ?? travelData?.startDate) as string | undefined

  return (
    <div className="editor-layout">
      {travelId && (
        <div className="editor-topbar">
          <Link to={`/travel/${travelId}`} className="editor-preview-link">
            {t('Podgląd podróży →')}
          </Link>
        </div>
      )}

      <nav className="editor-topnav">
        {[0, 7, 1, 2, 3, 4, 5, 6].map(i => {
          const step = STEPS[i]
          const Icon = step.icon
          return (
          <button
            key={i}
            className={[
              'editor-topnav-btn',
              currentStep === i ? 'active' : '',
              completedSteps.has(i) ? 'done' : '',
              !canNavigateTo(i) ? 'disabled' : '',
            ].filter(Boolean).join(' ')}
            type="button"
            onClick={() => goToStep(i)}
            disabled={!canNavigateTo(i)}
            title={!canNavigateTo(i) ? t('Najpierw utwórz podróż (krok 1)') : undefined}
          >
            <span><Icon size={15} /></span>
            <span>{step.label}</span>
            {completedSteps.has(i) && currentStep !== i && (
              <span className="editor-topnav-check"><Check size={12} /></span>
            )}
          </button>
          )
        })}
      </nav>

      <main className="editor-main">
        {renderStep()}
      </main>
    </div>
  )
}

function LockedStep({ onGo }: { onGo: () => void }) {
  return <EdEmpty icon={<LockKeyhole size={22} />} title={t('Najpierw zapisz podstawowe informacje')}
    text={t('Nazwa i daty podróży wyznaczają dni, do których trafią noclegi, przejazdy i wydatki.')}
    action={<button className="btn-primary" type="button" onClick={onGo}>{t('Przejdź do podstawowych informacji')}</button>} />
}

function RecapStep({ travelId, travelData, onGo }: {
  travelId: string | null
  travelData: Record<string, unknown> | null
  onGo: (step: number) => void
}) {
  const enabled = !!travelId
  const { data: travel } = useQuery({ queryKey: ['travel', travelId], queryFn: () => travelsApi.get(travelId!), enabled })
  const { data: photos = [] } = useQuery({ queryKey: ['travel', travelId, 'photos-summary'], queryFn: () => travelsApi.photos(travelId!), enabled })
  const { data: expenseItems = [] } = useQuery({ queryKey: queryKeys.travels.expenseItems(travelId ?? ''), queryFn: () => travelsApi.expenseItems(travelId!), enabled })
  const { data: transport } = useQuery({ queryKey: queryKeys.travels.transport(travelId ?? ''), queryFn: () => travelsApi.transport(travelId!), enabled })
  const { data: accommodations = [] } = useQuery({ queryKey: queryKeys.travels.accommodations(travelId ?? ''), queryFn: () => travelsApi.accommodations(travelId!), enabled })

  const entry = (travel ?? travelData) as Record<string, unknown> | null
  const startDate = (entry?.startDate as string) ?? ''
  const endDate = (entry?.endDate as string) ?? ''
  const countries = (entry?.countries as string[]) ?? []
  const participants = (entry?.participants as string[]) ?? []
  const plan = entry?.plan as { blocks?: unknown[]; days?: unknown[] } | undefined
  const summary = entry?.summary as Record<string, unknown> | undefined
  const days = startDate && endDate ? Math.max(0, Math.round((new Date(endDate).getTime() - new Date(startDate).getTime()) / 86400000) + 1) : 0
  const accList = Array.isArray(accommodations) ? accommodations : ((accommodations as { items?: unknown[] }).items ?? [])
  const nights = (accList as Parameters<typeof accommodationNights>[0][]).reduce((n, a) => n + accommodationNights(a), 0)
  const legs = (Array.isArray(transport?.flights) ? transport.flights.length : 0) + (Array.isArray(transport?.carTrips) ? transport.carTrips.length : 0) + (Array.isArray(transport?.other) ? transport.other.length : 0)
  const items = Array.isArray(expenseItems) ? (expenseItems as Array<{ kind: string }>) : []
  const activities = items.filter(e => e.kind === 'activity').length
  const photoCount = Array.isArray(photos) ? photos.length : 0
  const planBlocks = plan?.blocks?.length ?? (plan?.days?.length ? 1 : 0)
  const hasSummary = !!summary && Object.values(summary).some(v => (typeof v === 'string' ? v.trim() : Array.isArray(v) ? v.length : v))

  const cards: Array<{ step: number; icon: LucideIcon; value: string; label: string; zero: boolean }> = [
    { step: 1, icon: Bed, value: String(accList.length), label: nights ? `${tn(accList.length, 'nocleg', 'noclegi', 'noclegów')}, ${nights} ${tn(nights, 'noc', 'noce', 'nocy')}` : tn(accList.length, 'nocleg', 'noclegi', 'noclegów'), zero: !accList.length },
    { step: 2, icon: Plane, value: String(legs), label: tn(legs, 'przejazd', 'przejazdy', 'przejazdów'), zero: !legs },
    { step: 3, icon: CreditCard, value: String(items.length), label: `${activities} ${tn(activities, 'aktywność', 'aktywności', 'aktywności')}, ${items.length - activities} ${tn(items.length - activities, 'zakup', 'zakupy', 'zakupów')}`, zero: !items.length },
    { step: 4, icon: Camera, value: String(photoCount), label: tn(photoCount, 'zdjęcie', 'zdjęcia', 'zdjęć'), zero: !photoCount },
    { step: 7, icon: Clipboard, value: planBlocks ? String(planBlocks) : '—', label: planBlocks ? tn(planBlocks, 'karta planu', 'karty planu', 'kart planu') : t('Plan jest pusty'), zero: !planBlocks },
    { step: 5, icon: BookOpen, value: hasSummary ? t('Gotowe') : '—', label: hasSummary ? t('Podsumowanie zapisane') : t('Podsumowanie niewygenerowane'), zero: !hasSummary },
  ]

  return (
    <EdStep title={(entry?.name as string) || t('Przegląd')}
      lead={t('Wszystko, co jest zapisane w tej podróży. Kliknij kartę, żeby przejść do jej kroku.')}
      figures={[
        { label: t('Termin'), value: startDate ? `${fmtShortDate(startDate)} – ${fmtShortDate(endDate)}` : '—' },
        { label: t('Dni'), value: days || '—' },
        { label: t('Kraje'), value: countries.length || '—' },
        { label: t('Uczestnicy'), value: participants.length || '—' },
      ]}
      actions={travelId ? <Link to={`/travel/${travelId}`} className="btn-primary" style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 6 }}><Eye size={15} />{t('Otwórz widok podróży')}</Link> : undefined}>
      <div className="ed-recap">
        {cards.map(c => {
          const Icon = c.icon
          return <button key={c.step} type="button" className={`ed-recap-card${c.zero ? ' is-zero' : ''}`} onClick={() => onGo(c.step)}>
            <span className="ed-row-icon"><Icon size={20} /></span>
            <span><b>{c.value}</b><span>{c.label}</span></span>
            <ChevronRight size={16} />
          </button>
        })}
      </div>
      {(countries.length > 0 || participants.length > 0) && <dl className="ed-recap-meta">
        {countries.length > 0 && <><dt>{t('Kraje')}</dt><dd>{countries.join(', ')}</dd></>}
        {participants.length > 0 && <><dt>{t('Uczestnicy')}</dt><dd>{participants.join(', ')}</dd></>}
      </dl>}
    </EdStep>
  )
}
