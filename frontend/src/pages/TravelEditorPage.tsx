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
import { Bed, Camera, Check, Clipboard, CreditCard, Eye, LockKeyhole, Plane, BookOpen, type LucideIcon } from 'lucide-react'
interface Step {
  icon: LucideIcon
  label: string
}

const STEPS: Step[] = [
  { icon: Clipboard, label: 'Podstawowe info' },
  { icon: Bed, label: 'Noclegi' },
  { icon: Plane, label: 'Transport' },
  { icon: CreditCard, label: 'Wydatki' },
  { icon: Camera, label: 'Zdjęcia' },
  { icon: BookOpen, label: 'Podsumowanie' },
  { icon: Eye, label: 'Przegląd' },
  { icon: Clipboard, label: 'Plan' },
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
            onDataChange={() => handleDataChange(1)}
          />
        ) : <LockedStep onGo={() => setCurrentStep(0)} />
      case 2:
        return travelId ? (
          <StepTransport key={refreshKey} travelId={travelId} />
        ) : <LockedStep onGo={() => setCurrentStep(0)} />
      case 3:
        return travelId ? (
          <StepExpenses key={refreshKey} travelId={travelId} />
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
        return <SummaryStep travelId={travelId} travelData={travelData} />
      default:
        return null
    }
  }

  const canNavigateTo = (i: number) => i === 0 || !!travelId

  return (
    <div className="editor-layout">
      {travelId && (
        <div className="editor-topbar">
          <Link to={`/travel/${travelId}`} className="editor-preview-link">
            Podgląd podróży →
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
            title={!canNavigateTo(i) ? 'Najpierw utwórz podróż (krok 1)' : undefined}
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
  return (
    <div className="empty-state" style={{ marginTop: '3rem' }}>
      <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}><LockKeyhole size={28} /></div>
      <div>Najpierw wypełnij i zapisz podstawowe informacje o podróży.</div>
      <button className="btn-primary" type="button" onClick={onGo} style={{ marginTop: '1rem' }}>
        Przejdź do kroku 1
      </button>
    </div>
  )
}

function SummaryStep({
  travelId,
  travelData,
}: {
  travelId: string | null
  travelData: Record<string, unknown> | null
}) {
  const { data: travel } = useQuery({
    queryKey: ['travel', travelId, 'summary'],
    queryFn: () => travelsApi.get(travelId!),
    enabled: !!travelId,
  })
  const { data: photos = [] } = useQuery({
    queryKey: ['travel', travelId, 'photos-summary'],
    queryFn: () => travelsApi.photos(travelId!),
    enabled: !!travelId,
  })
  const { data: expenseItems = [] } = useQuery({
    queryKey: ['travel', travelId, 'expense-items-summary'],
    queryFn: () => travelsApi.expenseItems(travelId!),
    enabled: !!travelId,
  })
  const { data: transport } = useQuery({
    queryKey: ['travel', travelId, 'transport-summary'],
    queryFn: () => travelsApi.transport(travelId!),
    enabled: !!travelId,
  })
  const { data: accommodations = [] } = useQuery({
    queryKey: ['travel', travelId, 'acc-summary'],
    queryFn: () => travelsApi.accommodations(travelId!),
    enabled: !!travelId,
  })

  const t = travel ?? travelData
  const name = (t?.name as string) ?? '—'
  const startDate = (t?.startDate as string) ?? ''
  const endDate = (t?.endDate as string) ?? ''
  const countries = (t?.countries as string[]) ?? []
  const participants = (t?.participants as string[]) ?? []
  const durationDays = startDate && endDate
    ? Math.max(0, Math.floor((new Date(endDate).getTime() - new Date(startDate).getTime()) / 86400000) + 1)
    : 0

  const flights = Array.isArray(transport?.flights) ? transport.flights.length : 0
  const carTrips = Array.isArray(transport?.carTrips) ? transport.carTrips.length : 0
  const otherTransport = Array.isArray(transport?.other) ? transport.other.length : 0
  const items = Array.isArray(expenseItems) ? (expenseItems as Array<{ kind: string }>) : []
  const activities = items.filter(e => e.kind === 'activity').length
  const souvenirs = items.filter(e => e.kind === 'purchase')

  return (
    <div>
      <div className="editor-summary">
        <div className="summary-card">
          <h4>Nazwa podróży</h4>
          <div className="summary-value">{name}</div>
        </div>

        <div className="summary-grid">
          <div className="summary-card">
            <h4>Data</h4>
            <div className="summary-value" style={{ fontSize: '0.95rem' }}>
              {startDate || '—'} – {endDate || '—'}
            </div>
          </div>
          <div className="summary-card">
            <h4>Czas trwania</h4>
            <div className="summary-value">{durationDays > 0 ? `${durationDays} dni` : '—'}</div>
          </div>
          <div className="summary-card">
            <h4>Kraje</h4>
            <div className="summary-value">{countries.length > 0 ? countries.join(', ') : '—'}</div>
          </div>
        </div>

        <div className="summary-grid">
          <div className="summary-card">
            <h4>Noclegi</h4>
            <div className="summary-value">{Array.isArray(accommodations) ? accommodations.length : 0}</div>
          </div>
          <div className="summary-card">
            <h4>Aktywności</h4>
            <div className="summary-value">{activities}</div>
          </div>
          <div className="summary-card">
            <h4>Zakupy</h4>
            <div className="summary-value">{Array.isArray(souvenirs) ? souvenirs.length : 0}</div>
          </div>
        </div>

        <div className="summary-grid">
          <div className="summary-card">
            <h4>Loty</h4>
            <div className="summary-value">{flights}</div>
          </div>
          <div className="summary-card">
            <h4>Wynajmy aut</h4>
            <div className="summary-value">{carTrips}</div>
          </div>
          <div className="summary-card">
            <h4>Inne transporty</h4>
            <div className="summary-value">{otherTransport}</div>
          </div>
        </div>

        <div className="summary-grid">
          <div className="summary-card">
            <h4>Zdjęcia</h4>
            <div className="summary-value">{Array.isArray(photos) ? photos.length : 0}</div>
          </div>
          <div className="summary-card">
            <h4>Uczestnicy</h4>
            <div className="summary-value">{participants.length > 0 ? participants.join(', ') : '—'}</div>
          </div>
        </div>

        {travelId && (
          <div style={{ marginTop: '1rem' }}>
            <Link
              to={`/travel/${travelId}`}
              className="btn-primary"
              style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}
            >
              Otwórz widok podróży →
            </Link>
          </div>
        )}
      </div>
    </div>
  )
}
