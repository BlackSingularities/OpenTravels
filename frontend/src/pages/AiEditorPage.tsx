import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { travelsApi } from '../api/travels'
import type { TravelSummary } from '../types'
import { queryKeys } from '../config/queryKeys'
import { imgUrl } from '../utils/imageUrl'
import AiTravelEditor from './editor/AiTravelEditor'

function formatDateShort(d: string) {
  if (!d) return ''
  const [y, m, day] = d.slice(0, 10).split('-')
  return `${day}-${m}-${y}`
}

export default function AiEditorPage() {
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)

  const { data: travels = [] } = useQuery({
    queryKey: queryKeys.travels.all(),
    queryFn: () => travelsApi.list(),
  })

  const filtered = useMemo(() => {
    const q = search.toLowerCase()
    return (travels as TravelSummary[]).filter(t =>
      !q || t.name.toLowerCase().includes(q) || t.countries.some(c => c.toLowerCase().includes(q))
    )
  }, [travels, search])

  const handleApplied = (savedId: string) => {
    setSelectedId(savedId)
    setRefreshKey(k => k + 1)
  }

  return (
    <div style={{ display: 'flex', gap: '1.5rem', padding: '1.5rem', alignItems: 'flex-start', minHeight: 0 }}>
      {/* Left: travel list */}
      <div style={{ width: 320, flexShrink: 0 }}>
        <input
          type="text"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Szukaj podróży..."
          style={{
            width: '100%', boxSizing: 'border-box',
            padding: '0.55rem 0.85rem', borderRadius: '8px',
            background: 'var(--bg-secondary)', border: '1px solid var(--border-color)',
            color: 'var(--text-primary)', fontSize: '0.875rem', outline: 'none',
            marginBottom: '0.75rem',
          }}
        />

        {filtered.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)', fontSize: '0.875rem' }}>
            Brak wyników
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {filtered.map(travel => (
              <div
                key={travel.id}
                style={{
                  display: 'flex', alignItems: 'center', gap: '1rem',
                  padding: '0.9rem 1rem', borderRadius: '12px',
                  background: 'var(--bg-card)', border: `1px solid ${selectedId === travel.id ? 'var(--accent-primary)' : 'var(--border-color)'}`,
                  transition: 'border-color 0.15s',
                }}
                onMouseEnter={e => { if (selectedId !== travel.id) e.currentTarget.style.borderColor = 'var(--accent-primary)' }}
                onMouseLeave={e => { if (selectedId !== travel.id) e.currentTarget.style.borderColor = 'var(--border-color)' }}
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
                  {/* Stats chips */}
                  <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.35rem', flexWrap: 'wrap' }}>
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
                  <button
                    onClick={() => setSelectedId(travel.id)}
                    title="Wybierz do edycji AI"
                    style={{
                      padding: '0.4rem 0.8rem', borderRadius: '7px',
                      background: selectedId === travel.id ? 'var(--accent-primary)' : 'var(--bg-secondary)',
                      border: selectedId === travel.id ? 'none' : '1px solid var(--border-color)',
                      color: selectedId === travel.id ? '#fff' : 'var(--text-primary)',
                      fontSize: '0.85rem', fontWeight: 600, cursor: 'pointer',
                      transition: 'all 0.15s',
                    }}
                  >
                    {selectedId === travel.id ? '✓ Wybrana' : 'Wybierz'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div style={{ marginTop: '0.75rem' }}>
          <Link
            to="/editor"
            style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', textDecoration: 'none' }}
          >
            ← Wróć do edytora
          </Link>
        </div>
      </div>

      {/* Right: AI editor */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <AiTravelEditor
          key={refreshKey}
          travelId={selectedId}
          isEditing={!!selectedId}
          onApplied={handleApplied}
        />
      </div>
    </div>
  )
}
