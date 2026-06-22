import { useState, useEffect, useCallback } from 'react'
import { travelsApi } from '../../api/travels'
import { editorApi } from '../../api/editor'
import type { Flight, CarTrip, OtherTransport } from '../../types'

interface StepTransportProps {
  travelId: string
}

const CURRENCIES = ['PLN', 'EUR', 'USD', 'GBP', 'NOK', 'SEK', 'DKK', 'CZK', 'CHF', 'HUF', 'RON']
const CLASSES = ['Economy', 'Premium Economy', 'Business', 'First']
const OTHER_TYPES = ['pociąg', 'autobus', 'prom', 'metro', 'tramwaj', 'taksówka', 'inne']

// ── Flights tab ──────────────────────────────────────────────────────────────

interface FlightForm {
  fromCity: string; fromAirport: string; fromCountry: string
  toCity: string; toAirport: string; toCountry: string
  departureTime: string; arrivalTime: string
  flightNumber: string; airline: string; aircraft: string
  seatNumber: string; flightClass: string
  price: string; currency: string; notes: string
}

const emptyFlight = (): FlightForm => ({
  fromCity: '', fromAirport: '', fromCountry: '',
  toCity: '', toAirport: '', toCountry: '',
  departureTime: '', arrivalTime: '',
  flightNumber: '', airline: '', aircraft: '',
  seatNumber: '', flightClass: 'Economy',
  price: '', currency: 'EUR', notes: '',
})

function FlightsTab({ travelId }: { travelId: string }) {
  const [items, setItems] = useState<Flight[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [form, setForm] = useState<FlightForm>(emptyFlight())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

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

  const setF = <K extends keyof FlightForm>(k: K, v: FlightForm[K]) =>
    setForm(p => ({ ...p, [k]: v }))

  const openEdit = (item: Flight) => {
    setEditId(item.id)
    setForm({
      fromCity: item.from?.city ?? '', fromAirport: item.from?.airport ?? '', fromCountry: item.from?.country ?? '',
      toCity: item.to?.city ?? '', toAirport: item.to?.airport ?? '', toCountry: item.to?.country ?? '',
      departureTime: item.departureTime ?? '', arrivalTime: item.arrivalTime ?? '',
      flightNumber: item.flightNumber ?? '', airline: item.airline ?? '', aircraft: item.aircraft ?? '',
      seatNumber: item.seatNumber ?? '', flightClass: item.class ?? 'Economy',
      price: item.price != null ? String(item.price) : '', currency: item.currency ?? 'EUR', notes: item.notes ?? '',
    })
    setShowForm(true)
    setError(null)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.fromCity.trim() || !form.toCity.trim()) {
      setError('Skąd i dokąd są wymagane.')
      return
    }
    setSaving(true)
    setError(null)
    const payload: Record<string, unknown> = {
      from: { city: form.fromCity, airport: form.fromAirport, country: form.fromCountry },
      to: { city: form.toCity, airport: form.toAirport, country: form.toCountry },
      departureTime: form.departureTime,
      arrivalTime: form.arrivalTime,
      flightNumber: form.flightNumber,
      airline: form.airline,
      aircraft: form.aircraft,
      seatNumber: form.seatNumber,
      class: form.flightClass,
      price: form.price ? parseFloat(form.price) : 0,
      currency: form.currency,
      notes: form.notes,
    }
    try {
      if (editId) {
        await editorApi.updateFlight(editId, payload)
      } else {
        await editorApi.createFlight(travelId, payload)
      }
      await load()
      setShowForm(false)
      setEditId(null)
    } catch {
      setError('Błąd podczas zapisu lotu.')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (id: string) => {
    if (!window.confirm('Usunąć ten lot?')) return
    try {
      await editorApi.deleteFlight(id)
      await load()
    } catch {
      setError('Błąd podczas usuwania.')
    }
  }

  return (
    <div className="items-section">
      <div className="items-header">
        <h3>Loty ({items.length})</h3>
        {!showForm && (
          <button className="btn-primary" type="button" onClick={() => { setEditId(null); setForm(emptyFlight()); setShowForm(true); setError(null) }}>
            + Dodaj lot
          </button>
        )}
      </div>

      {loading ? (
        <div className="empty-state">Ładowanie...</div>
      ) : items.length === 0 && !showForm ? (
        <div className="empty-state">Brak lotów.</div>
      ) : (
        <div className="items-list">
          {items.map(item => (
            <div key={item.id} className="item-card">
              <div className="item-card-icon">✈️</div>
              <div className="item-card-body">
                <div className="item-card-title">{item.from?.city} → {item.to?.city}</div>
                <div className="item-card-sub">
                  {item.airline ?? ''}{item.flightNumber ? ` ${item.flightNumber}` : ''}
                  {item.departureTime ? ` · ${item.departureTime.slice(0, 10)}` : ''}
                  {item.price ? ` · ${item.price} ${item.currency}` : ''}
                </div>
              </div>
              <div className="item-card-actions">
                <button className="btn-icon" type="button" onClick={() => openEdit(item)}>Edytuj</button>
                <button className="btn-danger" type="button" onClick={() => handleDelete(item.id)}>Usuń</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showForm && (
        <form className="inline-form" onSubmit={handleSubmit}>
          <div className="inline-form-header">{editId ? 'Edytuj lot' : 'Nowy lot'}</div>

          <div className="form-row three">
            <div className="field"><label>Skąd — miasto *</label><input type="text" value={form.fromCity} onChange={e => setF('fromCity', e.target.value)} placeholder="np. Warszawa" required /></div>
            <div className="field"><label>Kod lotniska</label><input type="text" value={form.fromAirport} onChange={e => setF('fromAirport', e.target.value)} placeholder="WAW" maxLength={4} /></div>
            <div className="field"><label>Kraj</label><input type="text" value={form.fromCountry} onChange={e => setF('fromCountry', e.target.value)} placeholder="Polska" /></div>
          </div>

          <div className="form-row three">
            <div className="field"><label>Dokąd — miasto *</label><input type="text" value={form.toCity} onChange={e => setF('toCity', e.target.value)} placeholder="np. Oslo" required /></div>
            <div className="field"><label>Kod lotniska</label><input type="text" value={form.toAirport} onChange={e => setF('toAirport', e.target.value)} placeholder="OSL" maxLength={4} /></div>
            <div className="field"><label>Kraj</label><input type="text" value={form.toCountry} onChange={e => setF('toCountry', e.target.value)} placeholder="Norwegia" /></div>
          </div>

          <div className="form-row">
            <div className="field"><label>Data i godz. odlotu</label><input type="datetime-local" value={form.departureTime} onChange={e => setF('departureTime', e.target.value)} /></div>
            <div className="field"><label>Data i godz. przylotu</label><input type="datetime-local" value={form.arrivalTime} onChange={e => setF('arrivalTime', e.target.value)} /></div>
          </div>

          <div className="form-row three">
            <div className="field"><label>Numer lotu</label><input type="text" value={form.flightNumber} onChange={e => setF('flightNumber', e.target.value)} placeholder="LO123" /></div>
            <div className="field"><label>Linia lotnicza</label><input type="text" value={form.airline} onChange={e => setF('airline', e.target.value)} placeholder="LOT" /></div>
            <div className="field"><label>Samolot</label><input type="text" value={form.aircraft} onChange={e => setF('aircraft', e.target.value)} placeholder="Boeing 737" /></div>
          </div>

          <div className="form-row three">
            <div className="field"><label>Nr miejsca</label><input type="text" value={form.seatNumber} onChange={e => setF('seatNumber', e.target.value)} placeholder="12A" /></div>
            <div className="field"><label>Klasa</label><select value={form.flightClass} onChange={e => setF('flightClass', e.target.value)}>{CLASSES.map(c => <option key={c} value={c}>{c}</option>)}</select></div>
            <div className="field"><label>Waluta</label><select value={form.currency} onChange={e => setF('currency', e.target.value)}>{CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}</select></div>
          </div>

          <div className="form-row">
            <div className="field"><label>Cena</label><input type="number" min="0" step="0.01" value={form.price} onChange={e => setF('price', e.target.value)} placeholder="0.00" /></div>
            <div className="field"><label>Notatki</label><input type="text" value={form.notes} onChange={e => setF('notes', e.target.value)} placeholder="Opcjonalne uwagi" /></div>
          </div>

          {error && <div style={{ color: 'var(--color-danger)', fontSize: '0.875rem' }}>{error}</div>}
          <div className="editor-actions">
            <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Zapisywanie...' : (editId ? 'Zapisz zmiany' : 'Dodaj lot')}</button>
            <button type="button" className="btn-secondary" onClick={() => { setShowForm(false); setEditId(null); setError(null) }}>Anuluj</button>
          </div>
        </form>
      )}
    </div>
  )
}

// ── Car trips tab ─────────────────────────────────────────────────────────────

interface CarForm {
  from: string; to: string; date: string; vehicle: string
  distance: string; rentalCost: string; fuelCost: string; currency: string; notes: string
}

const emptyCar = (): CarForm => ({
  from: '', to: '', date: '', vehicle: '',
  distance: '', rentalCost: '', fuelCost: '', currency: 'EUR', notes: '',
})

function CarTripsTab({ travelId }: { travelId: string }) {
  const [items, setItems] = useState<CarTrip[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [form, setForm] = useState<CarForm>(emptyCar())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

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

  const setF = <K extends keyof CarForm>(k: K, v: CarForm[K]) =>
    setForm(p => ({ ...p, [k]: v }))

  const openEdit = (item: CarTrip) => {
    setEditId(item.id)
    setForm({
      from: item.from ?? '', to: item.to ?? '', date: item.date ?? '',
      vehicle: item.vehicle ?? '', distance: item.distance != null ? String(item.distance) : '',
      rentalCost: item.rentalCost != null ? String(item.rentalCost) : '',
      fuelCost: item.fuelCost != null ? String(item.fuelCost) : '',
      currency: 'EUR', notes: item.notes ?? '',
    })
    setShowForm(true)
    setError(null)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.from.trim() || !form.to.trim()) {
      setError('Skąd i dokąd są wymagane.')
      return
    }
    setSaving(true)
    setError(null)
    const payload: Record<string, unknown> = {
      from: form.from, to: form.to, date: form.date, vehicle: form.vehicle,
      distance: form.distance ? parseFloat(form.distance) : undefined,
      rentalCost: form.rentalCost ? parseFloat(form.rentalCost) : undefined,
      fuelCost: form.fuelCost ? parseFloat(form.fuelCost) : undefined,
      currency: form.currency, notes: form.notes,
    }
    try {
      if (editId) { await editorApi.updateCarTrip(editId, payload) }
      else { await editorApi.createCarTrip(travelId, payload) }
      await load(); setShowForm(false); setEditId(null)
    } catch { setError('Błąd podczas zapisu.') }
    finally { setSaving(false) }
  }

  const handleDelete = async (id: string) => {
    if (!window.confirm('Usunąć ten wynajem?')) return
    try { await editorApi.deleteCarTrip(id); await load() }
    catch { setError('Błąd podczas usuwania.') }
  }

  return (
    <div className="items-section">
      <div className="items-header">
        <h3>Wynajmy samochodowe ({items.length})</h3>
        {!showForm && (
          <button className="btn-primary" type="button" onClick={() => { setEditId(null); setForm(emptyCar()); setShowForm(true); setError(null) }}>
            + Dodaj wynajem
          </button>
        )}
      </div>
      {loading ? <div className="empty-state">Ładowanie...</div>
        : items.length === 0 && !showForm ? <div className="empty-state">Brak wynajmów samochodowych.</div>
          : (
            <div className="items-list">
              {items.map(item => (
                <div key={item.id} className="item-card">
                  <div className="item-card-icon">🚗</div>
                  <div className="item-card-body">
                    <div className="item-card-title">{item.from} → {item.to}</div>
                    <div className="item-card-sub">
                      {item.vehicle ?? ''}{item.date ? ` · ${item.date}` : ''}
                      {item.distance ? ` · ${item.distance} km` : ''}
                    </div>
                  </div>
                  <div className="item-card-actions">
                    <button className="btn-icon" type="button" onClick={() => openEdit(item)}>Edytuj</button>
                    <button className="btn-danger" type="button" onClick={() => handleDelete(item.id)}>Usuń</button>
                  </div>
                </div>
              ))}
            </div>
          )}
      {showForm && (
        <form className="inline-form" onSubmit={handleSubmit}>
          <div className="inline-form-header">{editId ? 'Edytuj wynajem' : 'Nowy wynajem'}</div>
          <div className="form-row">
            <div className="field"><label>Skąd *</label><input type="text" value={form.from} onChange={e => setF('from', e.target.value)} placeholder="np. Oslo" required /></div>
            <div className="field"><label>Dokąd *</label><input type="text" value={form.to} onChange={e => setF('to', e.target.value)} placeholder="np. Bergen" required /></div>
          </div>
          <div className="form-row">
            <div className="field"><label>Data</label><input type="date" value={form.date} onChange={e => setF('date', e.target.value)} /></div>
            <div className="field"><label>Pojazd (model)</label><input type="text" value={form.vehicle} onChange={e => setF('vehicle', e.target.value)} placeholder="np. VW Golf" /></div>
          </div>
          <div className="form-row three">
            <div className="field"><label>Dystans (km)</label><input type="number" min="0" value={form.distance} onChange={e => setF('distance', e.target.value)} placeholder="0" /></div>
            <div className="field"><label>Koszt wynajmu</label><input type="number" min="0" step="0.01" value={form.rentalCost} onChange={e => setF('rentalCost', e.target.value)} placeholder="0.00" /></div>
            <div className="field"><label>Koszt paliwa</label><input type="number" min="0" step="0.01" value={form.fuelCost} onChange={e => setF('fuelCost', e.target.value)} placeholder="0.00" /></div>
          </div>
          <div className="form-row">
            <div className="field"><label>Waluta</label><select value={form.currency} onChange={e => setF('currency', e.target.value)}>{CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}</select></div>
            <div className="field"><label>Notatki</label><input type="text" value={form.notes} onChange={e => setF('notes', e.target.value)} /></div>
          </div>
          {error && <div style={{ color: 'var(--color-danger)', fontSize: '0.875rem' }}>{error}</div>}
          <div className="editor-actions">
            <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Zapisywanie...' : (editId ? 'Zapisz zmiany' : 'Dodaj wynajem')}</button>
            <button type="button" className="btn-secondary" onClick={() => { setShowForm(false); setEditId(null); setError(null) }}>Anuluj</button>
          </div>
        </form>
      )}
    </div>
  )
}

// ── Other transport tab ───────────────────────────────────────────────────────

interface OtherForm {
  type: string; from: string; to: string; departureTime: string; arrivalTime: string
  duration: string; distance: string; operator: string; price: string; currency: string; notes: string
}

const emptyOther = (): OtherForm => ({
  type: 'pociąg', from: '', to: '', departureTime: '', arrivalTime: '',
  duration: '', distance: '', operator: '', price: '', currency: 'PLN', notes: '',
})

function OtherTransportTab({ travelId }: { travelId: string }) {
  const [items, setItems] = useState<OtherTransport[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [form, setForm] = useState<OtherForm>(emptyOther())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const data = await travelsApi.transport(travelId)
      setItems(Array.isArray(data?.other) ? data.other : [])
    } catch {
      setItems([])
    } finally {
      setLoading(false)
    }
  }, [travelId])

  useEffect(() => { load() }, [load])

  const setF = <K extends keyof OtherForm>(k: K, v: OtherForm[K]) =>
    setForm(p => ({ ...p, [k]: v }))

  const openEdit = (item: OtherTransport) => {
    setEditId(item.id)
    setForm({
      type: item.type ?? 'pociąg', from: item.from ?? '', to: item.to ?? '',
      departureTime: item.departureTime ?? '', arrivalTime: item.arrivalTime ?? '',
      duration: item.duration != null ? String(item.duration) : '',
      distance: item.distance != null ? String(item.distance) : '',
      operator: item.operator ?? '',
      price: item.price != null ? String(item.price) : '',
      currency: item.currency ?? 'PLN', notes: item.notes ?? '',
    })
    setShowForm(true)
    setError(null)
  }

  const typeIcon = (type: string) => {
    const map: Record<string, string> = { pociąg: '🚆', autobus: '🚌', prom: '⛴️', metro: '🚇', tramwaj: '🚋', taksówka: '🚕', inne: '🚐' }
    return map[type] ?? '🚐'
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.from.trim() || !form.to.trim()) {
      setError('Skąd i dokąd są wymagane.')
      return
    }
    setSaving(true)
    setError(null)
    const payload: Record<string, unknown> = {
      type: form.type, from: form.from, to: form.to,
      departureTime: form.departureTime, arrivalTime: form.arrivalTime,
      duration: form.duration || undefined,
      distance: form.distance ? parseFloat(form.distance) : undefined,
      operator: form.operator,
      price: form.price ? parseFloat(form.price) : 0,
      currency: form.currency, notes: form.notes,
    }
    try {
      if (editId) { await editorApi.updateOtherTransport(editId, payload) }
      else { await editorApi.createOtherTransport(travelId, payload) }
      await load(); setShowForm(false); setEditId(null)
    } catch { setError('Błąd podczas zapisu.') }
    finally { setSaving(false) }
  }

  const handleDelete = async (id: string) => {
    if (!window.confirm('Usunąć ten transport?')) return
    try { await editorApi.deleteOtherTransport(id); await load() }
    catch { setError('Błąd podczas usuwania.') }
  }

  return (
    <div className="items-section">
      <div className="items-header">
        <h3>Inne środki transportu ({items.length})</h3>
        {!showForm && (
          <button className="btn-primary" type="button" onClick={() => { setEditId(null); setForm(emptyOther()); setShowForm(true); setError(null) }}>
            + Dodaj transport
          </button>
        )}
      </div>
      {loading ? <div className="empty-state">Ładowanie...</div>
        : items.length === 0 && !showForm ? <div className="empty-state">Brak innych środków transportu.</div>
          : (
            <div className="items-list">
              {items.map(item => (
                <div key={item.id} className="item-card">
                  <div className="item-card-icon">{typeIcon(item.type)}</div>
                  <div className="item-card-body">
                    <div className="item-card-title">{item.from} → {item.to}</div>
                    <div className="item-card-sub">
                      {item.type}{item.operator ? ` · ${item.operator}` : ''}
                      {item.price ? ` · ${item.price} ${item.currency}` : ''}
                    </div>
                  </div>
                  <div className="item-card-actions">
                    <button className="btn-icon" type="button" onClick={() => openEdit(item)}>Edytuj</button>
                    <button className="btn-danger" type="button" onClick={() => handleDelete(item.id)}>Usuń</button>
                  </div>
                </div>
              ))}
            </div>
          )}
      {showForm && (
        <form className="inline-form" onSubmit={handleSubmit}>
          <div className="inline-form-header">{editId ? 'Edytuj transport' : 'Nowy transport'}</div>
          <div className="form-row">
            <div className="field">
              <label>Typ</label>
              <select value={form.type} onChange={e => setF('type', e.target.value)}>
                {OTHER_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div className="field"><label>Operator</label><input type="text" value={form.operator} onChange={e => setF('operator', e.target.value)} placeholder="np. PKP, Flixbus" /></div>
          </div>
          <div className="form-row">
            <div className="field"><label>Skąd *</label><input type="text" value={form.from} onChange={e => setF('from', e.target.value)} placeholder="np. Kraków" required /></div>
            <div className="field"><label>Dokąd *</label><input type="text" value={form.to} onChange={e => setF('to', e.target.value)} placeholder="np. Warszawa" required /></div>
          </div>
          <div className="form-row">
            <div className="field"><label>Godz. odjazdu</label><input type="time" value={form.departureTime} onChange={e => setF('departureTime', e.target.value)} /></div>
            <div className="field"><label>Godz. przyjazdu</label><input type="time" value={form.arrivalTime} onChange={e => setF('arrivalTime', e.target.value)} /></div>
          </div>
          <div className="form-row three">
            <div className="field"><label>Czas trwania (min)</label><input type="number" min="0" value={form.duration} onChange={e => setF('duration', e.target.value)} placeholder="0" /></div>
            <div className="field"><label>Dystans (km)</label><input type="number" min="0" value={form.distance} onChange={e => setF('distance', e.target.value)} placeholder="0" /></div>
            <div className="field"><label>Cena</label><input type="number" min="0" step="0.01" value={form.price} onChange={e => setF('price', e.target.value)} placeholder="0.00" /></div>
          </div>
          <div className="form-row">
            <div className="field"><label>Waluta</label><select value={form.currency} onChange={e => setF('currency', e.target.value)}>{CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}</select></div>
            <div className="field"><label>Notatki</label><input type="text" value={form.notes} onChange={e => setF('notes', e.target.value)} /></div>
          </div>
          {error && <div style={{ color: 'var(--color-danger)', fontSize: '0.875rem' }}>{error}</div>}
          <div className="editor-actions">
            <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Zapisywanie...' : (editId ? 'Zapisz zmiany' : 'Dodaj transport')}</button>
            <button type="button" className="btn-secondary" onClick={() => { setShowForm(false); setEditId(null); setError(null) }}>Anuluj</button>
          </div>
        </form>
      )}
    </div>
  )
}

// ── Main component ────────────────────────────────────────────────────────────

export default function StepTransport({ travelId }: StepTransportProps) {
  const [activeTab, setActiveTab] = useState<'flights' | 'cars' | 'other'>('flights')

  return (
    <div>
      <div className="editor-step-header">
        <h2>Transport</h2>
        <p>Loty, wynajmy samochodowe i inne środki transportu</p>
      </div>

      <div className="tabs">
        <button className={`tab-btn${activeTab === 'flights' ? ' active' : ''}`} type="button" onClick={() => setActiveTab('flights')}>
          ✈️ Loty
        </button>
        <button className={`tab-btn${activeTab === 'cars' ? ' active' : ''}`} type="button" onClick={() => setActiveTab('cars')}>
          🚗 Wynajmy
        </button>
        <button className={`tab-btn${activeTab === 'other' ? ' active' : ''}`} type="button" onClick={() => setActiveTab('other')}>
          🚆 Inne
        </button>
      </div>

      {activeTab === 'flights' && <FlightsTab travelId={travelId} />}
      {activeTab === 'cars' && <CarTripsTab travelId={travelId} />}
      {activeTab === 'other' && <OtherTransportTab travelId={travelId} />}
    </div>
  )
}
