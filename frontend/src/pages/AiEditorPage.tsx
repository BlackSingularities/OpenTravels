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
      <div style={{ width: 340, flexShrink: 0 }}>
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
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
          {filtered.map(travel => (
            <button
              key={travel.id}
              onClick={() => setSelectedId(travel.id)}
              style={{
                display: 'flex', flexDirection: 'column', gap: '0.4rem',
                padding: '0.75rem', borderRadius: '10px', textAlign: 'left',
                background: selectedId === travel.id ? 'var(--accent-primary)' : 'var(--bg-card)',
                border: `1px solid ${selectedId === travel.id ? 'var(--accent-primary)' : 'var(--border-color)'}`,
                color: selectedId === travel.id ? '#fff' : 'var(--text-primary)',
                cursor: 'pointer', transition: 'all 0.15s',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <div style={{
                  width: 32, height: 32, borderRadius: '6px', flexShrink: 0, overflow: 'hidden',
                  background: 'var(--bg-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: '1rem',
                }}>
                  {travel.coverThumbnail
                    ? <img src={imgUrl(travel.coverThumbnail)} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    : '🧳'}
                </div>
                <div style={{ fontWeight: 600, fontSize: '0.8rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1, minWidth: 0 }}>
                  {travel.name}
                </div>
              </div>
              <div style={{ fontSize: '0.7rem', opacity: 0.75 }}>
                {formatDateShort(travel.startDate)}
              </div>
            </button>
          ))}
        </div>
        {filtered.length === 0 && (
          <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)', fontSize: '0.875rem' }}>
            Brak wyników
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
