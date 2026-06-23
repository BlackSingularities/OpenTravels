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
          {filtered.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '2rem 0', color: 'var(--text-muted)', fontSize: '0.8rem' }}>Brak wyników</div>
          ) : filtered.map(travel => (
            <button
              key={travel.id}
              onClick={() => setSelectedId(travel.id)}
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

      {/* Right: AI editor */}
      <div style={{ flex: 1, minWidth: 0, overflow: 'auto' }}>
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
