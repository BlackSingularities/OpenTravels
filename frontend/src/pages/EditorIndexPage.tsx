import { useState, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { travelsApi } from '../api/travels'
import { editorApi } from '../api/editor'
import type { TravelSummary } from '../types'
import { queryKeys } from '../config/queryKeys'
import { imgUrl } from '../utils/imageUrl'

function formatDateShort(d: string) {
  if (!d) return ''
  return new Date(d).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short', year: 'numeric' })
}

export default function EditorIndexPage() {
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [confirmId, setConfirmId] = useState<string | null>(null)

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

  const handleDelete = async (id: string) => {
    setDeletingId(id)
    try {
      await editorApi.deleteTravel(id)
      queryClient.invalidateQueries({ queryKey: queryKeys.travels.all() })
    } catch {
      alert('Błąd podczas usuwania podróży.')
    } finally {
      setDeletingId(null)
      setConfirmId(null)
    }
  }

  return (
    <div style={{ maxWidth: 860, margin: '0 auto', padding: '1.5rem 1rem' }}>

      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-primary)' }}>Edytor podróży</h1>
          <p style={{ margin: '0.25rem 0 0', color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
            Zarządzaj swoimi podróżami i dodawaj nowe
          </p>
        </div>
        <Link
          to="/travel/new"
          style={{
            display: 'inline-flex', alignItems: 'center', gap: '0.5rem',
            padding: '0.6rem 1.25rem', borderRadius: '10px',
            background: 'var(--accent-primary)', color: '#fff',
            fontWeight: 600, fontSize: '0.9rem', textDecoration: 'none',
            transition: 'opacity 0.15s',
          }}
          onMouseEnter={e => (e.currentTarget.style.opacity = '0.85')}
          onMouseLeave={e => (e.currentTarget.style.opacity = '1')}
        >
          + Nowa podróż
        </Link>
      </div>

      {/* Search */}
      <div style={{ marginBottom: '1rem' }}>
        <input
          type="text"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Szukaj podróży lub kraju..."
          style={{
            width: '100%', boxSizing: 'border-box',
            padding: '0.6rem 0.9rem', borderRadius: '8px',
            background: 'var(--bg-secondary)', border: '1px solid var(--border-color)',
            color: 'var(--text-primary)', fontSize: '0.9rem', outline: 'none',
          }}
        />
      </div>

      {/* List */}
      {isLoading ? (
        <div style={{ color: 'var(--text-secondary)', padding: '2rem', textAlign: 'center' }}>Ładowanie...</div>
      ) : filtered.length === 0 ? (
        <div style={{
          textAlign: 'center', padding: '3rem 1rem',
          border: '2px dashed var(--border-color)', borderRadius: '12px',
          color: 'var(--text-muted)', fontSize: '0.95rem',
        }}>
          {search ? 'Brak podróży pasujących do wyszukiwania.' : 'Nie masz jeszcze żadnych podróży.'}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {filtered.map(travel => (
            <div
              key={travel.id}
              style={{
                display: 'flex', alignItems: 'center', gap: '1rem',
                padding: '0.9rem 1rem', borderRadius: '12px',
                background: 'var(--bg-card)', border: '1px solid var(--border-color)',
                transition: 'border-color 0.15s',
              }}
              onMouseEnter={e => (e.currentTarget.style.borderColor = 'var(--accent-primary)')}
              onMouseLeave={e => (e.currentTarget.style.borderColor = 'var(--border-color)')}
            >
              {/* Cover or emoji */}
              <div style={{
                width: 52, height: 52, borderRadius: '8px', flexShrink: 0, overflow: 'hidden',
                background: 'var(--bg-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: '1.5rem',
              }}>
                {travel.coverThumbnail ? (
                  <img src={imgUrl(travel.coverThumbnail)} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : '🧳'}
              </div>

              {/* Info */}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: '0.95rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {travel.name}
                </div>
                <div style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginTop: '0.15rem' }}>
                  {formatDateShort(travel.startDate)} – {formatDateShort(travel.endDate)}
                  {travel.countries.length > 0 && (
                    <span style={{ marginLeft: '0.75rem', color: 'var(--text-muted)' }}>
                      {travel.countries.slice(0, 3).join(', ')}{travel.countries.length > 3 ? ` +${travel.countries.length - 3}` : ''}
                    </span>
                  )}
                </div>
              </div>

              {/* Stats chips */}
              <div style={{ display: 'flex', gap: '0.4rem', flexShrink: 0, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                {travel.durationDays > 0 && (
                  <span style={{ fontSize: '0.75rem', padding: '0.2rem 0.5rem', borderRadius: '20px', background: 'var(--bg-secondary)', color: 'var(--text-secondary)' }}>
                    📅 {travel.durationDays} dni
                  </span>
                )}
                {(travel.flightCount ?? 0) > 0 && (
                  <span style={{ fontSize: '0.75rem', padding: '0.2rem 0.5rem', borderRadius: '20px', background: 'var(--bg-secondary)', color: 'var(--text-secondary)' }}>
                    ✈️ {travel.flightCount}
                  </span>
                )}
                {(travel.photoCount ?? 0) > 0 && (
                  <span style={{ fontSize: '0.75rem', padding: '0.2rem 0.5rem', borderRadius: '20px', background: 'var(--bg-secondary)', color: 'var(--text-secondary)' }}>
                    📷 {travel.photoCount}
                  </span>
                )}
              </div>

              {/* Actions */}
              <div style={{ display: 'flex', gap: '0.4rem', flexShrink: 0 }}>
                <Link
                  to={`/travel/${travel.id}`}
                  title="Podgląd"
                  style={{
                    padding: '0.4rem 0.7rem', borderRadius: '7px',
                    background: 'var(--bg-secondary)', border: '1px solid var(--border-color)',
                    color: 'var(--text-secondary)', fontSize: '0.85rem', textDecoration: 'none',
                    transition: 'all 0.15s',
                  }}
                  onMouseEnter={e => { e.currentTarget.style.color = 'var(--text-primary)'; e.currentTarget.style.borderColor = 'var(--text-secondary)' }}
                  onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-secondary)'; e.currentTarget.style.borderColor = 'var(--border-color)' }}
                >
                  👁
                </Link>
                <Link
                  to={`/travel/${travel.id}/edit`}
                  title="Edytuj"
                  style={{
                    padding: '0.4rem 0.8rem', borderRadius: '7px',
                    background: 'var(--accent-primary)', border: 'none',
                    color: '#fff', fontSize: '0.85rem', fontWeight: 600, textDecoration: 'none',
                    transition: 'opacity 0.15s',
                  }}
                  onMouseEnter={e => (e.currentTarget.style.opacity = '0.85')}
                  onMouseLeave={e => (e.currentTarget.style.opacity = '1')}
                >
                  Edytuj
                </Link>

                {confirmId === travel.id ? (
                  <div style={{ display: 'flex', gap: '0.3rem', alignItems: 'center' }}>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Pewny?</span>
                    <button
                      onClick={() => handleDelete(travel.id)}
                      disabled={deletingId === travel.id}
                      style={{
                        padding: '0.4rem 0.7rem', borderRadius: '7px',
                        background: '#ef4444', border: 'none',
                        color: '#fff', fontSize: '0.8rem', cursor: 'pointer',
                      }}
                    >
                      {deletingId === travel.id ? '...' : 'Tak'}
                    </button>
                    <button
                      onClick={() => setConfirmId(null)}
                      style={{
                        padding: '0.4rem 0.7rem', borderRadius: '7px',
                        background: 'var(--bg-secondary)', border: '1px solid var(--border-color)',
                        color: 'var(--text-primary)', fontSize: '0.8rem', cursor: 'pointer',
                      }}
                    >
                      Nie
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => setConfirmId(travel.id)}
                    title="Usuń podróż"
                    style={{
                      padding: '0.4rem 0.7rem', borderRadius: '7px',
                      background: 'transparent', border: '1px solid var(--border-color)',
                      color: '#ef4444', fontSize: '0.85rem', cursor: 'pointer',
                      transition: 'all 0.15s',
                    }}
                    onMouseEnter={e => { e.currentTarget.style.background = '#ef4444'; e.currentTarget.style.color = '#fff' }}
                    onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = '#ef4444' }}
                  >
                    🗑
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
