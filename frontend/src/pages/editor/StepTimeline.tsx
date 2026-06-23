import { useState, useEffect, useCallback } from 'react'
import { travelsApi } from '../../api/travels'
import { editorApi } from '../../api/editor'
import type { TimelineEvent } from '../../types'

interface StepTimelineProps {
  travelId: string
}

const CURRENCIES = ['PLN', 'EUR', 'USD', 'GBP', 'NOK', 'SEK', 'DKK', 'CZK', 'CHF', 'HUF', 'RON']
const CATEGORIES = ['Muzeum', 'Restauracja', 'Atrakcja', 'Sport', 'Zakupy', 'Natura', 'Kultura', 'Inne']
const PAYMENT_METHODS = ['Gotówka', 'Karta', 'Online', 'Gratis']

interface ActivityForm {
  date: string
  time: string
  name: string
  description: string
  location: string
  address: string
  coordinates: string
  category: string
  subcategory: string
  price: string
  currency: string
  paymentMethod: string
  notes: string
}

const emptyForm = (): ActivityForm => ({
  date: '',
  time: '',
  name: '',
  description: '',
  location: '',
  address: '',
  coordinates: '',
  category: 'Atrakcja',
  subcategory: '',
  price: '',
  currency: 'PLN',
  paymentMethod: 'Karta',
  notes: '',
})

type ActivityItem = TimelineEvent & { _id?: string }

export default function StepTimeline({ travelId }: StepTimelineProps) {
  const [items, setItems] = useState<ActivityItem[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [form, setForm] = useState<ActivityForm>(emptyForm())
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const data: TimelineEvent[] = await travelsApi.timeline(travelId)
      const activities = (Array.isArray(data) ? data : [])
        .filter(e => e.type === 'activity')
        .sort((a, b) => (a.date ?? '') < (b.date ?? '') ? -1 : 1) as ActivityItem[]
      setItems(activities)
    } catch {
      setItems([])
    } finally {
      setLoading(false)
    }
  }, [travelId])

  useEffect(() => { load() }, [load])

  const setF = <K extends keyof ActivityForm>(k: K, v: ActivityForm[K]) =>
    setForm(p => ({ ...p, [k]: v }))

  const openAdd = () => {
    setEditId(null)
    setEditName('')
    setForm(emptyForm())
    setShowForm(true)
    setError(null)
  }

  const openEdit = (item: ActivityItem) => {
    setEditId(item._id ?? null)
    setEditName(item.name ?? '')
    setForm({
      date: item.date ?? '',
      time: item.time ?? '',
      name: item.name ?? '',
      description: item.description ?? '',
      location: item.location ?? '',
      address: item.address ?? '',
      coordinates: item.coordinates ?? '',
      category: item.category ?? 'Atrakcja',
      subcategory: item.subcategory ?? '',
      price: item.price != null ? String(item.price) : '',
      currency: item.currency ?? 'PLN',
      paymentMethod: item.paymentMethod ?? 'Karta',
      notes: item.notes ?? '',
    })
    setShowForm(true)
    setError(null)
  }

  const handleCancel = () => {
    setShowForm(false)
    setEditId(null)
    setEditName('')
    setForm(emptyForm())
    setError(null)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.date || !form.name.trim()) {
      setError('Data i nazwa są wymagane.')
      return
    }
    setSaving(true)
    setError(null)
    const payload: Record<string, unknown> = {
      type: 'activity',
      date: form.date,
      time: form.time || undefined,
      name: form.name.trim(),
      description: form.description,
      location: form.location,
      address: form.address || undefined,
      coordinates: form.coordinates || undefined,
      category: form.category,
      subcategory: form.subcategory,
      price: form.price ? parseFloat(form.price) : undefined,
      currency: form.currency,
      paymentMethod: form.paymentMethod,
      notes: form.notes,
    }
    try {
      if (editId) {
        await editorApi.updateTimelineEvent(travelId, editId, payload)
      } else {
        await editorApi.createTimelineEvent(travelId, payload)
      }
      await load()
      setShowForm(false)
      setEditId(null)
      setEditName('')
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    } catch {
      setError('Błąd podczas zapisu aktywności.')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (id: string) => {
    if (!window.confirm('Usunąć tę aktywność?')) return
    try {
      await editorApi.deleteTimelineEvent(travelId, id)
      await load()
    } catch {
      setError('Błąd podczas usuwania.')
    }
  }

  const categoryIcon = (cat: string) => {
    const map: Record<string, string> = {
      Muzeum: '🏛️', Restauracja: '🍽️', Atrakcja: '🎡', Sport: '🏃',
      Zakupy: '🛍️', Natura: '🌿', Kultura: '🎭', Inne: '📍',
    }
    return map[cat] ?? '📍'
  }

  return (
    <div>
      <div className="editor-step-header">
        <h2>Atrakcje i aktywności</h2>
        <p>Miejsca i aktywności odwiedzone podczas podróży</p>
      </div>

      {saved && (
        <div style={{ color: 'var(--color-success, #22c55e)', fontSize: '0.875rem', padding: '0.5rem 0' }}>
          Zapisano pomyślnie!
        </div>
      )}

      <div className="items-section">
        <div className="items-header">
          <h3>Aktywności ({items.length})</h3>
          {!showForm && (
            <button className="btn-primary" type="button" onClick={openAdd}>
              + Dodaj aktywność
            </button>
          )}
        </div>

        {loading ? (
          <div className="empty-state">Ładowanie...</div>
        ) : items.length === 0 && !showForm ? (
          <div className="empty-state">Brak aktywności. Dodaj atrakcje, restauracje i inne miejsca.</div>
        ) : (
          <div className="items-list">
            {items.map((item, idx) => (
              <div key={item._id ?? idx} className="item-card">
                <div className="item-card-icon">{categoryIcon(item.category ?? '')}</div>
                <div className="item-card-body">
                  <div className="item-card-title">{item.name}</div>
                  <div className="item-card-sub">
                    {item.date}{item.time ? ` o ${item.time}` : ''}
                    {item.category ? ` · ${item.category}` : ''}
                    {item.location ? ` · ${item.location}` : ''}
                    {item.price ? ` · ${item.price} ${item.currency}` : ''}
                  </div>
                </div>
                <div className="item-card-actions">
                  <button className="btn-icon" type="button" onClick={() => openEdit(item)}>Edytuj</button>
                  {item._id && (
                    <button className="btn-danger" type="button" onClick={() => handleDelete(item._id!)}>Usuń</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {showForm && (
          <form className="inline-form" onSubmit={handleSubmit}>
            <div className="inline-form-header">
              {editId ? `Edytujesz: ${editName}` : 'Nowa aktywność'}
            </div>

            <div className="form-row">
              <div className="field">
                <label>Data *</label>
                <input type="date" value={form.date} onChange={e => setF('date', e.target.value)} required />
              </div>
              <div className="field">
                <label>Godzina</label>
                <input type="time" value={form.time} onChange={e => setF('time', e.target.value)} />
              </div>
            </div>

            <div className="field">
              <label>Nazwa *</label>
              <input type="text" value={form.name} onChange={e => setF('name', e.target.value)} placeholder="np. Muzeum Narodowe" required />
            </div>

            <div className="field">
              <label>Opis</label>
              <textarea value={form.description} onChange={e => setF('description', e.target.value)} placeholder="Opcjonalny opis..." rows={2} />
            </div>

            <div className="form-row">
              <div className="field">
                <label>Lokalizacja</label>
                <input type="text" value={form.location} onChange={e => setF('location', e.target.value)} placeholder="Nazwa miejsca" />
              </div>
              <div className="field">
                <label>Adres</label>
                <input type="text" value={form.address} onChange={e => setF('address', e.target.value)} placeholder="Ulica i numer" />
              </div>
            </div>

            <div className="field">
              <label>Współrzędne (lat,lng)</label>
              <input type="text" value={form.coordinates} onChange={e => setF('coordinates', e.target.value)} placeholder="np. 52.2297,21.0122" />
            </div>

            <div className="form-row">
              <div className="field">
                <label>Kategoria</label>
                <select value={form.category} onChange={e => setF('category', e.target.value)}>
                  {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div className="field">
                <label>Podkategoria</label>
                <input type="text" value={form.subcategory} onChange={e => setF('subcategory', e.target.value)} placeholder="np. Sztuka nowoczesna" />
              </div>
            </div>

            <div className="form-row three">
              <div className="field">
                <label>Cena</label>
                <input type="number" min="0" step="0.01" value={form.price} onChange={e => setF('price', e.target.value)} placeholder="0.00" />
              </div>
              <div className="field">
                <label>Waluta</label>
                <select value={form.currency} onChange={e => setF('currency', e.target.value)}>
                  {CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div className="field">
                <label>Płatność</label>
                <select value={form.paymentMethod} onChange={e => setF('paymentMethod', e.target.value)}>
                  {PAYMENT_METHODS.map(p => <option key={p} value={p}>{p}</option>)}
                </select>
              </div>
            </div>

            <div className="field">
              <label>Notatki</label>
              <textarea value={form.notes} onChange={e => setF('notes', e.target.value)} placeholder="Dodatkowe uwagi..." rows={2} />
            </div>

            {error && (
              <div style={{ color: 'var(--color-danger)', fontSize: '0.875rem' }}>{error}</div>
            )}

            <div className="editor-actions">
              <button type="submit" className="btn-primary" disabled={saving}>
                {saving ? 'Zapisywanie...' : 'Zapisz'}
              </button>
              <button type="button" className="btn-secondary" onClick={handleCancel}>Anuluj</button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
