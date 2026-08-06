import { useState, useEffect, useCallback, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Pencil, Copy, Trash2, Car, Route, X } from 'lucide-react'
import { travelsApi } from '../../../api/travels'
import { editorApi } from '../../../api/editor'
import { queryKeys } from '../../../config/queryKeys'
import { mediaUrl } from '../../../config/env'
import type { CarTrip } from '../../../types'
import LocationPicker from '../../../components/ui/LocationPicker'
import EditorModal from '../../../components/ui/EditorModal'
import { confirm } from '../../../components/ui/confirm'
import GpxSection from './GpxSection'
import type { GpxStats } from '../../../types'

const CURRENCIES = ['PLN', 'EUR', 'USD', 'GBP', 'NOK', 'SEK', 'DKK', 'CZK', 'CHF', 'HUF', 'RON']

interface CarForm {
  from: string; to: string
  date: string; departureTime: string
  arrivalDate: string; arrivalTime: string
  vehicle: string; owner: string; driver: string
  fromCoordinates: string; toCoordinates: string
  distance: string; tripCost: string; tripCurrency: string; fuelCost: string; fuelCurrency: string; notes: string
  ticketFiles: File[]
  existingTicketUrls: string[]
  gpxUrl?: string; gpxStats?: GpxStats
}

const emptyCar = (): CarForm => ({
  from: '', to: '',
  date: '', departureTime: '',
  arrivalDate: '', arrivalTime: '',
  vehicle: '', owner: '', driver: '',
  fromCoordinates: '', toCoordinates: '',
  distance: '', tripCost: '', tripCurrency: 'EUR', fuelCost: '', fuelCurrency: 'PLN', notes: '',
  ticketFiles: [], existingTicketUrls: [],
})

export default function CarTripsTab({ travelId }: { travelId: string }) {
  const queryClient = useQueryClient()
  const [items, setItems] = useState<CarTrip[]>([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [editLabel, setEditLabel] = useState('')
  const [form, setForm] = useState<CarForm>(emptyCar())
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const carTicketInputRef = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    try {
      const data = await travelsApi.transport(travelId)
      setItems(Array.isArray(data?.carTrips) ? data.carTrips : [])
    } catch {
      setItems([])
    } finally {
      setLoading(false)
    }
  }, [travelId])

  useEffect(() => { load() }, [load])

  const flashSaved = () => { setSaved(true); setTimeout(() => setSaved(false), 2000) }

  const setF = <K extends keyof CarForm>(k: K, v: CarForm[K]) =>
    setForm(p => ({ ...p, [k]: v }))

  const openAdd = () => {
    setEditId(null); setEditLabel(''); setForm(emptyCar()); setShowModal(true); setError(null)
  }

  const openEdit = (item: CarTrip) => {
    setEditId(item.id)
    setEditLabel(`${item.from} → ${item.to}`)
    setForm({
      from: item.from ?? '', to: item.to ?? '',
      date: item.date ?? '', departureTime: item.departureTime ?? '',
      arrivalDate: item.arrivalDate ?? '', arrivalTime: item.arrivalTime ?? '',
      vehicle: item.vehicle ?? '', owner: item.owner ?? '', driver: (item as any).driver ?? '',
      fromCoordinates: item.fromCoordinates ? item.fromCoordinates.join(',') : '',
      toCoordinates: item.toCoordinates ? item.toCoordinates.join(',') : '',
      distance: item.distance != null ? String(item.distance) : '',
      tripCost: item.tripCost != null ? String(item.tripCost) : '',
      tripCurrency: item.tripCurrency ?? 'EUR',
      fuelCost: item.fuelCost != null ? String(item.fuelCost) : '',
      fuelCurrency: item.fuelCurrency ?? 'PLN',
      notes: item.notes ?? '',
      ticketFiles: [],
      existingTicketUrls: [...((item as any).ticketFile ?? []), ...((item as any).ticketUrls ?? [])],
      gpxUrl: item.gpxUrl,
      gpxStats: item.gpxStats,
    })
    setShowModal(true)
    setError(null)
  }

  const handleCancel = () => {
    setShowModal(false)
    setEditId(null)
    setEditLabel('')
    setForm(emptyCar())
    setError(null)
    load()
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

    const payload: Record<string, unknown> = {
      from: form.from, to: form.to,
      date: form.date,
      departureTime: form.departureTime || undefined,
      arrivalDate: form.arrivalDate || undefined,
      arrivalTime: form.arrivalTime || undefined,
      vehicle: form.vehicle || undefined,
      owner: form.owner || undefined,
      driver: form.driver || undefined,
      distance: form.distance ? parseFloat(form.distance) : undefined,
      tripCost: form.tripCost ? parseFloat(form.tripCost) : undefined,
      tripCurrency: form.tripCurrency,
      fuelCost: form.fuelCost ? parseFloat(form.fuelCost) : undefined,
      fuelCurrency: form.fuelCurrency,
      notes: form.notes,
      ticketUrls,
      ...(form.gpxUrl ? { gpxUrl: form.gpxUrl, gpxStats: form.gpxStats } : {}),
    }
    try {
      if (editId) { await editorApi.updateCarTrip(editId, payload) }
      else { await editorApi.createCarTrip(travelId, payload) }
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

  const handleDuplicate = async (e: React.MouseEvent, item: CarTrip) => {
    e.stopPropagation()
    try {
      const { id, gpxUrl, gpxStats, ...rest } = item as any
      await editorApi.createCarTrip(travelId, rest)
      await load()
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.transport(travelId) })
      void queryClient.invalidateQueries({ queryKey: ['transport'] })
      flashSaved()
    } catch {
      setError('Błąd podczas duplikowania przejazdu.')
    }
  }

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation()
    if (!(await confirm('Usunąć ten przejazd samochodem?'))) return
    try {
      await editorApi.deleteCarTrip(id)
      await load()
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.transport(travelId) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.timeline(travelId) })
      void queryClient.invalidateQueries({ queryKey: ['transport'] })
    } catch { setError('Błąd podczas usuwania.') }
  }

  return (
    <div className="items-section">
      <div className="items-header">
        <h3>Przejazdy samochodem ({items.length})</h3>
        <button className="btn-primary" type="button" onClick={openAdd}>
          + Dodaj przejazd
        </button>
      </div>

      {saved && <div className="item-row-saved-toast">Zapisano pomyślnie!</div>}

      {loading ? <div className="empty-state">Ładowanie...</div>
        : items.length === 0 ? <div className="empty-state">Brak przejazdów samochodem.</div>
          : (
            <div className="items-list compact">
              {items.map(item => (
                <div
                  key={item.id}
                  className="item-row"
                  role="button"
                  tabIndex={0}
                  onClick={() => openEdit(item)}
                  onKeyDown={e => { if (e.key === 'Enter') openEdit(item) }}
                >
                  <div className="item-row-icon"><Car size={15} /></div>
                  <div className="item-row-body">
                    <div className="item-row-title">
                      <span className="item-row-title-text">{item.from} → {item.to}</span>
                      {(item as CarTrip & { gpxUrl?: string }).gpxUrl && (
                        <span className="item-row-badges">
                          <span className="item-row-badge gpx" title="Trasa GPX"><Route size={12} /></span>
                        </span>
                      )}
                    </div>
                    <div className="item-row-sub">
                      {item.vehicle ?? ''}{item.date ? ` · ${item.date}` : ''}
                      {item.distance ? ` · ${item.distance} km` : ''}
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
          title={editId ? `Edytuj: ${editLabel}` : 'Nowy przejazd samochodem'}
          icon={<Car size={22} />}
          maxWidth={720}
          onClose={handleCancel}
          onSubmit={handleSubmit}
          saving={saving}
          error={error}
        >
          <div className="editor-modal-section-label">Trasa</div>
          <div className="form-row">
            <div className="field"><label>Skąd *</label><input type="text" value={form.from} onChange={e => setF('from', e.target.value)} placeholder="np. Oslo" required /></div>
            <div className="field"><label>Dokąd *</label><input type="text" value={form.to} onChange={e => setF('to', e.target.value)} placeholder="np. Bergen" required /></div>
          </div>
          <LocationPicker
            label="Lokalizacja startowa"
            coordinates={form.fromCoordinates}
            onChange={(coords) => setF('fromCoordinates', coords)}
            placeholder="np. 59.9139,10.7522"
          />
          <LocationPicker
            label="Lokalizacja docelowa"
            coordinates={form.toCoordinates}
            onChange={(coords) => setF('toCoordinates', coords)}
            placeholder="np. 60.3913,5.3221"
          />
          <div className="editor-modal-section-label">Pojazd i kierowca</div>
          <div className="form-row">
            <div className="field"><label>Model samochodu</label><input type="text" value={form.vehicle} onChange={e => setF('vehicle', e.target.value)} placeholder="np. VW Golf" /></div>
            <div className="field"><label>Czyj samochód</label><input type="text" value={form.owner} onChange={e => setF('owner', e.target.value)} placeholder="np. Adam, Avis" /></div>
            <div className="field"><label>Kierowca</label><input type="text" value={form.driver} onChange={e => setF('driver', e.target.value)} placeholder="np. Adam" /></div>
          </div>
          <div className="editor-modal-section-label">Terminy</div>
          <div className="form-row">
            <div className="field"><label>Data wyjazdu</label><input type="date" value={form.date} onChange={e => setF('date', e.target.value)} /></div>
            <div className="field"><label>Godz. wyjazdu</label><input type="time" value={form.departureTime} onChange={e => setF('departureTime', e.target.value)} /></div>
          </div>
          <div className="form-row">
            <div className="field"><label>Data przyjazdu</label><input type="date" value={form.arrivalDate} onChange={e => setF('arrivalDate', e.target.value)} placeholder="jeśli inny dzień" /></div>
            <div className="field"><label>Godz. przyjazdu</label><input type="time" value={form.arrivalTime} onChange={e => setF('arrivalTime', e.target.value)} /></div>
          </div>
          <div className="editor-modal-section-label">Dystans i koszty</div>
          <div className="form-row">
            <div className="field"><label>Dystans (km)</label><input type="number" min="0" step="any" value={form.distance} onChange={e => setF('distance', e.target.value)} placeholder="0" /></div>
          </div>
          <div className="form-row">
            <div className="field"><label>Koszt przejazdu (opcjonalny)</label><input type="number" min="0" step="0.01" value={form.tripCost} onChange={e => setF('tripCost', e.target.value)} placeholder="0.00" /></div>
            <div className="field"><label>Waluta</label><select value={form.tripCurrency} onChange={e => setF('tripCurrency', e.target.value)}>{CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}</select></div>
          </div>
          <div className="form-row">
            <div className="field"><label>Koszt paliwa (opcjonalny)</label><input type="number" min="0" step="0.01" value={form.fuelCost} onChange={e => setF('fuelCost', e.target.value)} placeholder="0.00" /></div>
            <div className="field"><label>Waluta paliwa</label><select value={form.fuelCurrency} onChange={e => setF('fuelCurrency', e.target.value)}>{CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}</select></div>
          </div>
          <div className="editor-modal-section-label">Notatki i dokumenty</div>
          <div className="field"><label>Notatki</label><textarea value={form.notes} onChange={e => setF('notes', e.target.value)} rows={2} /></div>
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
                ref={carTicketInputRef}
                type="file"
                accept="image/*,.pdf"
                hidden
                onChange={e => {
                  const file = e.target.files?.[0]
                  if (file) { setF('ticketFiles', [...form.ticketFiles, file]) }
                  if (carTicketInputRef.current) carTicketInputRef.current.value = ''
                }}
              />
            </label>
          </div>
          <GpxSection
            transportType="car_trip"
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
