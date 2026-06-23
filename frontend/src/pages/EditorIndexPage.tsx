import { useState, useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { travelsApi } from '../api/travels'
import { editorApi } from '../api/editor'
import type { TravelSummary } from '../types'
import { queryKeys } from '../config/queryKeys'
import { imgUrl } from '../utils/imageUrl'

function formatDateShort(d: string) {
  if (!d) return ''
  const [y, m, day] = d.slice(0, 10).split('-')
  return `${day}-${m}-${y}`
}

export default function EditorIndexPage() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const { data: travels = [], isLoading } = useQuery({
    queryKey: queryKeys.travels.all(),
    queryFn: () => travelsApi.list(),
  })

  const filtered = useMemo(() => {
    const q = search.toLowerCase()
    return (travels as TravelSummary[]).filter(t =>
      !q || t.name.toLowerCase().includes(q) || t.countries.some(c => c.toLowerCase().includes(q))
    )
  }, [travels, search])

  const selected = (travels as TravelSummary[]).find(t => t.id === selectedId) ?? null

  const handleDelete = async () => {
    if (!selectedId) return
    setDeletingId(selectedId)
    try {
      await editorApi.deleteTravel(selectedId)
      queryClient.invalidateQueries({ queryKey: queryKeys.travels.all() })
      setSelectedId(null)
    } catch {
      alert('Błąd podczas usuwania podróży.')
    } finally {
      setDeletingId(null)
      setConfirmDelete(false)
    }
  }

  return (
    <div style={{ display: 'flex', flex: 1, minHeight: 0, overflow: 'hidden' }}>

      {/* Left sidebar */}
      <div style={{
        width: 300, flexShrink: 0,
        borderRight: '1px solid var(--border-color)',
        display: 'flex', flexDirection: 'column',
        overflow: 'hidden',
      }}>
        {/* New travel button */}
        <div style={{ padding: '0.75rem 0.75rem 0.5rem' }}>
          <Link
            to="/travel/new"
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem',
              width: '100%', padding: '0.55rem', borderRadius: '8px',
              background: 'var(--accent-primary)', color: '#fff',
              fontWeight: 600, fontSize: '0.875rem', textDecoration: 'none',
              transition: 'opacity 0.15s',
            }}
            onMouseEnter={e => (e.currentTarget.style.opacity = '0.85')}
            onMouseLeave={e => (e.currentTarget.style.opacity = '1')}
          >
            + Nowa podróż
          </Link>
        </div>

        {/* Search */}
        <div style={{ padding: '0 0.75rem 0.5rem' }}>
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Szukaj podróży..."
            style={{
              width: '100%', boxSizing: 'border-box',
              padding: '0.45rem 0.75rem', borderRadius: '8px',
              background: 'var(--bg-secondary)', border: '1px solid var(--border-color)',
              color: 'var(--text-primary)', fontSize: '0.8rem', outline: 'none',
            }}
          />
        </div>

        {/* Travel list */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '0 0.75rem 0.75rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
          {isLoading ? (
            <div style={{ color: 'var(--text-muted)', fontSize: '0.8rem', textAlign: 'center', padding: '2rem 0' }}>Ładowanie...</div>
          ) : filtered.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '2rem 0', color: 'var(--text-muted)', fontSize: '0.8rem' }}>Brak wyników</div>
          ) : filtered.map(travel => (
            <button
              key={travel.id}
              onClick={() => { setSelectedId(travel.id); setConfirmDelete(false) }}
              style={{
                display: 'flex', alignItems: 'center', gap: '0.65rem',
                padding: '0.6rem 0.75rem', borderRadius: '10px', textAlign: 'left',
                background: selectedId === travel.id ? 'color-mix(in srgb, var(--accent-primary) 12%, transparent)' : 'var(--bg-card)',
                border: `1px solid ${selectedId === travel.id ? 'var(--accent-primary)' : 'var(--border-color)'}`,
                color: 'var(--text-primary)', cursor: 'pointer', transition: 'all 0.15s',
                width: '100%',
              }}
            >
              <div style={{
                width: 38, height: 38, borderRadius: '6px', flexShrink: 0, overflow: 'hidden',
                background: 'var(--bg-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: '1.1rem',
              }}>
                {travel.coverThumbnail
                  ? <img src={imgUrl(travel.coverThumbnail)} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  : '🧳'}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: '0.85rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {travel.name}
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                  {formatDateShort(travel.startDate)}
                  {travel.countries.length > 0 && ` · ${travel.countries[0]}`}
                </div>
              </div>
              {selectedId === travel.id && (
                <div style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--accent-primary)', flexShrink: 0 }} />
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Right: detail / actions */}
      <div style={{ flex: 1, minWidth: 0, overflow: 'auto', display: 'flex', alignItems: selected ? 'flex-start' : 'center', justifyContent: selected ? 'flex-start' : 'center' }}>
        {!selected ? (
          <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '2rem' }}>
            <div style={{ fontSize: '3rem', marginBottom: '0.75rem' }}>🧳</div>
            <div style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.4rem' }}>Wybierz podróż</div>
            <div style={{ fontSize: '0.85rem' }}>lub utwórz nową klikając przycisk powyżej</div>
          </div>
        ) : (
          <div style={{ padding: '1.5rem', width: '100%', maxWidth: 680 }}>
            {/* Cover */}
            {selected.coverImage && (
              <div style={{ width: '100%', height: 200, borderRadius: 12, overflow: 'hidden', marginBottom: '1.25rem' }}>
                <img src={imgUrl(selected.coverImage)} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              </div>
            )}

            {/* Title */}
            <h2 style={{ margin: '0 0 0.25rem', fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-primary)' }}>
              {selected.name}
            </h2>
            <div style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', marginBottom: '1rem' }}>
              {formatDateShort(selected.startDate)} – {formatDateShort(selected.endDate)}
              {selected.countries.length > 0 && ` · ${selected.countries.join(', ')}`}
            </div>

            {/* Stats chips */}
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '1.5rem' }}>
              {selected.durationDays > 0 && (
                <span style={{ fontSize: '0.8rem', padding: '0.25rem 0.65rem', borderRadius: 20, background: 'var(--bg-secondary)', color: 'var(--text-secondary)' }}>
                  📅 {selected.durationDays} dni
                </span>
              )}
              {(selected.flightCount ?? 0) > 0 && (
                <span style={{ fontSize: '0.8rem', padding: '0.25rem 0.65rem', borderRadius: 20, background: 'var(--bg-secondary)', color: 'var(--text-secondary)' }}>
                  ✈️ {selected.flightCount} lotów
                </span>
              )}
              {(selected.photoCount ?? 0) > 0 && (
                <span style={{ fontSize: '0.8rem', padding: '0.25rem 0.65rem', borderRadius: 20, background: 'var(--bg-secondary)', color: 'var(--text-secondary)' }}>
                  📷 {selected.photoCount} zdjęć
                </span>
              )}
              {(selected.accommodationCount ?? 0) > 0 && (
                <span style={{ fontSize: '0.8rem', padding: '0.25rem 0.65rem', borderRadius: 20, background: 'var(--bg-secondary)', color: 'var(--text-secondary)' }}>
                  🏨 {selected.accommodationCount} noclegów
                </span>
              )}
            </div>

            {/* Actions */}
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
              <Link
                to={`/travel/${selected.id}/edit`}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: '0.4rem',
                  padding: '0.6rem 1.25rem', borderRadius: 8,
                  background: 'var(--accent-primary)', color: '#fff',
                  fontWeight: 600, fontSize: '0.9rem', textDecoration: 'none',
                  transition: 'opacity 0.15s',
                }}
                onMouseEnter={e => (e.currentTarget.style.opacity = '0.85')}
                onMouseLeave={e => (e.currentTarget.style.opacity = '1')}
              >
                ✏️ Edytuj
              </Link>
              <Link
                to={`/travel/${selected.id}`}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: '0.4rem',
                  padding: '0.6rem 1.25rem', borderRadius: 8,
                  background: 'var(--bg-secondary)', color: 'var(--text-primary)',
                  border: '1px solid var(--border-color)',
                  fontWeight: 600, fontSize: '0.9rem', textDecoration: 'none',
                  transition: 'all 0.15s',
                }}
              >
                👁 Podgląd
              </Link>
              <button
                onClick={() => navigate(`/editor/ai?travel=${selected.id}`)}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: '0.4rem',
                  padding: '0.6rem 1.25rem', borderRadius: 8,
                  background: 'var(--bg-secondary)', color: 'var(--text-primary)',
                  border: '1px solid var(--border-color)',
                  fontWeight: 600, fontSize: '0.9rem', cursor: 'pointer',
                  transition: 'all 0.15s',
                }}
              >
                🤖 Edytor AI
              </button>

              {/* Delete */}
              <div style={{ marginLeft: 'auto' }}>
                {confirmDelete ? (
                  <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Na pewno?</span>
                    <button
                      onClick={handleDelete}
                      disabled={!!deletingId}
                      style={{ padding: '0.5rem 0.9rem', borderRadius: 8, background: '#ef4444', border: 'none', color: '#fff', fontWeight: 600, fontSize: '0.85rem', cursor: 'pointer' }}
                    >
                      {deletingId ? '...' : 'Tak, usuń'}
                    </button>
                    <button
                      onClick={() => setConfirmDelete(false)}
                      style={{ padding: '0.5rem 0.9rem', borderRadius: 8, background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', fontWeight: 600, fontSize: '0.85rem', cursor: 'pointer' }}
                    >
                      Anuluj
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => setConfirmDelete(true)}
                    style={{ padding: '0.6rem 1rem', borderRadius: 8, background: 'transparent', border: '1px solid var(--border-color)', color: '#ef4444', fontWeight: 600, fontSize: '0.85rem', cursor: 'pointer', transition: 'all 0.15s' }}
                    onMouseEnter={e => { e.currentTarget.style.background = '#ef4444'; e.currentTarget.style.color = '#fff' }}
                    onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = '#ef4444' }}
                  >
                    🗑 Usuń
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
