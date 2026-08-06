import { useState, useEffect, useCallback, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Pencil, Copy, Trash2, Plane, Route, Satellite, X } from 'lucide-react'
import { travelsApi } from '../../../api/travels'
import { editorApi } from '../../../api/editor'
import { queryKeys } from '../../../config/queryKeys'
import { mediaUrl } from '../../../config/env'
import type { Flight } from '../../../types'
import LocationPicker from '../../../components/ui/LocationPicker'
import EditorModal from '../../../components/ui/EditorModal'
import { confirm } from '../../../components/ui/confirm'
import GpxSection from './GpxSection'
import type { GpxStats } from '../../../types'

const CURRENCIES = ['PLN', 'EUR', 'USD', 'GBP', 'NOK', 'SEK', 'DKK', 'CZK', 'CHF', 'HUF', 'RON']
const CLASSES = ['Economy', 'Premium Economy', 'Business', 'First']

interface FlightForm {
  fromCity: string; fromAirport: string; fromCountry: string; fromCoordinates: string; fromTimezone: string
  toCity: string; toAirport: string; toCountry: string; toCoordinates: string; toTimezone: string
  departureTime: string; arrivalTime: string
  flightNumber: string; callsign: string; airline: string; aircraft: string; registration: string
  seatNumber: string; flightClass: string
  price: string; currency: string; pricePln: string; notes: string
  duration: string; distance: string
  ticketFiles: File[]
  existingTicketUrls: string[]
  gpxUrl?: string
  gpxStats?: GpxStats
  csvFile?: string
}

const emptyFlight = (): FlightForm => ({
  fromCity: '', fromAirport: '', fromCountry: '', fromCoordinates: '', fromTimezone: '',
  toCity: '', toAirport: '', toCountry: '', toCoordinates: '', toTimezone: '',
  departureTime: '', arrivalTime: '',
  flightNumber: '', callsign: '', airline: '', aircraft: '', registration: '',
  seatNumber: '', flightClass: 'Economy',
  price: '', currency: 'EUR', pricePln: '', notes: '',
  duration: '', distance: '',
  ticketFiles: [], existingTicketUrls: [],
})

export default function FlightsTab({ travelId }: { travelId: string }) {
  const queryClient = useQueryClient()
  const [items, setItems] = useState<Flight[]>([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [editLabel, setEditLabel] = useState('')
  const [form, setForm] = useState<FlightForm>(emptyFlight())
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fr24Uploading, setFr24Uploading] = useState(false)
  const ticketInputRef = useRef<HTMLInputElement>(null)
  const fr24InputRef = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    try {
      const data = await travelsApi.transport(travelId)
      setItems(Array.isArray(data?.flights) ? data.flights : [])
    } catch {
      setItems([])
    } finally {
      setLoading(false)
    }
  }, [travelId])

  useEffect(() => { load() }, [load])

  const flashSaved = () => { setSaved(true); setTimeout(() => setSaved(false), 2000) }

  const setF = <K extends keyof FlightForm>(k: K, v: FlightForm[K]) =>
    setForm(p => ({ ...p, [k]: v }))

  const openAdd = () => {
    setEditId(null); setEditLabel(''); setForm(emptyFlight()); setShowModal(true); setError(null)
  }

  const openEdit = (item: Flight) => {
    setEditId(item.id)
    setEditLabel(`${item.from?.city ?? ''} → ${item.to?.city ?? ''}`)
    setForm({
      fromCity: item.from?.city ?? '', fromAirport: item.from?.airport ?? '', fromCountry: item.from?.country ?? '', fromCoordinates: item.from?.coordinates?.join(',') ?? '', fromTimezone: item.from?.timezone ?? '',
      toCity: item.to?.city ?? '', toAirport: item.to?.airport ?? '', toCountry: item.to?.country ?? '', toCoordinates: item.to?.coordinates?.join(',') ?? '', toTimezone: item.to?.timezone ?? '',
      departureTime: item.departureTime ?? '', arrivalTime: item.arrivalTime ?? '',
      flightNumber: item.flightNumber ?? '', callsign: item.callsign ?? '',
      airline: item.airline ?? '', aircraft: item.aircraft ?? '', registration: item.registration ?? '',
      seatNumber: item.seatNumber ?? '', flightClass: item.class ?? 'Economy',
      price: item.price != null ? String(item.price) : '', currency: item.currency ?? 'EUR',
      pricePln: item.pricePln != null ? String(item.pricePln) : '', notes: item.notes ?? '',
      duration: item.duration != null ? String(item.duration) : '',
      distance: item.distance != null ? String(item.distance) : '',
      ticketFiles: [],
      existingTicketUrls: [...(item.ticketFile ?? []), ...(item.ticketUrls ?? [])],
      gpxUrl: item.gpxUrl,
      gpxStats: item.gpxStats,
      csvFile: item.csvFile,
    })
    setShowModal(true)
    setError(null)
  }

  const handleCancel = () => {
    setShowModal(false)
    setEditId(null)
    setEditLabel('')
    setForm(emptyFlight())
    setError(null)
    load()
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.fromCity.trim() || !form.toCity.trim()) {
      setError('Skąd i dokąd są wymagane.')
      return
    }
    setSaving(true)
    setError(null)

    // Upload ticket files if any, merge with existing. Route through the
    // document endpoint so PDF tickets/boarding passes are accepted (the image
    // endpoint rejected application/pdf and silently dropped them).
    const ticketUrls: string[] = [...form.existingTicketUrls]
    let ticketUploadFailed = false
    for (const file of form.ticketFiles) {
      try {
        const result = await editorApi.uploadDocument(travelId, file, 'tickets')
        ticketUrls.push(result.url)
      } catch {
        ticketUploadFailed = true
      }
    }

    const payload: Record<string, unknown> = {
      from: {
        city: form.fromCity,
        airport: form.fromAirport,
        country: form.fromCountry,
        ...(form.fromCoordinates ? { coordinates: form.fromCoordinates.split(',').map(Number) } : {}),
        ...(form.fromTimezone ? { timezone: form.fromTimezone } : {}),
      },
      to: {
        city: form.toCity,
        airport: form.toAirport,
        country: form.toCountry,
        ...(form.toCoordinates ? { coordinates: form.toCoordinates.split(',').map(Number) } : {}),
        ...(form.toTimezone ? { timezone: form.toTimezone } : {}),
      },
      departureTime: form.departureTime,
      arrivalTime: form.arrivalTime,
      flightNumber: form.flightNumber,
      callsign: form.callsign,
      airline: form.airline,
      aircraft: form.aircraft,
      registration: form.registration,
      seatNumber: form.seatNumber,
      class: form.flightClass,
      price: form.price ? parseFloat(form.price) : 0,
      currency: form.currency,
      pricePln: form.pricePln ? parseFloat(form.pricePln) : undefined,
      ...(form.duration ? { duration: parseInt(form.duration) } : {}),
      ...(form.distance ? { distance: parseFloat(form.distance) } : {}),
      notes: form.notes,
      // Always send (even empty) so removing every ticket actually persists.
      ticketUrls,
      ...(form.gpxUrl ? { gpxUrl: form.gpxUrl, gpxStats: form.gpxStats } : {}),
    }
    if (ticketUploadFailed) {
      setError('Nie udało się wgrać części biletów — pozostałe dane zapiszą się normalnie.')
    }
    try {
      if (editId) {
        await editorApi.updateFlight(editId, payload)
      } else {
        await editorApi.createFlight(travelId, payload)
      }
      await load()
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.transport(travelId) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.timeline(travelId) })
      void queryClient.invalidateQueries({ queryKey: ['transport'] })
      setShowModal(false)
      setEditId(null)
      setEditLabel('')
      flashSaved()
    } catch {
      setError('Błąd podczas zapisu lotu.')
    } finally {
      setSaving(false)
    }
  }

  const handleDuplicate = async (e: React.MouseEvent, item: Flight) => {
    e.stopPropagation()
    try {
      const { id, gpxUrl, gpxStats, csvFile, ...rest } = item as any
      await editorApi.createFlight(travelId, rest)
      await load()
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.transport(travelId) })
      void queryClient.invalidateQueries({ queryKey: ['transport'] })
      flashSaved()
    } catch {
      setError('Błąd podczas duplikowania lotu.')
    }
  }

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation()
    if (!(await confirm('Usunąć ten lot?'))) return
    try {
      await editorApi.deleteFlight(id)
      await load()
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.transport(travelId) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.timeline(travelId) })
      void queryClient.invalidateQueries({ queryKey: ['transport'] })
    } catch {
      setError('Błąd podczas usuwania.')
    }
  }

  const handleFr24Upload = async (file: File) => {
    if (!editId) return
    setFr24Uploading(true)
    try {
      const result = await editorApi.uploadFr24(editId, file)
      setF('csvFile', result.csvFile)
    } catch {
      setError('Błąd podczas wgrywania pliku FR24.')
    } finally {
      setFr24Uploading(false)
      if (fr24InputRef.current) fr24InputRef.current.value = ''
    }
  }

  const handleFr24Delete = async () => {
    if (!editId) return
    try {
      await editorApi.deleteFr24(editId)
      setF('csvFile', undefined)
    } catch {
      setError('Błąd podczas usuwania pliku FR24.')
    }
  }

  return (
    <div className="items-section">
      <div className="items-header">
        <h3>Loty ({items.length})</h3>
        <button className="btn-primary" type="button" onClick={openAdd}>
          + Dodaj lot
        </button>
      </div>

      {saved && <div className="item-row-saved-toast">Zapisano pomyślnie!</div>}

      {loading ? (
        <div className="empty-state">Ładowanie...</div>
      ) : items.length === 0 ? (
        <div className="empty-state">Brak lotów.</div>
      ) : (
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
              <div className="item-row-icon"><Plane size={15} /></div>
              <div className="item-row-body">
                <div className="item-row-title">
                  <span className="item-row-title-text">{item.from?.city} → {item.to?.city}</span>
                  {(item.gpxUrl || item.csvFile) && (
                    <span className="item-row-badges">
                      {item.gpxUrl && <span className="item-row-badge gpx" title="Trasa GPX"><Route size={12} /></span>}
                      {item.csvFile && <span className="item-row-badge csv" title="Trasa FlightRadar24"><Satellite size={12} /></span>}
                    </span>
                  )}
                </div>
                <div className="item-row-sub">
                  {item.airline ?? ''}{item.flightNumber ? ` ${item.flightNumber}` : ''}
                  {item.departureTime ? ` · ${item.departureTime.slice(0, 10)}` : ''}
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
          title={editId ? `Edytuj: ${editLabel}` : 'Nowy lot'}
          icon={<Plane size={22} />}
          maxWidth={780}
          onClose={handleCancel}
          onSubmit={handleSubmit}
          saving={saving}
          error={error}
        >
          <div className="editor-modal-section-label">Trasa</div>
          <div className="form-row three">
            <div className="field"><label>Skąd — miasto *</label><input type="text" value={form.fromCity} onChange={e => setF('fromCity', e.target.value)} placeholder="np. Warszawa" required /></div>
            <div className="field"><label>Kod lotniska</label><input type="text" value={form.fromAirport} onChange={e => setF('fromAirport', e.target.value)} placeholder="WAW" maxLength={4} /></div>
            <div className="field"><label>Kraj</label><input type="text" value={form.fromCountry} onChange={e => setF('fromCountry', e.target.value)} placeholder="Polska" /></div>
          </div>

          <LocationPicker
            label="Wsp. lotniska startowego"
            coordinates={form.fromCoordinates}
            onChange={(coords) => setF('fromCoordinates', coords)}
            placeholder="np. 52.1657,20.9671"
          />

          <div className="form-row three">
            <div className="field"><label>Dokąd — miasto *</label><input type="text" value={form.toCity} onChange={e => setF('toCity', e.target.value)} placeholder="np. Oslo" required /></div>
            <div className="field"><label>Kod lotniska</label><input type="text" value={form.toAirport} onChange={e => setF('toAirport', e.target.value)} placeholder="OSL" maxLength={4} /></div>
            <div className="field"><label>Kraj</label><input type="text" value={form.toCountry} onChange={e => setF('toCountry', e.target.value)} placeholder="Norwegia" /></div>
          </div>

          <LocationPicker
            label="Wsp. lotniska docelowego"
            coordinates={form.toCoordinates}
            onChange={(coords) => setF('toCoordinates', coords)}
            placeholder="np. 60.1939,11.1004"
          />

          <div className="editor-modal-section-label">Szczegóły lotu</div>
          <div className="form-row">
            <div className="field"><label>Data i godz. odlotu</label><input type="datetime-local" value={form.departureTime} onChange={e => setF('departureTime', e.target.value)} /></div>
            <div className="field"><label>Data i godz. przylotu</label><input type="datetime-local" value={form.arrivalTime} onChange={e => setF('arrivalTime', e.target.value)} /></div>
          </div>

          <div className="form-row three">
            <div className="field"><label>Numer lotu</label><input type="text" value={form.flightNumber} onChange={e => setF('flightNumber', e.target.value)} placeholder="LO123" /></div>
            <div className="field"><label>Callsign</label><input type="text" value={form.callsign} onChange={e => setF('callsign', e.target.value)} placeholder="LOT123" /></div>
            <div className="field"><label>Linia lotnicza</label><input type="text" value={form.airline} onChange={e => setF('airline', e.target.value)} placeholder="LOT" /></div>
          </div>

          <div className="form-row three">
            <div className="field"><label>Samolot</label><input type="text" value={form.aircraft} onChange={e => setF('aircraft', e.target.value)} placeholder="Boeing 737" /></div>
            <div className="field"><label>Rejestracja</label><input type="text" value={form.registration} onChange={e => setF('registration', e.target.value)} placeholder="SP-LVA" /></div>
            <div className="field"><label>Nr miejsca</label><input type="text" value={form.seatNumber} onChange={e => setF('seatNumber', e.target.value)} placeholder="12A" /></div>
          </div>

          <div className="form-row three">
            <div className="field"><label>Klasa</label><select value={form.flightClass} onChange={e => setF('flightClass', e.target.value)}>{CLASSES.map(c => <option key={c} value={c}>{c}</option>)}</select></div>
            <div className="field"><label>Waluta</label><select value={form.currency} onChange={e => setF('currency', e.target.value)}>{CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}</select></div>
            <div className="field"><label>Cena</label><input type="number" min="0" step="0.01" value={form.price} onChange={e => setF('price', e.target.value)} placeholder="0.00" /></div>
          </div>

          <div className="form-row">
            <div className="field"><label>Notatki</label><input type="text" value={form.notes} onChange={e => setF('notes', e.target.value)} placeholder="Opcjonalne uwagi" /></div>
          </div>
          <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', margin: '-0.5rem 0 0' }}>
            Cena w PLN, dystans i czas trwania wyliczają się automatycznie (kurs waluty, trasa GPX/FR24, strefy czasowe).
          </p>

          <div className="editor-modal-section-label">Bilet i trasa GPX</div>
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
                ref={ticketInputRef}
                type="file"
                accept="image/*,.pdf"
                hidden
                onChange={e => {
                  const file = e.target.files?.[0]
                  if (file) { setF('ticketFiles', [...form.ticketFiles, file]) }
                  if (ticketInputRef.current) ticketInputRef.current.value = ''
                }}
              />
            </label>
          </div>

          <GpxSection
            transportType="flight"
            itemId={editId}
            currentUrl={form.gpxUrl}
            currentStats={form.gpxStats}
            startCoord={form.fromCoordinates}
            endCoord={form.toCoordinates}
            onChanged={(url, stats, startCoord, endCoord) => {
              setF('gpxUrl', url ?? undefined); setF('gpxStats', stats ?? undefined)
              // GPX ABSOLUTE RULE: track always wins over manual start/end/distance.
              if (startCoord) setF('fromCoordinates', startCoord)
              if (endCoord) setF('toCoordinates', endCoord)
              if (stats?.distanceKm != null) setF('distance', String(stats.distanceKm))
            }}
          />

          <div className="field">
            <label>Trasa FlightRadar24 (CSV)</label>
            {form.csvFile ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--color-success, #22c55e)' }}>
                  {form.csvFile.split('/').pop()}
                </span>
                <button type="button" className="btn-danger" style={{ fontSize: '0.75rem', padding: '2px 8px' }}
                  onClick={handleFr24Delete}>Usuń</button>
              </div>
            ) : (
              <label className={`btn-upload${!editId ? ' disabled' : ''}`}
                title={!editId ? 'Najpierw zapisz lot, żeby wgrać plik FR24' : undefined}>
                {fr24Uploading ? 'Wgrywanie...' : '+ Dodaj plik FR24 CSV'}
                <input
                  ref={fr24InputRef}
                  type="file"
                  accept=".csv"
                  hidden
                  disabled={!editId || fr24Uploading}
                  onChange={e => {
                    const file = e.target.files?.[0]
                    if (file) void handleFr24Upload(file)
                  }}
                />
              </label>
            )}
          </div>
        </EditorModal>
      )}
    </div>
  )
}
