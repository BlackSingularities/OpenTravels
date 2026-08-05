import { useState, useEffect, useCallback, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Pencil, Trash2 } from 'lucide-react'
import { travelsApi } from '../../api/travels'
import { editorApi } from '../../api/editor'
import { parseCoordInput } from '../../config/constants'
import { confirm } from '../../components/ui/confirm'
import { queryKeys } from '../../config/queryKeys'
import type { Souvenir } from '../../types'
import LocationPicker from '../../components/ui/LocationPicker'
import AttachmentsField from '../../components/ui/AttachmentsField'
import EditorModal from '../../components/ui/EditorModal'
import { imgUrl } from '../../utils/imageUrl'
import { mediaUrl } from '../../config/env'

interface StepSouvenirsProps {
  travelId: string
}

const CURRENCIES = ['PLN', 'EUR', 'USD', 'GBP', 'NOK', 'SEK', 'DKK', 'CZK', 'CHF', 'HUF', 'RON']
const SOUVENIR_TYPES = ['Wiza', 'Magnes', 'Koszulka', 'Brelok', 'Pocztówka', 'Alkohol', 'Sztuka', 'Biżuteria', 'Jedzenie', 'Inne']

interface SouvenirForm {
  name: string
  type: string
  country: string
  location: string
  coordinates: string
  date: string
  time: string
  price: string
  currency: string
  shop: string
  recipient: string
  description: string
  notes: string
  tags: string[]
  imageFile: File | null
  model3dPath?: string
  attachments: string[]
}

const emptyForm = (): SouvenirForm => ({
  name: '',
  type: 'Inne',
  country: '',
  location: '',
  coordinates: '',
  date: '',
  time: '',
  price: '',
  currency: 'PLN',
  shop: '',
  recipient: '',
  description: '',
  notes: '',
  tags: [],
  imageFile: null,
  model3dPath: undefined,
  attachments: [],
})

const TYPE_ICONS: Record<string, string> = {
  Wiza: '🛂',
  Magnes: '🧲', Koszulka: '👕', Brelok: '🗝️', Pocztówka: '📮',
  Alkohol: '🍾', Sztuka: '🎨', Biżuteria: '💍', Jedzenie: '🍫', Inne: '🎁',
}

function TagInput({
  label,
  values,
  onChange,
  placeholder,
}: {
  label: string
  values: string[]
  onChange: (v: string[]) => void
  placeholder?: string
}) {
  const [input, setInput] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  const addTag = (value: string) => {
    const trimmed = value.trim().replace(/,+$/, '').trim()
    if (trimmed && !values.includes(trimmed)) {
      onChange([...values, trimmed])
    }
    setInput('')
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault()
      addTag(input)
    } else if (e.key === 'Backspace' && input === '' && values.length > 0) {
      onChange(values.slice(0, -1))
    }
  }

  return (
    <div className="field">
      <label>{label}</label>
      <div className="tag-input-container" onClick={() => inputRef.current?.focus()}>
        {values.map(tag => (
          <span key={tag} className="tag-item">
            {tag}
            <button type="button" onClick={() => onChange(values.filter(v => v !== tag))}>×</button>
          </span>
        ))}
        <input
          ref={inputRef}
          className="tag-input-field"
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={() => { if (input.trim()) addTag(input) }}
          placeholder={values.length === 0 ? (placeholder ?? 'Wpisz i naciśnij Enter') : ''}
        />
      </div>
    </div>
  )
}

export default function StepSouvenirs({ travelId }: StepSouvenirsProps) {
  const queryClient = useQueryClient()
  const [items, setItems] = useState<Souvenir[]>([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [form, setForm] = useState<SouvenirForm>(emptyForm())
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const [model3dUploading, setModel3dUploading] = useState(false)
  const model3dInputRef = useRef<HTMLInputElement>(null)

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

  const flashSaved = () => { setSaved(true); setTimeout(() => setSaved(false), 2000) }

  const setF = <K extends keyof SouvenirForm>(k: K, v: SouvenirForm[K]) =>
    setForm(p => ({ ...p, [k]: v }))

  const openAdd = () => {
    setEditId(null)
    setEditName('')
    setForm(emptyForm())
    setImagePreview(null)
    setShowModal(true)
    setError(null)
  }

  const openEdit = (item: Souvenir) => {
    setEditId(item.id)
    setEditName(item.name ?? '')
    setForm({
      name: item.name ?? '',
      type: item.type ?? 'Inne',
      country: item.country ?? '',
      location: item.location ?? '',
      coordinates: Array.isArray(item.coordinates) ? item.coordinates.join(',') : (item.coordinates ?? ''),
      date: item.date ?? '',
      time: item.time ?? '',
      price: item.price != null ? String(item.price) : '',
      currency: item.currency ?? 'PLN',
      shop: item.shop ?? '',
      recipient: item.recipient ?? '',
      description: item.description ?? '',
      notes: item.notes ?? '',
      tags: item.tags ?? [],
      imageFile: null,
      model3dPath: (item as Souvenir & { model3dPath?: string }).model3dPath,
      attachments: item.attachments ?? [],
    })
    setImagePreview(item.imagePath ?? null)
    setShowModal(true)
    setError(null)
  }

  const handleCancel = () => {
    setShowModal(false)
    setEditId(null)
    setEditName('')
    setForm(emptyForm())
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
      setError('Nazwa zakupu jest wymagana.')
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
      location: form.location || undefined,
      coordinates: parseCoordInput(form.coordinates),
      date: form.date,
      time: form.time || undefined,
      price: form.price ? parseFloat(form.price) : 0,
      currency: form.currency,
      shop: form.shop,
      recipient: form.recipient,
      description: form.description,
      notes: form.notes || undefined,
      tags: form.tags,
      attachments: form.attachments,
      ...(imagePath ? { imagePath } : {}),
    }

    try {
      if (editId) {
        await editorApi.updateSouvenir(editId, payload)
      } else {
        await editorApi.createSouvenir(travelId, payload)
      }
      await load()
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.souvenirs(travelId) })
      void queryClient.invalidateQueries({ queryKey: ['souvenirs'] })
      setShowModal(false)
      setEditId(null)
      setEditName('')
      setImagePreview(null)
      flashSaved()
    } catch {
      setError('Błąd podczas zapisu zakupu.')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation()
    if (!(await confirm('Usunąć ten zakup?'))) return
    try {
      await editorApi.deleteSouvenir(id)
      await load()
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.souvenirs(travelId) })
      void queryClient.invalidateQueries({ queryKey: ['souvenirs'] })
    } catch {
      setError('Błąd podczas usuwania.')
    }
  }

  return (
    <div>
      <div className="editor-step-header">
        <h2>Zakupy</h2>
        <p>Zakupy, dokumenty i rzeczy związane z podróżą</p>
      </div>

      <div className="items-section">
        <div className="items-header">
          <h3>Zakupy ({items.length})</h3>
          <button className="btn-primary" type="button" onClick={openAdd}>
            + Dodaj zakup
          </button>
        </div>

        {saved && <div className="item-row-saved-toast">Zapisano pomyślnie!</div>}

        {loading ? (
          <div className="empty-state">Ładowanie...</div>
        ) : items.length === 0 ? (
          <div className="empty-state">Brak zakupów. Dodaj pierwszy zakup z tej podróży.</div>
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
                <div className="item-row-icon">
                  {item.thumbnailPath ? <img src={imgUrl(item.thumbnailPath)} alt="" /> : (TYPE_ICONS[item.type] ?? '🎁')}
                </div>
                <div className="item-row-body">
                  <div className="item-row-title"><span className="item-row-title-text">{item.name}</span></div>
                  <div className="item-row-sub">
                    {item.type}{item.country ? ` · ${item.country}` : ''}
                    {item.date ? ` · ${item.date}` : ''}
                    {item.price ? ` · ${item.price} ${item.currency}` : ''}
                    {item.recipient ? ` · dla: ${item.recipient}` : ''}
                  </div>
                </div>
                <div className="item-row-actions">
                  <button className="item-row-action" type="button" title="Edytuj" onClick={() => openEdit(item)}>
                    <Pencil size={14} />
                  </button>
                  <button className="item-row-action danger" type="button" title="Usuń" onClick={e => handleDelete(e, item.id)}>
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {showModal && (
        <EditorModal
          title={editId ? `Edytuj: ${editName}` : 'Nowy zakup'}
          subtitle={form.type}
          icon={<span style={{ fontSize: 22 }}>{TYPE_ICONS[form.type] ?? '🎁'}</span>}
          maxWidth={700}
          onClose={handleCancel}
          onSubmit={handleSubmit}
          saving={saving}
          error={error}
        >
          <div className="editor-modal-section-label">Podstawowe dane</div>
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

          <div className="editor-modal-section-label">Miejsce i data</div>
          <div className="form-row three">
            <div className="field">
              <label>Kraj</label>
              <input type="text" value={form.country} onChange={e => setF('country', e.target.value)} placeholder="np. Norwegia" />
            </div>
            <div className="field">
              <label>Data zakupu</label>
              <input type="date" value={form.date} onChange={e => setF('date', e.target.value)} />
            </div>
            <div className="field">
              <label>Godzina (np. wizyta w sklepie)</label>
              <input type="time" value={form.time} onChange={e => setF('time', e.target.value)} />
            </div>
          </div>

          <LocationPicker
            label="Miejsce zakupu"
            coordinates={form.coordinates}
            address={form.location}
            onChange={(coords, addr) => {
              setF('coordinates', coords)
              if (addr) setF('location', addr)
            }}
          />

          <div className="editor-modal-section-label">Cena i sklep</div>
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

          <div className="editor-modal-section-label">Opis i tagi</div>
          <div className="field">
            <label>Opis</label>
            <textarea value={form.description} onChange={e => setF('description', e.target.value)} placeholder="Opcjonalny opis..." rows={2} />
          </div>

          <div className="field">
            <label>Notatki</label>
            <textarea value={form.notes} onChange={e => setF('notes', e.target.value)} placeholder="Dodatkowe uwagi..." rows={2} />
          </div>

          <TagInput
            label="Tagi"
            values={form.tags}
            onChange={tags => setF('tags', tags)}
            placeholder="np. zakup, prezent, dokument..."
          />

          <div className="editor-modal-section-label">Zdjęcie i załączniki</div>
          <div className="field">
            <label>Zdjęcie</label>
            <div className="cover-upload">
              {imagePreview ? (
                <img src={imgUrl(imagePreview) ?? imagePreview} alt="podgląd" className="cover-preview" />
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

          <AttachmentsField
            travelId={travelId}
            value={form.attachments}
            onChange={next => setF('attachments', next)}
            subfolder="souvenirs"
            label="Załączniki (PDF, paragony, gwarancje)"
            hint="Dodaj paragon, fakturę lub dokument gwarancyjny do tego zakupu/wydatku."
          />

          {/* 3D model section */}
          <div style={{
            borderRadius: 10, border: '1px solid var(--border-color)',
            background: 'var(--bg-secondary)', padding: '0.75rem 1rem',
            display: 'flex', flexDirection: 'column', gap: '0.5rem',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                🧊 Model 3D
              </span>

              {form.model3dPath && (
                <>
                  <a href={mediaUrl(form.model3dPath) ?? form.model3dPath} download
                    style={{ fontSize: '0.78rem', color: 'var(--accent-primary)', textDecoration: 'none', padding: '2px 8px', border: '1px solid var(--accent-primary)', borderRadius: 5 }}>
                    ⬇ {form.model3dPath.split('/').pop()}
                  </a>
                  <button type="button"
                    onClick={async () => {
                      if (!editId) return
                      try { await editorApi.deleteModel3d(editId); setF('model3dPath', undefined) } catch { /* ignore */ }
                    }}
                    style={{ fontSize: '0.75rem', color: '#ef4444', padding: '2px 8px', border: '1px solid #ef4444', borderRadius: 5, background: 'transparent', cursor: 'pointer' }}>
                    🗑 Usuń
                  </button>
                </>
              )}

              {!editId ? (
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                  Zapisz najpierw, aby dodać model 3D
                </span>
              ) : (
                <label style={{ fontSize: '0.8rem', cursor: 'pointer', padding: '2px 10px', borderRadius: 5, border: '1px dashed var(--border-color)', color: 'var(--text-secondary)' }}>
                  {model3dUploading ? 'Wgrywanie...' : form.model3dPath ? '↺ Zastąp model' : '+ Dodaj model 3D (.glb/.gltf/.obj)'}
                  <input
                    ref={model3dInputRef}
                    type="file"
                    accept=".glb,.gltf,.obj,.stl,.fbx"
                    hidden
                    disabled={model3dUploading}
                    onChange={async e => {
                      const file = e.target.files?.[0]
                      if (!file || !editId) return
                      setModel3dUploading(true)
                      try {
                        const res = await editorApi.uploadModel3d(editId, file)
                        setF('model3dPath', res.url)
                      } catch {
                        setError('Błąd uploadu modelu 3D.')
                      } finally {
                        setModel3dUploading(false)
                        if (model3dInputRef.current) model3dInputRef.current.value = ''
                      }
                    }}
                  />
                </label>
              )}
            </div>
            {form.model3dPath && (
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                Format GLB/GLTF można przeglądać w przeglądarce z obsługą WebGL (model-viewer)
              </div>
            )}
          </div>
        </EditorModal>
      )}
    </div>
  )
}
