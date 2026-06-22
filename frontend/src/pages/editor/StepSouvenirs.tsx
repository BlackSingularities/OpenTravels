import { useState, useEffect, useCallback } from 'react'
import { travelsApi } from '../../api/travels'
import { editorApi } from '../../api/editor'
import type { Souvenir } from '../../types'

interface StepSouvenirsProps {
  travelId: string
}

const CURRENCIES = ['PLN', 'EUR', 'USD', 'GBP', 'NOK', 'SEK', 'DKK', 'CZK', 'CHF', 'HUF', 'RON']
const SOUVENIR_TYPES = ['Magnes', 'Koszulka', 'Brelok', 'Pocztówka', 'Alkohol', 'Sztuka', 'Biżuteria', 'Jedzenie', 'Inne']

interface SouvenirForm {
  name: string
  type: string
  country: string
  date: string
  price: string
  currency: string
  shop: string
  recipient: string
  description: string
  imageFile: File | null
}

const emptyForm = (): SouvenirForm => ({
  name: '',
  type: 'Inne',
  country: '',
  date: '',
  price: '',
  currency: 'PLN',
  shop: '',
  recipient: '',
  description: '',
  imageFile: null,
})

const TYPE_ICONS: Record<string, string> = {
  Magnes: '🧲', Koszulka: '👕', Brelok: '🗝️', Pocztówka: '📮',
  Alkohol: '🍾', Sztuka: '🎨', Biżuteria: '💍', Jedzenie: '🍫', Inne: '🎁',
}

export default function StepSouvenirs({ travelId }: StepSouvenirsProps) {
  const [items, setItems] = useState<Souvenir[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [form, setForm] = useState<SouvenirForm>(emptyForm())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [imagePreview, setImagePreview] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const data = await travelsApi.souvenirs(travelId)
      setItems(Array.isArray(data) ? data : data.items ?? [])
    } catch {
      setItems([])
    } finally {
      setLoading(false)
    }
  }, [travelId])

  useEffect(() => { load() }, [load])

  const setF = <K extends keyof SouvenirForm>(k: K, v: SouvenirForm[K]) =>
    setForm(p => ({ ...p, [k]: v }))

  const openAdd = () => {
    setEditId(null)
    setForm(emptyForm())
    setImagePreview(null)
    setShowForm(true)
    setError(null)
  }

  const openEdit = (item: Souvenir) => {
    setEditId(item.id)
    setForm({
      name: item.name ?? '',
      type: item.type ?? 'Inne',
      country: item.country ?? '',
      date: item.date ?? '',
      price: item.price != null ? String(item.price) : '',
      currency: item.currency ?? 'PLN',
      shop: item.shop ?? '',
      recipient: item.recipient ?? '',
      description: item.description ?? '',
      imageFile: null,
    })
    setImagePreview(item.imagePath ?? null)
    setShowForm(true)
    setError(null)
  }

  const handleCancel = () => {
    setShowForm(false)
    setEditId(null)
    setError(null)
    setImagePreview(null)
  }

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setF('imageFile', file)
    const reader = new FileReader()
    reader.onload = ev => setImagePreview(ev.target?.result as string)
    reader.readAsDataURL(file)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.name.trim()) {
      setError('Nazwa pamiątki jest wymagana.')
      return
    }
    setSaving(true)
    setError(null)

    let imagePath: string | undefined
    if (form.imageFile) {
      try {
        const result = await editorApi.uploadImage(travelId, form.imageFile, 'souvenirs')
        imagePath = result.url
      } catch {
        setError('Błąd podczas uploadu zdjęcia.')
        setSaving(false)
        return
      }
    }

    const payload: Record<string, unknown> = {
      name: form.name.trim(),
      type: form.type,
      country: form.country,
      date: form.date,
      price: form.price ? parseFloat(form.price) : 0,
      currency: form.currency,
      shop: form.shop,
      recipient: form.recipient,
      description: form.description,
      ...(imagePath ? { imagePath } : {}),
    }

    try {
      if (editId) {
        await editorApi.updateSouvenir(editId, payload)
      } else {
        await editorApi.createSouvenir(travelId, payload)
      }
      await load()
      setShowForm(false)
      setEditId(null)
      setImagePreview(null)
    } catch {
      setError('Błąd podczas zapisu pamiątki.')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (id: string) => {
    if (!window.confirm('Usunąć tę pamiątkę?')) return
    try {
      await editorApi.deleteSouvenir(id)
      await load()
    } catch {
      setError('Błąd podczas usuwania.')
    }
  }

  return (
    <div>
      <div className="editor-step-header">
        <h2>Pamiątki</h2>
        <p>Rzeczy przywiezione z podróży</p>
      </div>

      <div className="items-section">
        <div className="items-header">
          <h3>Pamiątki ({items.length})</h3>
          {!showForm && (
            <button className="btn-primary" type="button" onClick={openAdd}>
              + Dodaj pamiątkę
            </button>
          )}
        </div>

        {loading ? (
          <div className="empty-state">Ładowanie...</div>
        ) : items.length === 0 && !showForm ? (
          <div className="empty-state">Brak pamiątek. Dodaj pierwsze zakupy z tej podróży.</div>
        ) : (
          <div className="items-list">
            {items.map(item => (
              <div key={item.id} className="item-card">
                {item.thumbnailPath ? (
                  <img
                    src={item.thumbnailPath}
                    alt={item.name}
                    style={{ width: 48, height: 48, borderRadius: 8, objectFit: 'cover', flexShrink: 0 }}
                  />
                ) : (
                  <div className="item-card-icon">{TYPE_ICONS[item.type] ?? '🎁'}</div>
                )}
                <div className="item-card-body">
                  <div className="item-card-title">{item.name}</div>
                  <div className="item-card-sub">
                    {item.type}{item.country ? ` · ${item.country}` : ''}
                    {item.date ? ` · ${item.date}` : ''}
                    {item.price ? ` · ${item.price} ${item.currency}` : ''}
                    {item.recipient ? ` · dla: ${item.recipient}` : ''}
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
            <div className="inline-form-header">{editId ? 'Edytuj pamiątkę' : 'Nowa pamiątka'}</div>

            <div className="form-row">
              <div className="field">
                <label>Nazwa *</label>
                <input type="text" value={form.name} onChange={e => setF('name', e.target.value)} placeholder="np. Magnes z Oslofjordem" required />
              </div>
              <div className="field">
                <label>Typ</label>
                <select value={form.type} onChange={e => setF('type', e.target.value)}>
                  {SOUVENIR_TYPES.map(t => <option key={t} value={t}>{TYPE_ICONS[t]} {t}</option>)}
                </select>
              </div>
            </div>

            <div className="form-row">
              <div className="field">
                <label>Kraj</label>
                <input type="text" value={form.country} onChange={e => setF('country', e.target.value)} placeholder="np. Norwegia" />
              </div>
              <div className="field">
                <label>Data zakupu</label>
                <input type="date" value={form.date} onChange={e => setF('date', e.target.value)} />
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
                <label>Odbiorca</label>
                <input type="text" value={form.recipient} onChange={e => setF('recipient', e.target.value)} placeholder="np. dla siebie, mama" />
              </div>
            </div>

            <div className="form-row">
              <div className="field">
                <label>Sklep / Miejsce zakupu</label>
                <input type="text" value={form.shop} onChange={e => setF('shop', e.target.value)} placeholder="np. Duty Free Oslo" />
              </div>
            </div>

            <div className="field">
              <label>Opis</label>
              <textarea value={form.description} onChange={e => setF('description', e.target.value)} placeholder="Opcjonalny opis..." rows={2} />
            </div>

            <div className="field">
              <label>Zdjęcie</label>
              <div className="cover-upload">
                {imagePreview ? (
                  <img src={imagePreview} alt="podgląd" className="cover-preview" />
                ) : (
                  <div className="cover-placeholder">🎁</div>
                )}
                <label className="btn-upload">
                  Wybierz zdjęcie
                  <input type="file" accept="image/*" hidden onChange={handleImageChange} />
                </label>
                {imagePreview && (
                  <button type="button" className="btn-danger" onClick={() => { setImagePreview(null); setF('imageFile', null) }}>
                    Usuń
                  </button>
                )}
              </div>
            </div>

            {error && (
              <div style={{ color: 'var(--color-danger)', fontSize: '0.875rem' }}>{error}</div>
            )}

            <div className="editor-actions">
              <button type="submit" className="btn-primary" disabled={saving}>
                {saving ? 'Zapisywanie...' : (editId ? 'Zapisz zmiany' : 'Dodaj pamiątkę')}
              </button>
              <button type="button" className="btn-secondary" onClick={handleCancel}>Anuluj</button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
