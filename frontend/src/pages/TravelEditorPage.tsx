import { useState, useEffect } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { travelsApi } from '../api/travels'
import StepBasicInfo from './editor/StepBasicInfo'
import StepAccommodation from './editor/StepAccommodation'
import StepTransport from './editor/StepTransport'
import StepTimeline from './editor/StepTimeline'
import StepSouvenirs from './editor/StepSouvenirs'
import StepPhotos from './editor/StepPhotos'
import AiTravelEditor from './editor/AiTravelEditor'

interface Step {
  icon: string
  label: string
}

type EditorSection = number | 'ai'

const STEPS: Step[] = [
  { icon: '📋', label: 'Podstawowe info' },
  { icon: '🏨', label: 'Noclegi' },
  { icon: '✈️', label: 'Transport' },
  { icon: '🗺️', label: 'Atrakcje' },
  { icon: '🎁', label: 'Pamiątki' },
  { icon: '📸', label: 'Zdjęcia' },
  { icon: '✅', label: 'Podsumowanie' },
]

export default function TravelEditorPage() {
  const { travelId: routeTravelId } = useParams<{ travelId?: string }>()
  const navigate = useNavigate()
  const isEditing = !!routeTravelId

  const [currentStep, setCurrentStep] = useState<EditorSection>(0)
  const [travelId, setTravelId] = useState<string | null>(routeTravelId ?? null)
  const [completedSteps, setCompletedSteps] = useState<Set<number>>(new Set())
  const [travelData, setTravelData] = useState<Record<string, unknown> | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)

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
    setCurrentStep(1)
    if (!isEditing) {
      navigate(`/travel/${savedId}/edit`, { replace: true })
    }
  }

  const handleDataChange = (stepIndex: number) => {
    setCompletedSteps(prev => new Set([...prev, stepIndex]))
  }

  const handleAiApplied = (savedId: string) => {
    setTravelId(savedId)
    setCompletedSteps(prev => new Set([...prev, 0, 1, 2, 3, 4, 5]))
    setRefreshKey(k => k + 1)
    if (!isEditing) {
      navigate(`/travel/${savedId}/edit`, { replace: true })
    }
  }

  const goToStep = (i: number) => {
    // Can always go to step 0. Steps 1+ require travelId.
    if (i === 0 || travelId) {
      setCurrentStep(i)
    }
  }

  const renderStep = () => {
    if (currentStep === 'ai') {
      return (
        <AiTravelEditor
          key={refreshKey}
          travelId={travelId}
          isEditing={isEditing}
          onApplied={handleAiApplied}
        />
      )
    }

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
          <StepTimeline key={refreshKey} travelId={travelId} />
        ) : <LockedStep onGo={() => setCurrentStep(0)} />
      case 4:
        return travelId ? (
          <StepSouvenirs key={refreshKey} travelId={travelId} />
        ) : <LockedStep onGo={() => setCurrentStep(0)} />
      case 5:
        return travelId ? (
          <StepPhotos key={refreshKey} travelId={travelId} />
        ) : <LockedStep onGo={() => setCurrentStep(0)} />
      case 6:
        return <SummaryStep travelId={travelId} travelData={travelData} />
      default:
        return null
    }
  }

  const canNavigateTo = (i: number) => i === 0 || !!travelId

  return (
    <div className="editor-layout">
      <aside className="editor-sidebar">
        <div className="editor-sidebar-title">
          {isEditing ? 'Edycja podróży' : 'Nowa podróż'}
        </div>

        <nav className="editor-steps">
          <div className="editor-nav-label">Kreator</div>
          {STEPS.map((step, i) => (
            <button
              key={i}
              className={[
                'editor-step',
                currentStep === i ? 'active' : '',
                completedSteps.has(i) ? 'done' : '',
                !canNavigateTo(i) ? 'disabled' : '',
              ].filter(Boolean).join(' ')}
              type="button"
              onClick={() => goToStep(i)}
              disabled={!canNavigateTo(i)}
              title={!canNavigateTo(i) ? 'Najpierw utwórz podróż (krok 1)' : undefined}
            >
              <span className="step-icon">{step.icon}</span>
              <span>{step.label}</span>
              {completedSteps.has(i) && currentStep !== i && (
                <span className="step-check">✓</span>
              )}
            </button>
          ))}

          <div className="editor-nav-label">Automatyzacja</div>
          <button
            className={[
              'editor-step',
              'ai-nav-step',
              currentStep === 'ai' ? 'active' : '',
            ].filter(Boolean).join(' ')}
            type="button"
            onClick={() => setCurrentStep('ai')}
          >
            <span className="step-icon">AI</span>
            <span>Edytor AI</span>
          </button>
        </nav>

        {travelId && (
          <Link to={`/travel/${travelId}`} className="editor-preview-link">
            Podgląd podróży →
          </Link>
        )}
      </aside>

      <main className="editor-main">
        {renderStep()}

        {/* Navigation buttons at the bottom (skip for step 0 which has its own save button) */}
        {typeof currentStep === 'number' && currentStep > 0 && currentStep < 6 && travelId && (
          <div className="editor-save-bar">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setCurrentStep(Math.max(0, currentStep - 1))}
            >
              ← Wstecz
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                handleDataChange(currentStep)
                setCurrentStep(Math.min(STEPS.length - 1, currentStep + 1))
              }}
            >
              {currentStep === 5 ? 'Przejdź do podsumowania' : 'Dalej →'}
            </button>
          </div>
        )}
        {currentStep === 6 && travelId && (
          <div className="editor-save-bar">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setCurrentStep(5)}
            >
              ← Wstecz
            </button>
            <Link to={`/travel/${travelId}`} className="btn-primary" style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>
              Otwórz podróż →
            </Link>
          </div>
        )}
      </main>
    </div>
  )
}

function LockedStep({ onGo }: { onGo: () => void }) {
  return (
    <div className="empty-state" style={{ marginTop: '3rem' }}>
      <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>🔒</div>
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
  const { data: souvenirs = [] } = useQuery({
    queryKey: ['travel', travelId, 'souvenirs-summary'],
    queryFn: () => travelsApi.souvenirs(travelId!),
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
  const { data: timeline = [] } = useQuery({
    queryKey: ['travel', travelId, 'timeline-summary'],
    queryFn: () => travelsApi.timeline(travelId!),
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
  const activities = Array.isArray(timeline)
    ? (timeline as Array<{ type: string }>).filter(e => e.type === 'activity').length
    : 0

  return (
    <div>
      <div className="editor-step-header">
        <h2>Podsumowanie</h2>
        <p>Twoja podróż jest gotowa!</p>
      </div>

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
            <h4>Pamiątki</h4>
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
