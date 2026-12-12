import { useModule } from '../hooks/useInstance'
import { useState, useMemo, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { travelsApi } from '../api/travels'
import { editorApi } from '../api/editor'
import type { TravelSummary } from '../types'
import { queryKeys } from '../config/queryKeys'
import { getFlagEmoji } from '../utils/countryFlags'
import StepBasicInfo from './editor/StepBasicInfo'
import StepAccommodation from './editor/StepAccommodation'
import StepTransport from './editor/StepTransport'
import StepExpenses from './editor/StepExpenses'
import StepPhotos from './editor/StepPhotos'
import StepTravelSummary from './editor/StepTravelSummary'
import { Backpack, Bed, BookOpen, Bot, Camera, Check, Clipboard, CreditCard, Eye, ImagePlus, Loader2, Plus, Table2, Trash2, type LucideIcon } from '../components/icons/symbols'
import { Plane } from '../components/icons/vehicleIcons'
import { t } from '../i18n'

function formatDateShort(d: string) {
  if (!d) return ''
  const [y, m, day] = d.slice(0, 10).split('-')
  return `${day}-${m}-${y}`
}

const STEPS: Array<{ icon: LucideIcon; label: string }> = [
  { icon: Clipboard, label: t('Podstawowe') },
  { icon: Bed, label: t('Noclegi') },
  { icon: Plane, label: t('Transport') },
  { icon: CreditCard, label: t('Wydatki') },
  { icon: Camera, label: t('Zdjęcia') },
  { icon: BookOpen, label: t('Podsumowanie') },
]

export default function EditorIndexPage() {
  const hasAi = useModule('ai')
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [currentStep, setCurrentStep] = useState(0)
  const [completedSteps, setCompletedSteps] = useState<Set<number>>(new Set())
  const [travelData, setTravelData] = useState<Record<string, unknown> | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const { data: travels = [], isLoading } = useQuery({
    queryKey: queryKeys.travels.all(),
    queryFn: () => travelsApi.list(),
  })

  const { data: existingTravel } = useQuery({
    queryKey: ['travel', selectedId],
    queryFn: () => travelsApi.get(selectedId!),
    enabled: !!selectedId,
  })

  useEffect(() => {
    if (existingTravel) {
      setTravelData(existingTravel as Record<string, unknown>)
      setCompletedSteps(new Set([0, 1, 2, 3, 4, 5]))
    }
  }, [existingTravel])

  const filtered = useMemo(() => {
    const q = search.toLowerCase()
    return (travels as TravelSummary[]).filter(trip =>
      !q || trip.name.toLowerCase().includes(q) || trip.countries.some(c => c.toLowerCase().includes(q))
    )
  }, [travels, search])

  const selected = (travels as TravelSummary[]).find(trip => trip.id === selectedId) ?? null

  const handleSelect = (id: string) => {
    if (id === selectedId) return
    setSelectedId(id)
    setCurrentStep(0)
    setCompletedSteps(new Set())
    setTravelData(null)
    setConfirmDelete(false)
  }

  const handleBack = () => {
    setSelectedId(null)
    setCurrentStep(0)
    setCompletedSteps(new Set())
    setTravelData(null)
    setConfirmDelete(false)
  }

  const handleBasicInfoSaved = (savedId: string, data: Record<string, unknown>) => {
    setSelectedId(savedId)
    setTravelData(data)
    setCompletedSteps(prev => new Set([...prev, 0]))
    setCurrentStep(1)
    queryClient.invalidateQueries({ queryKey: queryKeys.travels.all() })
  }

  const handleDataChange = (stepIndex: number) => {
    setCompletedSteps(prev => new Set([...prev, stepIndex]))
  }

  const handleDelete = async () => {
    if (!selectedId) return
    setDeletingId(selectedId)
    try {
      await editorApi.deleteTravel(selectedId)
      queryClient.invalidateQueries({ queryKey: queryKeys.travels.all() })
      setSelectedId(null)
      setTravelData(null)
      setCurrentStep(0)
      setCompletedSteps(new Set())
    } catch {
      alert(t('Błąd podczas usuwania podróży.'))
    } finally {
      setDeletingId(null)
      setConfirmDelete(false)
    }
  }

  const canGoTo = (i: number) => i === 0 || !!selectedId

  const renderStep = () => {
    if (!selectedId && currentStep > 0) return null
    switch (currentStep) {
      case 0:
        return (
          <StepBasicInfo
            key={selectedId ?? 'new'}
            travelId={selectedId}
            initialData={travelData ?? undefined}
            onSaved={handleBasicInfoSaved}
          />
        )
      case 1: return selectedId ? <StepAccommodation key={selectedId} travelId={selectedId} tripStart={travelData?.startDate as string | undefined} onDataChange={() => handleDataChange(1)} /> : null
      case 2: return selectedId ? <StepTransport key={selectedId} travelId={selectedId} tripStart={travelData?.startDate as string | undefined} /> : null
      case 3: return selectedId ? <StepExpenses key={selectedId} travelId={selectedId} tripStart={travelData?.startDate as string | undefined} /> : null
      case 4: return selectedId ? <StepPhotos key={selectedId} travelId={selectedId} /> : null
      case 5: return selectedId ? <StepTravelSummary key={selectedId} travelId={selectedId} /> : null
      default: return null
    }
  }

  return (
    <div className={`editor-index-shell${selected ? ' has-selection' : ''}`}>

      {/* Col 1: travel list */}
      <div className="editor-index-list">
        <div style={{ padding: '0.75rem 0.75rem 0.5rem' }}>
          <Link
            to="/travel/new"
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem',
              width: '100%', padding: '0.5rem', borderRadius: '8px',
              background: 'var(--accent-primary)', color: '#fff',
              fontWeight: 600, fontSize: '0.82rem', textDecoration: 'none',
            }}
          >
            <Plus size={13} /> {t('Nowa podróż')}
          </Link>
        </div>
        <div style={{ padding: '0 0.75rem 0.5rem' }}>
          <input
            type="text" value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder={t('Szukaj...')}
            style={{
              width: '100%', boxSizing: 'border-box',
              padding: '0.4rem 0.65rem', borderRadius: '8px',
              background: 'var(--bg-secondary)', border: '1px solid var(--border-color)',
              color: 'var(--text-primary)', fontSize: '0.78rem', outline: 'none',
            }}
          />
        </div>
        <div style={{ flex: 1, overflowY: 'auto', padding: '0 0.6rem 0.75rem', display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
          {isLoading ? (
            <div style={{ color: 'var(--text-muted)', fontSize: '0.78rem', textAlign: 'center', padding: '2rem 0' }}><Loader2 className="app-spin" size={18} /> {t('Ładowanie...')}</div>
          ) : filtered.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '2rem 0', color: 'var(--text-muted)', fontSize: '0.78rem' }}>{t('Brak wyników')}</div>
          ) : filtered.map(travel => (
            <button
              key={travel.id}
              onClick={() => handleSelect(travel.id)}
              style={{
                display: 'flex', alignItems: 'center', gap: '0.55rem',
                padding: '0.5rem 0.6rem', borderRadius: '8px', textAlign: 'left',
                background: selectedId === travel.id ? 'color-mix(in srgb, var(--accent-primary) 12%, transparent)' : 'transparent',
                border: `1px solid ${selectedId === travel.id ? 'var(--accent-primary)' : 'transparent'}`,
                color: 'var(--text-primary)', cursor: 'pointer', transition: 'all 0.12s',
                width: '100%',
              }}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: '0.8rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: selectedId === travel.id ? 'var(--accent-primary)' : 'var(--text-primary)' }}>
                  {travel.name}
                </div>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: 1, display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                  <span>{formatDateShort(travel.startDate)}</span>
                  {travel.countries.length > 0 && (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
                      {travel.countries.slice(0, 3).map(c => {
                        const flagClass = getFlagEmoji(c)
                        return flagClass
                          ? <span key={c} className={flagClass} title={c} style={{ fontSize: '0.7rem', borderRadius: 2 }} />
                          : <span key={c} title={c} style={{ fontSize: '0.6rem', fontWeight: 700, opacity: 0.7 }}>{c.slice(0, 2).toUpperCase()}</span>
                      })}
                      {travel.countries.length > 3 && (
                        <span title={travel.countries.slice(3).join(', ')} style={{ fontSize: '0.65rem', opacity: 0.7 }}>
                          +{travel.countries.length - 3}
                        </span>
                      )}
                    </span>
                  )}
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Col 2: step nav (only when travel selected) */}
      {selected && (
        <div className="editor-index-steps">
          <div style={{ padding: '0.75rem 0.6rem 0.5rem', borderBottom: '1px solid var(--border-color)' }}>
            <button type="button" className="editor-index-back-btn" onClick={handleBack}>
              {t('← Wszystkie podróże')}
            </button>
            <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              {t('Sekcje')}
            </div>
          </div>
          <div className="editor-index-steps-list">
            {STEPS.map((step, i) => {
              const active = currentStep === i
              const done = completedSteps.has(i) && !active
              const disabled = !canGoTo(i)
              const Icon = step.icon
              return (
                <button
                  key={i}
                  className="editor-index-step-btn"
                  onClick={() => {
                    if (disabled) return
                    // Leaving a step marks it done — mirrors TravelEditorPage's topnav behavior
                    // now that the bottom Wstecz/Dalej bar (the other way to mark steps done) is gone.
                    if (i !== currentStep) setCompletedSteps(prev => new Set([...prev, currentStep]))
                    setCurrentStep(i)
                  }}
                  disabled={disabled}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '0.5rem',
                    padding: '0.55rem 0.6rem', borderRadius: '7px',
                    marginBottom: '0.2rem',
                    background: active ? 'color-mix(in srgb, var(--accent-primary) 15%, transparent)' : 'transparent',
                    border: `1px solid ${active ? 'var(--accent-primary)' : 'transparent'}`,
                    color: disabled ? 'var(--text-muted)' : active ? 'var(--accent-primary)' : 'var(--text-secondary)',
                    fontWeight: active ? 700 : 500,
                    fontSize: '0.8rem', cursor: disabled ? 'not-allowed' : 'pointer',
                    textAlign: 'left', transition: 'all 0.12s',
                  }}
                >
                  <span style={{ fontSize: '0.9rem', lineHeight: 1 }}><Icon size={14} /></span>
                  <span style={{ flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{step.label}</span>
                  {done && <span style={{ fontSize: '0.7rem', color: 'var(--accent-success, #22c55e)' }}><Check size={11} /></span>}
                </button>
              )
            })}
          </div>
          <div style={{ padding: '0.5rem', borderTop: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            <Link
              to={`/travel/${selected.id}`}
              style={{ display: 'block', textAlign: 'center', fontSize: '0.75rem', padding: '0.4rem', borderRadius: 6, background: 'var(--bg-secondary)', color: 'var(--text-secondary)', textDecoration: 'none', border: '1px solid var(--border-color)' }}
            >
              <Eye size={12} /> {t('Podgląd')}
            </Link>
            {hasAi && <button
              onClick={() => navigate(`/editor/ai?travel=${selected.id}`)}
              style={{ display: 'block', width: '100%', textAlign: 'center', fontSize: '0.75rem', padding: '0.4rem', borderRadius: 6, background: 'var(--bg-secondary)', color: 'var(--text-secondary)', border: '1px solid var(--border-color)', cursor: 'pointer' }}
            >
              <Bot size={12} /> {t('Edytor AI')}
            </button>}
            <Link
              to="/editor/bulk"
              style={{ display: 'block', textAlign: 'center', fontSize: '0.75rem', padding: '0.4rem', borderRadius: 6, background: 'var(--bg-secondary)', color: 'var(--text-secondary)', textDecoration: 'none', border: '1px solid var(--border-color)' }}
            >
              <Table2 size={12} /> {t('Edytor zbiorczy')}
            </Link>
            <Link
              to="/editor/photos"
              style={{ display: 'block', textAlign: 'center', fontSize: '0.75rem', padding: '0.4rem', borderRadius: 6, background: 'var(--bg-secondary)', color: 'var(--text-secondary)', textDecoration: 'none', border: '1px solid var(--border-color)' }}
            >
              <ImagePlus size={12} /> {t('Edytor zdjęć')}
            </Link>
            {confirmDelete ? (
              <div style={{ display: 'flex', gap: '0.3rem' }}>
                <button onClick={handleDelete} disabled={!!deletingId}
                  style={{ flex: 1, fontSize: '0.72rem', padding: '0.35rem', borderRadius: 6, background: '#ef4444', border: 'none', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                  {deletingId ? '...' : t('Usuń!')}
                </button>
                <button onClick={() => setConfirmDelete(false)}
                  style={{ flex: 1, fontSize: '0.72rem', padding: '0.35rem', borderRadius: 6, background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                  {t('Nie')}
                </button>
              </div>
            ) : (
              <button onClick={() => setConfirmDelete(true)}
                style={{ display: 'block', width: '100%', textAlign: 'center', fontSize: '0.75rem', padding: '0.4rem', borderRadius: 6, background: 'transparent', color: '#ef4444', border: '1px solid #ef444440', cursor: 'pointer' }}>
                <Trash2 size={12} /> {t('Usuń')}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Col 3: step content */}
      <div className="editor-index-content">
        {!selected ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 1, flexDirection: 'column', color: 'var(--text-muted)', padding: '2rem' }}>
            <div style={{ fontSize: '3rem', marginBottom: '0.75rem' }}><Backpack size={42} /></div>
            <div style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.4rem' }}>{t('Wybierz podróż')}</div>
            <div style={{ fontSize: '0.85rem' }}>{t('lub utwórz nową klikając przycisk w panelu obok')}</div>
          </div>
        ) : (
          <div style={{ padding: '1.25rem 1.5rem', flex: 1, display: 'flex', flexDirection: 'column' }}>
            {renderStep()}
          </div>
        )}
      </div>
    </div>
  )
}
