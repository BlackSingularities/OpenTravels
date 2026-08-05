import { useState, useMemo, Fragment } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Trash2, MoveRight, ChevronDown, Pencil, Check, X } from 'lucide-react'
import { bulkApi } from '../api/bulk'
import { editorApi } from '../api/editor'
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
  { id: 'souvenirs',        label: 'Zakupy',           icon: '🛍️' },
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

function rowKey(tab: TabId, row: any): string {
  if (tab === 'accommodations') return `${row.travelId}::${row.id}`
  if (tab === 'timeline') return `${row.travelId}::${row.id}`
  return row.id
}

// ── Edit state ────────────────────────────────────────────────────────────────

interface EditState {
  key: string
  original: Record<string, any>
  fields: Record<string, string>
}

// ── Input helpers ─────────────────────────────────────────────────────────────

function EF({ label, name, value, onChange, type = 'text', options }: {
  label: string; name: string; value: string; onChange: (n: string, v: string) => void
  type?: string; options?: { value: string; label: string }[]
}) {
  const base: React.CSSProperties = {
    padding: '0.3rem 0.5rem', borderRadius: 5, fontSize: '0.78rem',
    background: 'var(--bg-primary)', border: '1px solid var(--border-color)',
    color: 'var(--text-primary)', width: '100%', outline: 'none', boxSizing: 'border-box',
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: 1, minWidth: 80 }}>
      <label style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em' }}>{label}</label>
      {options ? (
        <select style={base} value={value} onChange={e => onChange(name, e.target.value)}>
          {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      ) : (
        <input type={type} style={base} value={value} onChange={e => onChange(name, e.target.value)} />
      )}
    </div>
  )
}

function EditRow({
  colCount, editState, onSave, onCancel, saving, tab,
}: {
  colCount: number; editState: EditState; onSave: () => void; onCancel: () => void; saving: boolean; tab: TabId
}) {
  const { fields } = editState

  const OTHER_TYPES = [
    { value: 'train', label: 'Pociąg' }, { value: 'bus', label: 'Autobus' },
    { value: 'ferry', label: 'Prom' }, { value: 'metro', label: 'Metro' },
    { value: 'tram', label: 'Tramwaj' }, { value: 'taxi', label: 'Taksówka' },
    { value: 'bicycle', label: 'Rower' }, { value: 'other', label: 'Inne' },
  ]

  const patch = (n: string, v: string) => editState.fields = { ...fields, [n]: v }

  return (
    <tr>
      <td colSpan={colCount} style={{
        padding: '0.6rem 0.75rem', background: 'color-mix(in srgb, var(--accent-primary) 5%, var(--bg-secondary))',
        borderBottom: '2px solid var(--accent-primary)',
      }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'flex-end' }}>

          {tab === 'flights' && <>
            <EF label="Linia" name="airline" value={fields.airline ?? ''} onChange={patch} />
            <EF label="Nr lotu" name="flightNumber" value={fields.flightNumber ?? ''} onChange={patch} />
            <EF label="Data" name="date" value={fields.date ?? ''} onChange={patch} type="date" />
            <EF label="Z (miasto)" name="fromCity" value={fields.fromCity ?? ''} onChange={patch} />
            <EF label="Do (miasto)" name="toCity" value={fields.toCity ?? ''} onChange={patch} />
            <EF label="Km" name="distance" value={fields.distance ?? ''} onChange={patch} type="number" />
          </>}

          {tab === 'car-trips' && <>
            <EF label="Skąd" name="from" value={fields.from ?? ''} onChange={patch} />
            <EF label="Dokąd" name="to" value={fields.to ?? ''} onChange={patch} />
            <EF label="Data" name="date" value={(fields.date ?? fields.startDate ?? '').slice(0, 10)} onChange={patch} type="date" />
            <EF label="Km" name="distance" value={fields.distance ?? ''} onChange={patch} type="number" />
          </>}

          {tab === 'other-transports' && <>
            <EF label="Typ" name="type" value={fields.type ?? ''} onChange={patch} options={OTHER_TYPES} />
            <EF label="Skąd" name="from" value={fields.from ?? ''} onChange={patch} />
            <EF label="Dokąd" name="to" value={fields.to ?? ''} onChange={patch} />
            <EF label="Data" name="date" value={(fields.date ?? fields.startDate ?? '').slice(0, 10)} onChange={patch} type="date" />
            <EF label="Km" name="distance" value={fields.distance ?? ''} onChange={patch} type="number" />
          </>}

          {tab === 'souvenirs' && <>
            <EF label="Nazwa" name="name" value={fields.name ?? ''} onChange={patch} />
            <EF label="Kraj" name="country" value={fields.country ?? ''} onChange={patch} />
            <EF label="Cena" name="price" value={fields.price ?? ''} onChange={patch} type="number" />
            <EF label="Waluta" name="currency" value={fields.currency ?? ''} onChange={patch} />
          </>}

          {tab === 'accommodations' && <>
            <EF label="Obiekt" name="name" value={fields.name ?? fields.hotelName ?? ''} onChange={patch} />
            <EF label="Miasto" name="city" value={fields.city ?? fields.location ?? ''} onChange={patch} />
            <EF label="Check-in" name="checkIn" value={(fields.checkIn ?? '').slice(0, 10)} onChange={patch} type="date" />
            <EF label="Check-out" name="checkOut" value={(fields.checkOut ?? '').slice(0, 10)} onChange={patch} type="date" />
          </>}

          {tab === 'timeline' && <>
            <EF label="Nazwa" name="name" value={fields.name ?? fields.title ?? ''} onChange={patch} />
            <EF label="Kategoria" name="category" value={fields.category ?? ''} onChange={patch} />
            <EF label="Lokalizacja" name="location" value={fields.location ?? ''} onChange={patch} />
            <EF label="Data" name="date" value={(fields.date ?? '').slice(0, 10)} onChange={patch} type="date" />
          </>}

          <div style={{ display: 'flex', gap: 4, alignSelf: 'flex-end', marginLeft: 'auto' }}>
            <button
              onClick={onSave}
              disabled={saving}
              style={{
                display: 'flex', alignItems: 'center', gap: 4,
                padding: '0.35rem 0.75rem', borderRadius: 6, fontSize: '0.8rem', fontWeight: 700,
                background: 'var(--accent-primary)', color: '#fff', border: 'none', cursor: 'pointer',
              }}
            >
              <Check size={13} /> Zapisz
            </button>
            <button
              onClick={onCancel}
              style={{
                display: 'flex', alignItems: 'center', gap: 4,
                padding: '0.35rem 0.75rem', borderRadius: 6, fontSize: '0.8rem',
                background: 'var(--bg-tertiary)', color: 'var(--text-secondary)',
                border: '1px solid var(--border-color)', cursor: 'pointer',
              }}
            >
              <X size={13} /> Anuluj
            </button>
          </div>
        </div>
      </td>
    </tr>
  )
}

// ── Toolbar ───────────────────────────────────────────────────────────────────

function Toolbar({
  selected, travels, onDelete, onReassign, loading,
}: {
  selected: string[]; travels: TravelSummary[]
  onDelete: () => void; onReassign: (targetId: string) => void; loading: boolean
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
      <span style={{ fontWeight: 700, color: 'var(--accent-primary)' }}>Zaznaczono: {selected.length}</span>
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
            background: '#ef444420', color: '#ef4444', border: '1px solid #ef444440', cursor: 'pointer',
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
      borderBottom: '1px solid var(--border-color)', whiteSpace: 'nowrap', width: w,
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
      maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
    }}>{children}</td>
  )
}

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

function EditBtn({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={e => { e.stopPropagation(); onClick() }}
      title="Edytuj"
      style={{
        padding: '0.15rem 0.35rem', borderRadius: 4, fontSize: '0.72rem',
        background: 'transparent', border: '1px solid var(--border-color)',
        color: 'var(--text-muted)', cursor: 'pointer', display: 'flex', alignItems: 'center',
      }}
    >
      <Pencil size={11} />
    </button>
  )
}

// ── Per-tab tables ────────────────────────────────────────────────────────────

interface TableProps {
  rows: any[]; selected: Set<string>; tab: TabId
  editState: EditState | null; saving: boolean
  onToggle: (key: string) => void; onToggleAll: (checked: boolean) => void
  onEditStart: (key: string, row: any) => void
  onEditSave: () => void; onEditCancel: () => void
}

function AccommodationsTable({ rows, selected, tab, editState, saving, onToggle, onToggleAll, onEditStart, onEditSave, onEditCancel }: TableProps) {
  const allSelected = rows.length > 0 && rows.every(r => selected.has(rowKey(tab, r)))
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead><tr>
        <Th w="32px"><input type="checkbox" checked={allSelected} onChange={e => onToggleAll(e.target.checked)} /></Th>
        <Th w="28px">{''}</Th>
        <Th>Obiekt</Th><Th>Miasto</Th><Th>Check-in</Th><Th>Check-out</Th><Th w="52px">Noce</Th><Th>Podróż</Th>
      </tr></thead>
      <tbody>{rows.map(r => {
        const key = rowKey(tab, r)
        const isEditing = editState?.key === key
        return <Fragment key={key}>
          <tr style={{ background: isEditing ? 'color-mix(in srgb, var(--accent-primary) 7%, var(--bg-secondary))' : selected.has(key) ? 'color-mix(in srgb, var(--accent-primary) 5%, transparent)' : undefined }}>
            <Td><input type="checkbox" checked={selected.has(key)} onChange={() => onToggle(key)} /></Td>
            <Td><EditBtn onClick={() => onEditStart(key, r)} /></Td>
            <Td>{r.name ?? r.hotelName ?? '—'}</Td>
            <Td muted>{r.city ?? r.location ?? '—'}</Td>
            <Td muted>{fmtDate(r.checkIn)}</Td>
            <Td muted>{fmtDate(r.checkOut)}</Td>
            <Td muted mono>{nightsBetween(r.checkIn, r.checkOut) ?? '—'}</Td>
            <Td><TravelBadge name={r.travelName} /></Td>
          </tr>
          {isEditing && <EditRow colCount={8} editState={editState!} onSave={onEditSave} onCancel={onEditCancel} saving={saving} tab={tab} />}
        </Fragment>
      })}</tbody>
    </table>
  )
}

function FlightsTable({ rows, selected, tab, editState, saving, onToggle, onToggleAll, onEditStart, onEditSave, onEditCancel }: TableProps) {
  const allSelected = rows.length > 0 && rows.every(r => selected.has(rowKey(tab, r)))
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead><tr>
        <Th w="32px"><input type="checkbox" checked={allSelected} onChange={e => onToggleAll(e.target.checked)} /></Th>
        <Th w="28px">{''}</Th>
        <Th>Linia</Th><Th>Nr lotu</Th><Th>Z</Th><Th>Do</Th><Th>Data</Th><Th>Dystans</Th><Th>Podróż</Th>
      </tr></thead>
      <tbody>{rows.map(r => {
        const key = rowKey(tab, r)
        const isEditing = editState?.key === key
        const from = typeof r.from === 'object' ? (r.from?.city ?? r.from?.iata ?? '') : (r.from ?? '')
        const to = typeof r.to === 'object' ? (r.to?.city ?? r.to?.iata ?? '') : (r.to ?? '')
        return <Fragment key={key}>
          <tr style={{ background: isEditing ? 'color-mix(in srgb, var(--accent-primary) 7%, var(--bg-secondary))' : selected.has(key) ? 'color-mix(in srgb, var(--accent-primary) 5%, transparent)' : undefined }}>
            <Td><input type="checkbox" checked={selected.has(key)} onChange={() => onToggle(key)} /></Td>
            <Td><EditBtn onClick={() => onEditStart(key, r)} /></Td>
            <Td>{r.airline ?? '—'}</Td>
            <Td mono muted>{r.flightNumber ?? '—'}</Td>
            <Td>{from || '—'}</Td>
            <Td>{to || '—'}</Td>
            <Td muted>{fmtDate(r.date ?? r.departureDate)}</Td>
            <Td muted mono>{r.distance ? `${Math.round(r.distance)} km` : '—'}</Td>
            <Td><TravelBadge name={r.travelName} /></Td>
          </tr>
          {isEditing && <EditRow colCount={9} editState={editState!} onSave={onEditSave} onCancel={onEditCancel} saving={saving} tab={tab} />}
        </Fragment>
      })}</tbody>
    </table>
  )
}

function CarTripsTable({ rows, selected, tab, editState, saving, onToggle, onToggleAll, onEditStart, onEditSave, onEditCancel }: TableProps) {
  const allSelected = rows.length > 0 && rows.every(r => selected.has(rowKey(tab, r)))
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead><tr>
        <Th w="32px"><input type="checkbox" checked={allSelected} onChange={e => onToggleAll(e.target.checked)} /></Th>
        <Th w="28px">{''}</Th>
        <Th>Z</Th><Th>Do</Th><Th>Data</Th><Th>Dystans</Th><Th>Podróż</Th>
      </tr></thead>
      <tbody>{rows.map(r => {
        const key = rowKey(tab, r)
        const isEditing = editState?.key === key
        return <Fragment key={key}>
          <tr style={{ background: isEditing ? 'color-mix(in srgb, var(--accent-primary) 7%, var(--bg-secondary))' : selected.has(key) ? 'color-mix(in srgb, var(--accent-primary) 5%, transparent)' : undefined }}>
            <Td><input type="checkbox" checked={selected.has(key)} onChange={() => onToggle(key)} /></Td>
            <Td><EditBtn onClick={() => onEditStart(key, r)} /></Td>
            <Td>{r.from ?? '—'}</Td>
            <Td>{r.to ?? '—'}</Td>
            <Td muted>{fmtDate(r.date ?? r.startDate)}</Td>
            <Td muted mono>{r.distance ? `${Math.round(r.distance)} km` : '—'}</Td>
            <Td><TravelBadge name={r.travelName} /></Td>
          </tr>
          {isEditing && <EditRow colCount={7} editState={editState!} onSave={onEditSave} onCancel={onEditCancel} saving={saving} tab={tab} />}
        </Fragment>
      })}</tbody>
    </table>
  )
}

function OtherTransportsTable({ rows, selected, tab, editState, saving, onToggle, onToggleAll, onEditStart, onEditSave, onEditCancel }: TableProps) {
  const TYPE_LABELS: Record<string, string> = {
    train: 'Pociąg', bus: 'Autobus', ferry: 'Prom', metro: 'Metro',
    tram: 'Tramwaj', taxi: 'Taksówka', bicycle: 'Rower', other: 'Inne',
  }
  const allSelected = rows.length > 0 && rows.every(r => selected.has(rowKey(tab, r)))
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead><tr>
        <Th w="32px"><input type="checkbox" checked={allSelected} onChange={e => onToggleAll(e.target.checked)} /></Th>
        <Th w="28px">{''}</Th>
        <Th>Typ</Th><Th>Z</Th><Th>Do</Th><Th>Data</Th><Th>Dystans</Th><Th>Podróż</Th>
      </tr></thead>
      <tbody>{rows.map(r => {
        const key = rowKey(tab, r)
        const isEditing = editState?.key === key
        return <Fragment key={key}>
          <tr style={{ background: isEditing ? 'color-mix(in srgb, var(--accent-primary) 7%, var(--bg-secondary))' : selected.has(key) ? 'color-mix(in srgb, var(--accent-primary) 5%, transparent)' : undefined }}>
            <Td><input type="checkbox" checked={selected.has(key)} onChange={() => onToggle(key)} /></Td>
            <Td><EditBtn onClick={() => onEditStart(key, r)} /></Td>
            <Td>{TYPE_LABELS[r.type] ?? r.type ?? '—'}</Td>
            <Td>{r.from ?? '—'}</Td>
            <Td>{r.to ?? '—'}</Td>
            <Td muted>{fmtDate(r.date ?? r.startDate)}</Td>
            <Td muted mono>{r.distance ? `${Math.round(r.distance)} km` : '—'}</Td>
            <Td><TravelBadge name={r.travelName} /></Td>
          </tr>
          {isEditing && <EditRow colCount={8} editState={editState!} onSave={onEditSave} onCancel={onEditCancel} saving={saving} tab={tab} />}
        </Fragment>
      })}</tbody>
    </table>
  )
}

function SouvenirsTable({ rows, selected, tab, editState, saving, onToggle, onToggleAll, onEditStart, onEditSave, onEditCancel }: TableProps) {
  const allSelected = rows.length > 0 && rows.every(r => selected.has(rowKey(tab, r)))
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead><tr>
        <Th w="32px"><input type="checkbox" checked={allSelected} onChange={e => onToggleAll(e.target.checked)} /></Th>
        <Th w="28px">{''}</Th>
        <Th>Nazwa</Th><Th>Kraj</Th><Th>Cena</Th><Th>Podróż</Th>
      </tr></thead>
      <tbody>{rows.map(r => {
        const key = rowKey(tab, r)
        const isEditing = editState?.key === key
        return <Fragment key={key}>
          <tr style={{ background: isEditing ? 'color-mix(in srgb, var(--accent-primary) 7%, var(--bg-secondary))' : selected.has(key) ? 'color-mix(in srgb, var(--accent-primary) 5%, transparent)' : undefined }}>
            <Td><input type="checkbox" checked={selected.has(key)} onChange={() => onToggle(key)} /></Td>
            <Td><EditBtn onClick={() => onEditStart(key, r)} /></Td>
            <Td>{r.name ?? '—'}</Td>
            <Td muted>{r.country ?? '—'}</Td>
            <Td muted mono>{r.price != null ? `${r.price} ${r.currency ?? ''}`.trim() : '—'}</Td>
            <Td><TravelBadge name={r.travelName} /></Td>
          </tr>
          {isEditing && <EditRow colCount={6} editState={editState!} onSave={onEditSave} onCancel={onEditCancel} saving={saving} tab={tab} />}
        </Fragment>
      })}</tbody>
    </table>
  )
}

function TimelineTable({ rows, selected, tab, editState, saving, onToggle, onToggleAll, onEditStart, onEditSave, onEditCancel }: TableProps) {
  const allSelected = rows.length > 0 && rows.every(r => selected.has(rowKey(tab, r)))
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead><tr>
        <Th w="32px"><input type="checkbox" checked={allSelected} onChange={e => onToggleAll(e.target.checked)} /></Th>
        <Th w="28px">{''}</Th>
        <Th>Nazwa</Th><Th>Kategoria</Th><Th>Lokalizacja</Th><Th>Data</Th><Th>Podróż</Th>
      </tr></thead>
      <tbody>{rows.map(r => {
        const key = rowKey(tab, r)
        const isEditing = editState?.key === key
        return <Fragment key={key}>
          <tr style={{ background: isEditing ? 'color-mix(in srgb, var(--accent-primary) 7%, var(--bg-secondary))' : selected.has(key) ? 'color-mix(in srgb, var(--accent-primary) 5%, transparent)' : undefined }}>
            <Td><input type="checkbox" checked={selected.has(key)} onChange={() => onToggle(key)} /></Td>
            <Td><EditBtn onClick={() => onEditStart(key, r)} /></Td>
            <Td>{r.name ?? r.title ?? '—'}</Td>
            <Td muted>{r.category ?? r.transportType ?? '—'}</Td>
            <Td muted>{r.location ?? '—'}</Td>
            <Td muted>{fmtDate(r.date)}</Td>
            <Td><TravelBadge name={r.travelName} /></Td>
          </tr>
          {isEditing && <EditRow colCount={7} editState={editState!} onSave={onEditSave} onCancel={onEditCancel} saving={saving} tab={tab} />}
        </Fragment>
      })}</tbody>
    </table>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────

function rowToFields(tab: TabId, row: any): Record<string, string> {
  const str = (v: any) => (v == null ? '' : String(v))
  if (tab === 'flights') {
    const from = typeof row.from === 'object' ? (row.from?.city ?? row.from?.iata ?? '') : (row.from ?? '')
    const to   = typeof row.to   === 'object' ? (row.to?.city   ?? row.to?.iata   ?? '') : (row.to   ?? '')
    return {
      airline: str(row.airline), flightNumber: str(row.flightNumber),
      date: str(row.date ?? row.departureDate).slice(0, 10),
      fromCity: str(from), toCity: str(to), distance: str(row.distance),
    }
  }
  if (tab === 'car-trips') return {
    from: str(row.from), to: str(row.to),
    date: str(row.date ?? row.startDate).slice(0, 10), distance: str(row.distance),
  }
  if (tab === 'other-transports') return {
    type: str(row.type), from: str(row.from), to: str(row.to),
    date: str(row.date ?? row.startDate).slice(0, 10), distance: str(row.distance),
  }
  if (tab === 'souvenirs') return {
    name: str(row.name), country: str(row.country),
    price: str(row.price), currency: str(row.currency),
  }
  if (tab === 'accommodations') return {
    name: str(row.name ?? row.hotelName), city: str(row.city ?? row.location),
    checkIn: str(row.checkIn).slice(0, 10), checkOut: str(row.checkOut).slice(0, 10),
  }
  if (tab === 'timeline') return {
    name: str(row.name ?? row.title), category: str(row.category),
    location: str(row.location), date: str(row.date).slice(0, 10),
  }
  return {}
}

function applyFields(tab: TabId, original: Record<string, any>, fields: Record<string, string>): Record<string, any> {
  const data = { ...original }
  const num = (v: string) => v !== '' ? Number(v) : undefined
  if (tab === 'flights') {
    if (fields.airline !== undefined) data.airline = fields.airline
    if (fields.flightNumber !== undefined) data.flightNumber = fields.flightNumber
    if (fields.date) data.date = fields.date
    if (fields.distance !== undefined) data.distance = num(fields.distance)
    // patch from/to cities
    if (typeof data.from === 'object' && data.from) data.from = { ...data.from, city: fields.fromCity }
    else data.from = { city: fields.fromCity }
    if (typeof data.to === 'object' && data.to) data.to = { ...data.to, city: fields.toCity }
    else data.to = { city: fields.toCity }
  } else if (tab === 'car-trips') {
    data.from = fields.from; data.to = fields.to
    data.date = fields.date; data.startDate = fields.date
    if (fields.distance !== undefined) data.distance = num(fields.distance)
  } else if (tab === 'other-transports') {
    data.type = fields.type; data.from = fields.from; data.to = fields.to
    data.date = fields.date; data.startDate = fields.date
    if (fields.distance !== undefined) data.distance = num(fields.distance)
  } else if (tab === 'souvenirs') {
    data.name = fields.name; data.country = fields.country
    if (fields.price !== undefined) data.price = num(fields.price)
    data.currency = fields.currency
  } else if (tab === 'accommodations') {
    data.name = fields.name; data.hotelName = fields.name
    data.city = fields.city; data.location = fields.city
    data.checkIn = fields.checkIn; data.checkOut = fields.checkOut
  } else if (tab === 'timeline') {
    data.name = fields.name; data.title = fields.name
    data.category = fields.category; data.location = fields.location; data.date = fields.date
  }
  return data
}

export default function BulkEditorPage() {
  const qc = useQueryClient()
  const [activeTab, setActiveTab] = useState<TabId>('accommodations')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(false)
  const [search, setSearch] = useState('')
  const [editState, setEditState] = useState<EditState | null>(null)
  const [saving, setSaving] = useState(false)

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
    return rows.filter(r => JSON.stringify(r).toLowerCase().includes(q))
  }, [rows, search])

  const toggle = (key: string) => setSelected(s => {
    const next = new Set(s); next.has(key) ? next.delete(key) : next.add(key); return next
  })

  const toggleAll = (checked: boolean) => {
    setSelected(checked ? new Set(filteredRows.map(r => rowKey(activeTab, r))) : new Set())
  }

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: qKey })
    qc.invalidateQueries({ queryKey: queryKeys.travels.all() })
    setSelected(new Set())
  }

  // ── Edit handlers ────────────────────────────────────────────────────────────

  const handleEditStart = (key: string, row: any) => {
    if (editState?.key === key) { setEditState(null); return }
    setEditState({ key, original: row, fields: rowToFields(activeTab, row) })
  }

  const handleEditSave = async () => {
    if (!editState) return
    setSaving(true)
    try {
      const { key, original, fields } = editState
      const data = applyFields(activeTab, original, fields)

      if (activeTab === 'flights') {
        await editorApi.updateFlight(original.id, data)
      } else if (activeTab === 'car-trips') {
        await editorApi.updateCarTrip(original.id, data)
      } else if (activeTab === 'other-transports') {
        await editorApi.updateOtherTransport(original.id, data)
      } else if (activeTab === 'souvenirs') {
        await editorApi.updateSouvenir(original.id, data)
      } else if (activeTab === 'accommodations') {
        const [travelId, accId] = key.split('::')
        await editorApi.updateAccommodation(travelId, accId, data)
      } else if (activeTab === 'timeline') {
        const [travelId, eventId] = key.split('::')
        await editorApi.updateTimelineEvent(travelId, eventId, data)
      }
      setEditState(null)
      invalidate()
    } catch {
      alert('Błąd zapisu. Spróbuj ponownie.')
    } finally {
      setSaving(false)
    }
  }

  // ── Bulk delete / reassign ───────────────────────────────────────────────────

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
        const items = ids.map(k => { const [travel_id, acc_id] = k.split('::'); return { travel_id, acc_id } })
        await bulkApi.deleteAccommodations(items)
      } else if (activeTab === 'timeline') {
        const items = ids.map(k => { const [travel_id, event_id] = k.split('::'); return { travel_id, event_id } })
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

  const switchTab = (id: TabId) => {
    setActiveTab(id); setSelected(new Set()); setSearch(''); setEditState(null)
  }

  const tableProps: TableProps = {
    rows: filteredRows, selected, tab: activeTab,
    editState, saving,
    onToggle: toggle, onToggleAll: toggleAll,
    onEditStart: handleEditStart,
    onEditSave: handleEditSave,
    onEditCancel: () => setEditState(null),
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>

      {/* Tab cards */}
      <div style={{
        display: 'flex', gap: '0.4rem', padding: '0.75rem 1rem 0',
        borderBottom: '1px solid var(--border-color)',
        background: 'var(--bg-primary)', flexShrink: 0,
        overflowX: 'auto', WebkitOverflowScrolling: 'touch',
      }}>
        {TABS.map(tab => (
          <button
            key={tab.id}
            onClick={() => switchTab(tab.id)}
            style={{
              display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0, whiteSpace: 'nowrap',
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
          <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)', fontSize: '0.85rem' }}>Ładowanie…</div>
        ) : filteredRows.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)', fontSize: '0.85rem' }}>Brak danych</div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            {activeTab === 'accommodations'   && <AccommodationsTable   {...tableProps} />}
            {activeTab === 'flights'          && <FlightsTable          {...tableProps} />}
            {activeTab === 'car-trips'        && <CarTripsTable         {...tableProps} />}
            {activeTab === 'other-transports' && <OtherTransportsTable  {...tableProps} />}
            {activeTab === 'souvenirs'        && <SouvenirsTable        {...tableProps} />}
            {activeTab === 'timeline'         && <TimelineTable         {...tableProps} />}
          </div>
        )}
      </div>
    </div>
  )
}
