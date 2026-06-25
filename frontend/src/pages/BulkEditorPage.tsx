import { useState, useMemo } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Trash2, MoveRight, ChevronDown } from 'lucide-react'
import { bulkApi } from '../api/bulk'
import { travelsApi } from '../api/travels'
import { queryKeys } from '../config/queryKeys'

// ── Types ─────────────────────────────────────────────────────────────────────

interface TravelSummary { id: string; name: string }

type TabId = 'accommodations' | 'flights' | 'car-trips' | 'other-transports' | 'souvenirs' | 'timeline'

const TABS: { id: TabId; label: string; icon: string }[] = [
  { id: 'accommodations',   label: 'Noclegi',          icon: '🏨' },
  { id: 'flights',          label: 'Loty',             icon: '✈️' },
  { id: 'car-trips',        label: 'Samochód',         icon: '🚗' },
  { id: 'other-transports', label: 'Transport',        icon: '🚆' },
  { id: 'souvenirs',        label: 'Pamiątki',         icon: '🎁' },
  { id: 'timeline',         label: 'Aktywności',       icon: '🗺️' },
]

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtDate(d?: string) {
  if (!d) return '—'
  const s = d.slice(0, 10)
  const [y, m, day] = s.split('-')
  return `${day}.${m}.${y}`
}

function nightsBetween(checkIn?: string, checkOut?: string) {
  if (!checkIn || !checkOut) return null
  const d = Math.round((new Date(checkOut).getTime() - new Date(checkIn).getTime()) / 86400000)
  return d > 0 ? d : null
}

// ── Row-select helper: returns unique key per row ─────────────────────────────

function rowKey(tab: TabId, row: any): string {
  if (tab === 'accommodations') return `${row.travelId}::${row.id}`
  if (tab === 'timeline') return `${row.travelId}::${row.id}`
  return row.id
}

// ── Toolbar ───────────────────────────────────────────────────────────────────

function Toolbar({
  selected, travels, onDelete, onReassign, loading,
}: {
  selected: string[]
  travels: TravelSummary[]
  onDelete: () => void
  onReassign: (targetId: string) => void
  loading: boolean
}) {
  const [targetId, setTargetId] = useState('')
  if (!selected.length) return null
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: '0.75rem',
      padding: '0.5rem 0.75rem', borderRadius: 8, marginBottom: 8,
      background: 'color-mix(in srgb, var(--accent-primary) 8%, var(--bg-secondary))',
      border: '1px solid color-mix(in srgb, var(--accent-primary) 30%, transparent)',
      fontSize: '0.82rem', flexWrap: 'wrap',
    }}>
      <span style={{ fontWeight: 700, color: 'var(--accent-primary)' }}>
        Zaznaczono: {selected.length}
      </span>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginLeft: 'auto' }}>
        <div style={{ position: 'relative' }}>
          <select
            value={targetId}
            onChange={e => setTargetId(e.target.value)}
            style={{
              padding: '0.35rem 2rem 0.35rem 0.6rem', borderRadius: 6, fontSize: '0.8rem',
              background: 'var(--bg-secondary)', border: '1px solid var(--border-color)',
              color: 'var(--text-primary)', appearance: 'none', cursor: 'pointer', minWidth: 160,
            }}
          >
            <option value="">Przenieś do podróży…</option>
            {travels.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <ChevronDown size={13} style={{ position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', color: 'var(--text-muted)' }} />
        </div>
        <button
          onClick={() => targetId && onReassign(targetId)}
          disabled={!targetId || loading}
          style={{
            display: 'flex', alignItems: 'center', gap: 4,
            padding: '0.35rem 0.75rem', borderRadius: 6, fontSize: '0.8rem', fontWeight: 600,
            background: targetId ? 'var(--accent-primary)' : 'var(--bg-tertiary)',
            color: targetId ? '#fff' : 'var(--text-muted)',
            border: 'none', cursor: targetId ? 'pointer' : 'not-allowed',
          }}
        >
          <MoveRight size={13} /> Przenieś
        </button>
        <div style={{ width: 1, height: 20, background: 'var(--glass-border)' }} />
        <button
          onClick={onDelete}
          disabled={loading}
          style={{
            display: 'flex', alignItems: 'center', gap: 4,
            padding: '0.35rem 0.75rem', borderRadius: 6, fontSize: '0.8rem', fontWeight: 600,
            background: '#ef444420', color: '#ef4444',
            border: '1px solid #ef444440', cursor: 'pointer',
          }}
        >
          <Trash2 size={13} /> Usuń zaznaczone
        </button>
      </div>
    </div>
  )
}

// ── Table shell ───────────────────────────────────────────────────────────────

function Th({ children, w }: { children: React.ReactNode; w?: string }) {
  return (
    <th style={{
      padding: '0.4rem 0.65rem', textAlign: 'left', fontWeight: 700, fontSize: '0.72rem',
      color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em',
      borderBottom: '1px solid var(--border-color)', whiteSpace: 'nowrap',
      width: w,
    }}>{children}</th>
  )
}

function Td({ children, muted, mono }: { children: React.ReactNode; muted?: boolean; mono?: boolean }) {
  return (
    <td style={{
      padding: '0.45rem 0.65rem', fontSize: '0.82rem',
      color: muted ? 'var(--text-muted)' : 'var(--text-primary)',
      fontFamily: mono ? 'monospace' : undefined,
      borderBottom: '1px solid var(--border-color)',
      maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
    }}>{children}</td>
  )
}

// ── Travel badge ──────────────────────────────────────────────────────────────

function TravelBadge({ name }: { name: string }) {
  return (
    <span style={{
      display: 'inline-block', padding: '2px 8px', borderRadius: 99,
      background: 'color-mix(in srgb, var(--accent-primary) 12%, transparent)',
      color: 'var(--accent-primary)', fontSize: '0.72rem', fontWeight: 600,
      whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 160,
    }}>{name}</span>
  )
}

// ── Per-tab tables ────────────────────────────────────────────────────────────

function AccommodationsTable({ rows, selected, onToggle, onToggleAll }: TableProps) {
  const allSelected = rows.length > 0 && rows.every(r => selected.has(rowKey('accommodations', r)))
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead><tr>
        <Th w="32px"><input type="checkbox" checked={allSelected} onChange={e => onToggleAll(e.target.checked)} /></Th>
        <Th>Obiekt</Th><Th>Miasto</Th><Th>Check-in</Th><Th>Check-out</Th><Th w="52px">Noce</Th><Th>Podróż</Th>
      </tr></thead>
      <tbody>{rows.map(r => {
        const key = rowKey('accommodations', r)
        return (
          <tr key={key} style={{ background: selected.has(key) ? 'color-mix(in srgb, var(--accent-primary) 6%, transparent)' : undefined }}>
            <Td><input type="checkbox" checked={selected.has(key)} onChange={() => onToggle(key)} /></Td>
            <Td>{r.name ?? r.hotelName ?? '—'}</Td>
            <Td muted>{r.city ?? r.location ?? '—'}</Td>
            <Td muted>{fmtDate(r.checkIn)}</Td>
            <Td muted>{fmtDate(r.checkOut)}</Td>
            <Td muted mono>{nightsBetween(r.checkIn, r.checkOut) ?? '—'}</Td>
            <Td><TravelBadge name={r.travelName} /></Td>
          </tr>
        )
      })}</tbody>
    </table>
  )
}

function FlightsTable({ rows, selected, onToggle, onToggleAll }: TableProps) {
  const allSelected = rows.length > 0 && rows.every(r => selected.has(rowKey('flights', r)))
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead><tr>
        <Th w="32px"><input type="checkbox" checked={allSelected} onChange={e => onToggleAll(e.target.checked)} /></Th>
        <Th>Linia</Th><Th>Nr lotu</Th><Th>Z</Th><Th>Do</Th><Th>Data</Th><Th>Dystans</Th><Th>Podróż</Th>
      </tr></thead>
      <tbody>{rows.map(r => {
        const key = rowKey('flights', r)
        const from = typeof r.from === 'object' ? (r.from?.city ?? r.from?.iata ?? '') : (r.from ?? '')
        const to = typeof r.to === 'object' ? (r.to?.city ?? r.to?.iata ?? '') : (r.to ?? '')
        return (
          <tr key={key} style={{ background: selected.has(key) ? 'color-mix(in srgb, var(--accent-primary) 6%, transparent)' : undefined }}>
            <Td><input type="checkbox" checked={selected.has(key)} onChange={() => onToggle(key)} /></Td>
            <Td>{r.airline ?? '—'}</Td>
            <Td mono muted>{r.flightNumber ?? '—'}</Td>
            <Td>{from || '—'}</Td>
            <Td>{to || '—'}</Td>
            <Td muted>{fmtDate(r.date ?? r.departureDate)}</Td>
            <Td muted mono>{r.distance ? `${Math.round(r.distance)} km` : '—'}</Td>
            <Td><TravelBadge name={r.travelName} /></Td>
          </tr>
        )
      })}</tbody>
    </table>
  )
}

function CarTripsTable({ rows, selected, onToggle, onToggleAll }: TableProps) {
  const allSelected = rows.length > 0 && rows.every(r => selected.has(rowKey('car-trips', r)))
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead><tr>
        <Th w="32px"><input type="checkbox" checked={allSelected} onChange={e => onToggleAll(e.target.checked)} /></Th>
        <Th>Z</Th><Th>Do</Th><Th>Data</Th><Th>Dystans</Th><Th>Podróż</Th>
      </tr></thead>
      <tbody>{rows.map(r => {
        const key = rowKey('car-trips', r)
        return (
          <tr key={key} style={{ background: selected.has(key) ? 'color-mix(in srgb, var(--accent-primary) 6%, transparent)' : undefined }}>
            <Td><input type="checkbox" checked={selected.has(key)} onChange={() => onToggle(key)} /></Td>
            <Td>{r.from ?? '—'}</Td>
            <Td>{r.to ?? '—'}</Td>
            <Td muted>{fmtDate(r.date ?? r.startDate)}</Td>
            <Td muted mono>{r.distance ? `${Math.round(r.distance)} km` : '—'}</Td>
            <Td><TravelBadge name={r.travelName} /></Td>
          </tr>
        )
      })}</tbody>
    </table>
  )
}

function OtherTransportsTable({ rows, selected, onToggle, onToggleAll }: TableProps) {
  const allSelected = rows.length > 0 && rows.every(r => selected.has(rowKey('other-transports', r)))
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead><tr>
        <Th w="32px"><input type="checkbox" checked={allSelected} onChange={e => onToggleAll(e.target.checked)} /></Th>
        <Th>Typ</Th><Th>Z</Th><Th>Do</Th><Th>Data</Th><Th>Dystans</Th><Th>Podróż</Th>
      </tr></thead>
      <tbody>{rows.map(r => {
        const key = rowKey('other-transports', r)
        const TYPE_LABELS: Record<string, string> = {
          train: 'Pociąg', bus: 'Autobus', ferry: 'Prom', metro: 'Metro',
          tram: 'Tramwaj', taxi: 'Taksówka', bicycle: 'Rower', other: 'Inne',
        }
        return (
          <tr key={key} style={{ background: selected.has(key) ? 'color-mix(in srgb, var(--accent-primary) 6%, transparent)' : undefined }}>
            <Td><input type="checkbox" checked={selected.has(key)} onChange={() => onToggle(key)} /></Td>
            <Td>{TYPE_LABELS[r.type] ?? r.type ?? '—'}</Td>
            <Td>{r.from ?? '—'}</Td>
            <Td>{r.to ?? '—'}</Td>
            <Td muted>{fmtDate(r.date ?? r.startDate)}</Td>
            <Td muted mono>{r.distance ? `${Math.round(r.distance)} km` : '—'}</Td>
            <Td><TravelBadge name={r.travelName} /></Td>
          </tr>
        )
      })}</tbody>
    </table>
  )
}

function SouvenirsTable({ rows, selected, onToggle, onToggleAll }: TableProps) {
  const allSelected = rows.length > 0 && rows.every(r => selected.has(rowKey('souvenirs', r)))
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead><tr>
        <Th w="32px"><input type="checkbox" checked={allSelected} onChange={e => onToggleAll(e.target.checked)} /></Th>
        <Th>Nazwa</Th><Th>Kraj</Th><Th>Cena</Th><Th>Podróż</Th>
      </tr></thead>
      <tbody>{rows.map(r => {
        const key = rowKey('souvenirs', r)
        return (
          <tr key={key} style={{ background: selected.has(key) ? 'color-mix(in srgb, var(--accent-primary) 6%, transparent)' : undefined }}>
            <Td><input type="checkbox" checked={selected.has(key)} onChange={() => onToggle(key)} /></Td>
            <Td>{r.name ?? '—'}</Td>
            <Td muted>{r.country ?? '—'}</Td>
            <Td muted mono>{r.price != null ? `${r.price} ${r.currency ?? ''}`.trim() : '—'}</Td>
            <Td><TravelBadge name={r.travelName} /></Td>
          </tr>
        )
      })}</tbody>
    </table>
  )
}

function TimelineTable({ rows, selected, onToggle, onToggleAll }: TableProps) {
  const allSelected = rows.length > 0 && rows.every(r => selected.has(rowKey('timeline', r)))
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead><tr>
        <Th w="32px"><input type="checkbox" checked={allSelected} onChange={e => onToggleAll(e.target.checked)} /></Th>
        <Th>Nazwa</Th><Th>Kategoria</Th><Th>Lokalizacja</Th><Th>Data</Th><Th>Podróż</Th>
      </tr></thead>
      <tbody>{rows.map(r => {
        const key = rowKey('timeline', r)
        return (
          <tr key={key} style={{ background: selected.has(key) ? 'color-mix(in srgb, var(--accent-primary) 6%, transparent)' : undefined }}>
            <Td><input type="checkbox" checked={selected.has(key)} onChange={() => onToggle(key)} /></Td>
            <Td>{r.name ?? r.title ?? '—'}</Td>
            <Td muted>{r.category ?? r.transportType ?? '—'}</Td>
            <Td muted>{r.location ?? '—'}</Td>
            <Td muted>{fmtDate(r.date)}</Td>
            <Td><TravelBadge name={r.travelName} /></Td>
          </tr>
        )
      })}</tbody>
    </table>
  )
}

interface TableProps {
  rows: any[]
  selected: Set<string>
  onToggle: (key: string) => void
  onToggleAll: (checked: boolean) => void
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function BulkEditorPage() {
  const qc = useQueryClient()
  const [activeTab, setActiveTab] = useState<TabId>('accommodations')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(false)
  const [search, setSearch] = useState('')

  const { data: travels = [] } = useQuery<TravelSummary[]>({
    queryKey: queryKeys.travels.all(),
    queryFn: () => travelsApi.list(),
    select: (data: any[]) => data.map(t => ({ id: t.id, name: t.name })),
  })

  const qKey = ['bulk', activeTab]
  const fetcher = {
    'accommodations':   bulkApi.accommodations,
    'flights':          bulkApi.flights,
    'car-trips':        bulkApi.carTrips,
    'other-transports': bulkApi.otherTransports,
    'souvenirs':        bulkApi.souvenirs,
    'timeline':         bulkApi.timeline,
  }[activeTab]

  const { data: rows = [], isLoading } = useQuery<any[]>({
    queryKey: qKey,
    queryFn: fetcher,
  })

  const filteredRows = useMemo(() => {
    if (!search.trim()) return rows
    const q = search.toLowerCase()
    return rows.filter(r =>
      JSON.stringify(r).toLowerCase().includes(q)
    )
  }, [rows, search])

  const toggle = (key: string) => setSelected(s => {
    const next = new Set(s)
    next.has(key) ? next.delete(key) : next.add(key)
    return next
  })

  const toggleAll = (checked: boolean) => {
    setSelected(checked ? new Set(filteredRows.map(r => rowKey(activeTab, r))) : new Set())
  }

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: qKey })
    qc.invalidateQueries({ queryKey: queryKeys.travels.all() })
    setSelected(new Set())
  }

  const handleDelete = async () => {
    if (!selected.size) return
    setLoading(true)
    try {
      const ids = [...selected]
      if (activeTab === 'flights')          await bulkApi.deleteFlights(ids)
      else if (activeTab === 'car-trips')   await bulkApi.deleteCarTrips(ids)
      else if (activeTab === 'other-transports') await bulkApi.deleteOtherTransports(ids)
      else if (activeTab === 'souvenirs')   await bulkApi.deleteSouvenirs(ids)
      else if (activeTab === 'accommodations') {
        const items = [...selected].map(k => {
          const [travel_id, acc_id] = k.split('::')
          return { travel_id, acc_id }
        })
        await bulkApi.deleteAccommodations(items)
      } else if (activeTab === 'timeline') {
        const items = [...selected].map(k => {
          const [travel_id, event_id] = k.split('::')
          return { travel_id, event_id }
        })
        await bulkApi.deleteTimeline(items)
      }
      invalidate()
    } finally {
      setLoading(false)
    }
  }

  const handleReassign = async (targetId: string) => {
    if (!selected.size || !targetId) return
    setLoading(true)
    try {
      const ids = [...selected]
      if (activeTab === 'flights')          await bulkApi.reassignFlights(ids, targetId)
      else if (activeTab === 'car-trips')   await bulkApi.reassignCarTrips(ids, targetId)
      else if (activeTab === 'other-transports') await bulkApi.reassignOtherTransports(ids, targetId)
      else if (activeTab === 'souvenirs')   await bulkApi.reassignSouvenirs(ids, targetId)
      else if (activeTab === 'accommodations') {
        const items = ids.map(k => { const [travel_id, acc_id] = k.split('::'); return { travel_id, acc_id } })
        await bulkApi.reassignAccommodations(items, targetId)
      } else if (activeTab === 'timeline') {
        const items = ids.map(k => { const [travel_id, event_id] = k.split('::'); return { travel_id, event_id } })
        await bulkApi.reassignTimeline(items, targetId)
      }
      invalidate()
    } finally {
      setLoading(false)
    }
  }

  // Clear selection when switching tabs
  const switchTab = (id: TabId) => {
    setActiveTab(id)
    setSelected(new Set())
    setSearch('')
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>

      {/* Tab cards */}
      <div style={{
        display: 'flex', gap: '0.4rem', padding: '0.75rem 1rem 0',
        borderBottom: '1px solid var(--border-color)',
        background: 'var(--bg-primary)', flexShrink: 0,
      }}>
        {TABS.map(tab => (
          <button
            key={tab.id}
            onClick={() => switchTab(tab.id)}
            style={{
              display: 'flex', alignItems: 'center', gap: 6,
              padding: '0.5rem 1rem', borderRadius: '8px 8px 0 0',
              background: activeTab === tab.id ? 'var(--bg-secondary)' : 'transparent',
              border: `1px solid ${activeTab === tab.id ? 'var(--border-color)' : 'transparent'}`,
              borderBottom: activeTab === tab.id ? '1px solid var(--bg-secondary)' : '1px solid transparent',
              marginBottom: activeTab === tab.id ? -1 : 0,
              color: activeTab === tab.id ? 'var(--accent-primary)' : 'var(--text-secondary)',
              fontWeight: activeTab === tab.id ? 700 : 500,
              fontSize: '0.82rem', cursor: 'pointer', transition: 'all 0.12s',
            }}
          >
            <span>{tab.icon}</span>
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* Toolbar + table */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '0.75rem 1rem' }}>

        {/* Search */}
        <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.5rem', alignItems: 'center' }}>
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Szukaj..."
            style={{
              flex: 1, maxWidth: 280,
              padding: '0.4rem 0.65rem', borderRadius: 6, fontSize: '0.8rem',
              background: 'var(--bg-secondary)', border: '1px solid var(--border-color)',
              color: 'var(--text-primary)', outline: 'none',
            }}
          />
          <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            {filteredRows.length} {filteredRows.length === 1 ? 'element' : 'elementów'}
          </span>
        </div>

        <Toolbar
          selected={[...selected]}
          travels={travels}
          onDelete={handleDelete}
          onReassign={handleReassign}
          loading={loading}
        />

        {isLoading ? (
          <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
            Ładowanie…
          </div>
        ) : filteredRows.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
            Brak danych
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            {activeTab === 'accommodations'   && <AccommodationsTable   rows={filteredRows} selected={selected} onToggle={toggle} onToggleAll={toggleAll} />}
            {activeTab === 'flights'          && <FlightsTable          rows={filteredRows} selected={selected} onToggle={toggle} onToggleAll={toggleAll} />}
            {activeTab === 'car-trips'        && <CarTripsTable         rows={filteredRows} selected={selected} onToggle={toggle} onToggleAll={toggleAll} />}
            {activeTab === 'other-transports' && <OtherTransportsTable  rows={filteredRows} selected={selected} onToggle={toggle} onToggleAll={toggleAll} />}
            {activeTab === 'souvenirs'        && <SouvenirsTable        rows={filteredRows} selected={selected} onToggle={toggle} onToggleAll={toggleAll} />}
            {activeTab === 'timeline'         && <TimelineTable         rows={filteredRows} selected={selected} onToggle={toggle} onToggleAll={toggleAll} />}
          </div>
        )}
      </div>
    </div>
  )
}
