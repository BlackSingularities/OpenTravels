import { useState, useEffect, useCallback, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Pencil, Copy, Trash2, Route, X } from 'lucide-react'
import { travelsApi } from '../../../api/travels'
import { editorApi } from '../../../api/editor'
import { queryKeys } from '../../../config/queryKeys'
import { mediaUrl } from '../../../config/env'
import type { OtherTransport } from '../../../types'
import LocationPicker from '../../../components/ui/LocationPicker'
import EditorModal from '../../../components/ui/EditorModal'
import { confirm } from '../../../components/ui/confirm'
import GpxSection from './GpxSection'
import type { GpxStats } from '../../../types'
import {
  CANONICAL_TRANSPORT_TYPES,
  normalizeTransportType,
  transportTypeLabel,
} from '../../../config/constants'
import { getTransportIcon } from '../../../utils/transportIcons'

const CURRENCIES = ['PLN', 'EUR', 'USD', 'GBP', 'NOK', 'SEK', 'DKK', 'CZK', 'CHF', 'HUF', 'RON']
// Canonical English slugs stored in the DB; Polish labels/icons come from constants.
export const OTHER_TYPES = [...CANONICAL_TRANSPORT_TYPES]
const normalizeOtherType = normalizeTransportType

// Split ISO datetime (or bare date/time) into { date, time }
function splitDateTime(val: string | undefined): { date: string; time: string } {
  if (!val) return { date: '', time: '' }
  const isoMatch = val.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/)
  if (isoMatch) return { date: isoMatch[1], time: isoMatch[2] }
  if (/^\d{4}-\d{2}-\d{2}$/.test(val)) return { date: val, time: '' }
  if (/^\d{2}:\d{2}/.test(val)) return { date: '', time: val.slice(0, 5) }
  return { date: '', time: '' }
}

// Combine date + time back to ISO for saving
function joinDateTime(date: string, time: string): string {
  if (date && time) return `${date}T${time}`
  return date || time || ''
}

interface OtherForm {
  type: string; from: string; to: string
  fromCoordinates: string; toCoordinates: string; timezone: string
  departureDate: string; departureTime: string
  arrivalDate: string; arrivalTime: string
  duration: string; distance: string; operator: string; price: string; currency: string; notes: string
  segmentsText: string
  ticketFiles: File[]
  existingTicketUrls: string[]
  gpxUrl?: string; gpxStats?: GpxStats
}

const emptyOther = (type = 'train'): OtherForm => ({
  type, from: '', to: '',
  fromCoordinates: '', toCoordinates: '', timezone: '',
  departureDate: '', departureTime: '',
  arrivalDate: '', arrivalTime: '',
  duration: '', distance: '', operator: '', price: '', currency: 'PLN', notes: '', segmentsText: '',
  ticketFiles: [], existingTicketUrls: [],
})

export default function OtherTransportTab({ travelId, typeFilter }: { travelId: string; typeFilter: string }) {
  const queryClient = useQueryClient()
  const [items, setItems] = useState<OtherTransport[]>([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [editLabel, setEditLabel] = useState('')
  const [form, setForm] = useState<OtherForm>(emptyOther(typeFilter))
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const otherTicketInputRef = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    try {
      const data = await travelsApi.transport(travelId)
      const raw: OtherTransport[] = Array.isArray(data?.other) ? data.other : []
      setItems(raw.map(item => ({ ...item, type: normalizeOtherType(item.type) })))
    } catch {
      setItems([])
    } finally {
      setLoading(false)
    }
  }, [travelId])

  useEffect(() => { load() }, [load])

  const flashSaved = () => { setSaved(true); setTimeout(() => setSaved(false), 2000) }

  const setF = <K extends keyof OtherForm>(k: K, v: OtherForm[K]) =>
    setForm(p => ({ ...p, [k]: v }))

  const openAdd = () => {
    setEditId(null); setEditLabel(''); setForm(emptyOther(typeFilter)); setShowModal(true); setError(null)
  }

  const openEdit = (item: OtherTransport) => {
    setEditId(item.id)
    setEditLabel(`${item.from} → ${item.to}`)
    setForm({
      type: item.type ?? typeFilter, from: item.from ?? '', to: item.to ?? '',
      fromCoordinates: item.fromCoordinates ? item.fromCoordinates.join(',') : '',
      toCoordinates: item.toCoordinates ? item.toCoordinates.join(',') : '',
      timezone: item.timezone ?? '',
      ...(() => { const d = splitDateTime(item.departureTime); return { departureDate: d.date, departureTime: d.time } })(),
      ...(() => { const d = splitDateTime(item.arrivalTime); return { arrivalDate: d.date, arrivalTime: d.time } })(),
      duration: item.duration != null ? String(item.duration) : '',
      distance: item.distance != null ? String(item.distance) : '',
      operator: item.operator ?? '',
      price: item.price != null ? String(item.price) : '',
      currency: item.currency ?? 'PLN', notes: item.notes ?? '',
      segmentsText: Array.isArray((item as any).segments) ? (item as any).segments.map((s: any) => `${s.mode ?? 'other'} | ${s.from ?? ''} | ${s.to ?? ''}`).join('\n') : '',
      ticketFiles: [],
      existingTicketUrls: [...((item as any).ticketFile ?? []), ...((item as any).ticketUrls ?? [])],
      gpxUrl: (item as OtherTransport & { gpxUrl?: string }).gpxUrl,
      gpxStats: (item as OtherTransport & { gpxStats?: GpxStats }).gpxStats,
    })
    setShowModal(true)
    setError(null)
  }

  const handleCancel = () => {
    setShowModal(false)
    setEditId(null)
    setEditLabel('')
    setForm(emptyOther(typeFilter))
    setError(null)
    load()
  }

  const typeIcon = (type: string, size = 18) => {
    const TypeIcon = getTransportIcon(type)
    return <TypeIcon size={size} aria-hidden="true" />
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.from.trim() || !form.to.trim()) {
      setError('Skąd i dokąd są wymagane.')
      return
    }
    setSaving(true)
    setError(null)

    const ticketUrls: string[] = [...form.existingTicketUrls]
    for (const file of form.ticketFiles) {
      try {
        const result = await editorApi.uploadDocument(travelId, file, 'tickets')
        ticketUrls.push(result.url)
      } catch { /* skip */ }
    }

    const parseCoords = (s: string): [number, number] | undefined => {
      const parts = s.split(',').map(p => parseFloat(p.trim()))
      if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
        return [parts[0], parts[1]]
      }
      return undefined
    }

    const payload: Record<string, unknown> = {
      type: form.type, from: form.from, to: form.to,
      ...(form.fromCoordinates ? { fromCoordinates: parseCoords(form.fromCoordinates) } : {}),
      ...(form.toCoordinates ? { toCoordinates: parseCoords(form.toCoordinates) } : {}),
      ...(form.timezone ? { timezone: form.timezone } : {}),
      departureTime: joinDateTime(form.departureDate, form.departureTime),
      arrivalTime: joinDateTime(form.arrivalDate, form.arrivalTime),
      duration: form.duration || undefined,
      distance: form.distance ? parseFloat(form.distance) : undefined,
      operator: form.operator,
      price: form.price ? parseFloat(form.price) : 0,
      currency: form.currency, notes: form.notes,
      segments: form.segmentsText.split(/\r?\n/).map(line => {
        const [mode, from, to] = line.split('|').map(value => value.trim())
        return { mode: mode || 'other', from, to }
      }).filter(segment => segment.from || segment.to),
      ticketUrls,
      ...(form.gpxUrl ? { gpxUrl: form.gpxUrl, gpxStats: form.gpxStats } : {}),
    }
    try {
      if (editId) { await editorApi.updateOtherTransport(editId, payload) }
      else { await editorApi.createOtherTransport(travelId, payload) }
      await load()
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.transport(travelId) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.timeline(travelId) })
      void queryClient.invalidateQueries({ queryKey: ['transport'] })
      setShowModal(false)
      setEditId(null)
      setEditLabel('')
      flashSaved()
    } catch { setError('Błąd podczas zapisu.') }
    finally { setSaving(false) }
  }

  const handleDuplicate = async (e: React.MouseEvent, item: OtherTransport) => {
    e.stopPropagation()
    try {
      const { id, gpxUrl, gpxStats, ...rest } = item as any
      await editorApi.createOtherTransport(travelId, rest)
      await load()
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.transport(travelId) })
      void queryClient.invalidateQueries({ queryKey: ['transport'] })
      flashSaved()
    } catch {
      setError('Błąd podczas duplikowania transportu.')
    }
  }

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation()
    if (!(await confirm('Usunąć ten transport?'))) return
    try {
      await editorApi.deleteOtherTransport(id)
      await load()
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.transport(travelId) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.timeline(travelId) })
      void queryClient.invalidateQueries({ queryKey: ['transport'] })
    } catch { setError('Błąd podczas usuwania.') }
  }

  const filtered = items.filter(item => normalizeOtherType(item.type) === typeFilter)

  return (
    <div className="items-section">
      <div className="items-header">
        <h3>{typeIcon(typeFilter)} {transportTypeLabel(typeFilter)} ({filtered.length})</h3>
        <button className="btn-primary" type="button" onClick={openAdd}>
          + Dodaj {transportTypeLabel(typeFilter).toLowerCase()}
        </button>
      </div>

      {saved && <div className="item-row-saved-toast">Zapisano pomyślnie!</div>}

      {loading ? <div className="empty-state">Ładowanie...</div>
        : filtered.length === 0 ? <div className="empty-state">Brak pozycji w tej kategorii.</div>
          : (
            <div className="items-list compact">
              {filtered.map(item => (
                <div
                  key={item.id}
                  className="item-row"
                  role="button"
                  tabIndex={0}
                  onClick={() => openEdit(item)}
                  onKeyDown={e => { if (e.key === 'Enter') openEdit(item) }}
                >
                  <div className="item-row-icon">{typeIcon(item.type)}</div>
                  <div className="item-row-body">
                    <div className="item-row-title">
                      <span className="item-row-title-text">{item.from} → {item.to}</span>
                      {(item as OtherTransport & { gpxUrl?: string }).gpxUrl && (
                        <span className="item-row-badges">
                          <span className="item-row-badge gpx" title="Trasa GPX"><Route size={12} /></span>
                        </span>
                      )}
                    </div>
                    <div className="item-row-sub">
                      {transportTypeLabel(item.type)}{item.operator ? ` · ${item.operator}` : ''}
                      {item.price
                        ? ` · ${item.price} ${item.currency}`
                        : item.linkedAttractionPrice
                          ? ` · ${item.linkedAttractionPrice} ${item.linkedAttractionCurrency} (z aktywności)`
                          : ''}
                    </div>
                  </div>
                  <div className="item-row-actions">
                    <button className="item-row-action" type="button" title="Edytuj" onClick={() => openEdit(item)}>
                      <Pencil size={14} />
                    </button>
                    <button className="item-row-action" type="button" title="Duplikuj" onClick={e => handleDuplicate(e, item)}>
                      <Copy size={14} />
                    </button>
                    <button className="item-row-action danger" type="button" title="Usuń" onClick={e => handleDelete(e, item.id)}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

      {showModal && (
        <EditorModal
          title={editId ? `Edytuj: ${editLabel}` : `Nowy transport: ${transportTypeLabel(typeFilter)}`}
          icon={<span style={{ fontSize: 22 }}>{typeIcon(form.type)}</span>}
          maxWidth={720}
          onClose={handleCancel}
          onSubmit={handleSubmit}
          saving={saving}
          error={error}
        >
          <div className="editor-modal-section-label">Trasa</div>
          <div className="form-row">
            <div className="field">
              <label>Typ</label>
              <select value={form.type} onChange={e => setF('type', e.target.value)}>
                {OTHER_TYPES.map(t => <option key={t} value={t}>{transportTypeLabel(t)}</option>)}
              </select>
            </div>
            <div className="field"><label>Operator</label><input type="text" value={form.operator} onChange={e => setF('operator', e.target.value)} placeholder="np. PKP, Flixbus" /></div>
          </div>
          <div className="form-row">
            <div className="field"><label>Skąd *</label><input type="text" value={form.from} onChange={e => setF('from', e.target.value)} placeholder="np. Kraków" required /></div>
            <div className="field"><label>Dokąd *</label><input type="text" value={form.to} onChange={e => setF('to', e.target.value)} placeholder="np. Warszawa" required /></div>
          </div>
          {(form.type === 'mixed' || form.type === 'other') && <div className="field">
            <label>Odcinki trasy niestandardowej</label>
            <textarea rows={4} value={form.segmentsText} onChange={e => setF('segmentsText', e.target.value)} placeholder={'bus | Pętla autobusowa Krowodrza | Dworzec Główny\ntrain | Kraków Główny | Katowice\nwalk | Katowice | Hotel'} />
            <small style={{ color: 'var(--text-muted)' }}>Jeden odcinek w wierszu: środek transportu | skąd | dokąd. Możesz łączyć autobus, kolej, spacer, prom i własne etapy.</small>
          </div>}
          <LocationPicker
            label="Lokalizacja startowa (lat,lng)"
            coordinates={form.fromCoordinates}
            onChange={(coords) => setF('fromCoordinates', coords)}
            placeholder="50.0647,19.9450"
          />
          <LocationPicker
            label="Lokalizacja docelowa (lat,lng)"
            coordinates={form.toCoordinates}
            onChange={(coords) => setF('toCoordinates', coords)}
            placeholder="52.2297,21.0122"
          />
          <div className="editor-modal-section-label">Terminy</div>
          <div className="form-row">
            <div className="field"><label>Data odjazdu</label><input type="date" value={form.departureDate} onChange={e => setF('departureDate', e.target.value)} /></div>
            <div className="field"><label>Godz. odjazdu</label><input type="time" value={form.departureTime} onChange={e => setF('departureTime', e.target.value)} /></div>
          </div>
          <div className="form-row">
            <div className="field"><label>Data przyjazdu</label><input type="date" value={form.arrivalDate} onChange={e => setF('arrivalDate', e.target.value)} /></div>
            <div className="field"><label>Godz. przyjazdu</label><input type="time" value={form.arrivalTime} onChange={e => setF('arrivalTime', e.target.value)} /></div>
          </div>
          <div className="editor-modal-section-label">Cena i dokumenty</div>
          <div className="form-row">
            <div className="field"><label>Dystans (km)</label><input type="number" min="0" step="any" value={form.distance} onChange={e => setF('distance', e.target.value)} placeholder="auto z GPX (bez GPX — wpisz ręcznie)" /></div>
            <div className="field"><label>Cena</label><input type="number" min="0" step="0.01" value={form.price} onChange={e => setF('price', e.target.value)} placeholder="0.00" /></div>
          </div>
          <div className="form-row">
            <div className="field"><label>Waluta</label><select value={form.currency} onChange={e => setF('currency', e.target.value)}>{CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}</select></div>
            <div className="field"><label>Notatki</label><input type="text" value={form.notes} onChange={e => setF('notes', e.target.value)} /></div>
          </div>
          <div className="field">
            <label>Bilet (PDF lub obraz)</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.5rem' }}>
              {form.existingTicketUrls.map((url, i) => {
                const filename = url.split('/').pop() ?? `bilet-${i + 1}`
                return (
                  <span key={`existing-${i}`} style={{ fontSize: '0.8rem', background: 'var(--bg-secondary)', padding: '2px 8px', borderRadius: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                    <a href={mediaUrl(url) ?? url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent-primary)', textDecoration: 'none', maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{filename}</a>
                    <button type="button" onClick={() => setF('existingTicketUrls', form.existingTicketUrls.filter((_, j) => j !== i))} style={{ cursor: 'pointer', background: 'none', border: 'none', color: 'var(--color-danger)', padding: 0, lineHeight: 1 }}><X size={11} /></button>
                  </span>
                )
              })}
              {form.ticketFiles.map((f, i) => (
                <span key={`new-${i}`} style={{ fontSize: '0.8rem', background: 'var(--bg-secondary)', padding: '2px 8px', borderRadius: 4 }}>
                  {f.name}
                  <button type="button" onClick={() => setF('ticketFiles', form.ticketFiles.filter((_, j) => j !== i))} style={{ marginLeft: 4, cursor: 'pointer', background: 'none', border: 'none', color: 'var(--color-danger)' }}><X size={11} /></button>
                </span>
              ))}
            </div>
            <label className="btn-upload">
              + Dodaj bilet
              <input
                ref={otherTicketInputRef}
                type="file"
                accept="image/*,.pdf"
                hidden
                onChange={e => {
                  const file = e.target.files?.[0]
                  if (file) { setF('ticketFiles', [...form.ticketFiles, file]) }
                  if (otherTicketInputRef.current) otherTicketInputRef.current.value = ''
                }}
              />
            </label>
          </div>
          <GpxSection
            transportType="other_transport"
            itemId={editId}
            currentUrl={form.gpxUrl}
            currentStats={form.gpxStats}
            startCoord={form.fromCoordinates}
            endCoord={form.toCoordinates}
            onChanged={(url, stats, startCoord, endCoord) => {
              setF('gpxUrl', url ?? undefined)
              setF('gpxStats', stats ?? undefined)
              // GPX ABSOLUTE RULE: track always wins over manual start/end/distance.
              if (startCoord) setF('fromCoordinates', startCoord)
              if (endCoord) setF('toCoordinates', endCoord)
              if (stats?.distanceKm != null) setF('distance', String(stats.distanceKm))
            }}
          />
        </EditorModal>
      )}
    </div>
  )
}
