import { useState, useEffect, useCallback } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { travelsApi } from '../../api/travels'
import { editorApi } from '../../api/editor'
import { parseCoordInput } from '../../config/constants'
import { confirm } from '../../components/ui/confirm'
import { queryKeys } from '../../config/queryKeys'
import type { Photo, TimelineEvent } from '../../types'
import LocationPicker from '../../components/ui/LocationPicker'
import AttachmentsField from '../../components/ui/AttachmentsField'
import EditorModal from '../../components/ui/EditorModal'
import { imgUrl } from '../../utils/imageUrl'
import { getLinkedTransports, type LinkedTransportRef } from '../../utils/linkedTransports'
import { ImagePlus, Link2, X, Check, Pencil, Trash2 } from 'lucide-react'

interface StepTimelineProps {
  travelId: string
}

const CURRENCIES = ['PLN', 'EUR', 'USD', 'GBP', 'NOK', 'SEK', 'DKK', 'CZK', 'CHF', 'HUF', 'RON']
const CATEGORIES = ['Muzeum', 'Restauracja', 'Atrakcja', 'Sport', 'Zakupy', 'Natura', 'Kultura', 'Wycieczka', 'Inne']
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
  linkedTransports: LinkedTransportRef[]
  sharedCost: boolean
  photos: string[]
  attachments: string[]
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
  linkedTransports: [],
  sharedCost: false,
  photos: [],
  attachments: [],
})

interface TransportData {
  flights: any[]
  carTrips: any[]
  other: any[]
}

function transportLabel(type: string, item: any): string {
  if (type === 'flight') {
    const from = item.from?.city || item.from || ''
    const to = item.to?.city || item.to || ''
    const num = item.flightNumber || item.airline || ''
    return `✈ ${num}${num && (from || to) ? ': ' : ''}${from}${from && to ? ' → ' : ''}${to}`
  }
  if (type === 'car_trip') {
    return `🚗 ${item.from || ''} → ${item.to || ''}`
  }
  const typeIcons: Record<string, string> = {
    pociąg: '🚂', autobus: '🚌', prom: '⛴', metro: '🚇',
    tramwaj: '🚊', taksówka: '🚕', inne: '🚐',
  }
  const icon = typeIcons[item.type] || '🚐'
  return `${icon} ${item.from || ''} → ${item.to || ''}`
}

function categoryIcon(cat: string) {
  const map: Record<string, string> = {
    Muzeum: '🏛️', Restauracja: '🍽️', Atrakcja: '🎡', Sport: '🏃',
    Zakupy: '🛍️', Natura: '🌿', Kultura: '🎭', Wycieczka: '🎫', Inne: '📍',
  }
  return map[cat] ?? '📍'
}

export default function StepTimeline({ travelId }: StepTimelineProps) {
  const queryClient = useQueryClient()
  const [items, setItems] = useState<TimelineEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [form, setForm] = useState<ActivityForm>(emptyForm())
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [editNoIdKey, setEditNoIdKey] = useState<{ name: string; date: string } | null>(null)
  const [transports, setTransports] = useState<TransportData | null>(null)
  const [showTransportPicker, setShowTransportPicker] = useState(false)
  const [galleryPhotos, setGalleryPhotos] = useState<Photo[]>([])
  const [photosLoading, setPhotosLoading] = useState(false)
  const [uploadingPhotos, setUploadingPhotos] = useState(false)

  const load = useCallback(async () => {
    try {
      const data: TimelineEvent[] = await travelsApi.timeline(travelId)
      const activities = (Array.isArray(data) ? data : [])
        .filter(e => e.type === 'activity')
        .sort((a, b) => (a.date ?? '') < (b.date ?? '') ? -1 : 1)
      setItems(activities)
    } catch {
      setItems([])
    } finally {
      setLoading(false)
    }
  }, [travelId])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    travelsApi.transport(travelId)
      .then((data: TransportData) => setTransports(data))
      .catch(() => {})
  }, [travelId])

  useEffect(() => {
    setPhotosLoading(true)
    travelsApi.photos(travelId)
      .then((data: Photo[]) => setGalleryPhotos(Array.isArray(data) ? data : []))
      .catch(() => setGalleryPhotos([]))
      .finally(() => setPhotosLoading(false))
  }, [travelId])

  const flashSaved = () => { setSaved(true); setTimeout(() => setSaved(false), 2000) }

  const setF = <K extends keyof ActivityForm>(k: K, v: ActivityForm[K]) =>
    setForm(p => ({ ...p, [k]: v }))

  const openAdd = () => {
    setEditId(null)
    setEditName('')
    setEditNoIdKey(null)
    setForm(emptyForm())
    setShowModal(true)
    setShowTransportPicker(false)
    setError(null)
  }

  const openEdit = (item: TimelineEvent) => {
    setEditId(item.id ?? null)
    setEditNoIdKey(!item.id && item.name && item.date ? { name: item.name, date: item.date } : null)
    setEditName(item.name ?? '')
    setForm({
      date: item.date ?? '',
      time: item.time ?? '',
      name: item.name ?? '',
      description: item.description ?? '',
      location: item.location ?? '',
      address: item.address ?? '',
      coordinates: Array.isArray(item.coordinates) ? item.coordinates.join(',') : (item.coordinates ?? ''),
      category: item.category ?? 'Atrakcja',
      subcategory: item.subcategory ?? '',
      price: item.price != null ? String(item.price) : '',
      currency: item.currency ?? 'PLN',
      paymentMethod: (item as any).paymentMethod ?? 'Karta',
      notes: item.notes ?? '',
      linkedTransports: getLinkedTransports(item),
      sharedCost: item.sharedCost ?? false,
      photos: item.photos ?? [],
      attachments: item.attachments ?? [],
    })
    setShowTransportPicker(getLinkedTransports(item).length > 0)
    setShowModal(true)
    setError(null)
  }

  const handleCancel = () => {
    setShowModal(false)
    setEditId(null)
    setEditName('')
    setEditNoIdKey(null)
    setForm(emptyForm())
    setShowTransportPicker(false)
    setError(null)
  }

  const toggleLinkedTransport = (id: string, type: string, label: string) => {
    setForm(prev => {
      const exists = prev.linkedTransports.some(t => t.id === id)
      const linkedTransports = exists
        ? prev.linkedTransports.filter(t => t.id !== id)
        : [...prev.linkedTransports, { id, type, label }]
      return { ...prev, linkedTransports, sharedCost: linkedTransports.length ? prev.sharedCost : false }
    })
  }

  const photoSrc = (photo: Photo & { url?: string }) =>
    imgUrl(photo.thumbnailPath || photo.imagePath || photo.url)

  const togglePhoto = (photoId: string) => {
    setForm(prev => ({
      ...prev,
      photos: prev.photos.includes(photoId)
        ? prev.photos.filter(id => id !== photoId)
        : [...prev.photos, photoId],
    }))
  }

  const handleUploadPhotos = async (files: FileList | null) => {
    const imageFiles = Array.from(files ?? []).filter(file => file.type.startsWith('image/'))
    if (!imageFiles.length) return
    setUploadingPhotos(true)
    setError(null)
    try {
      const uploaded = await Promise.all(imageFiles.map(file => editorApi.uploadPhoto(travelId, file, {
        date: form.date || undefined,
        location: form.location || undefined,
        description: form.name ? `Zdjęcie aktywności: ${form.name}` : undefined,
        tags: ['aktywność'],
      })))
      const uploadedPhotos = uploaded.filter((photo: Photo | null): photo is Photo => !!photo?.id)
      setGalleryPhotos(prev => [...uploadedPhotos, ...prev])
      setForm(prev => ({
        ...prev,
        photos: [...prev.photos, ...uploadedPhotos.map(photo => photo.id).filter(id => !prev.photos.includes(id))],
      }))
    } catch {
      setError('Błąd podczas uploadu zdjęć.')
    } finally {
      setUploadingPhotos(false)
    }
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
      coordinates: parseCoordInput(form.coordinates),
      category: form.category,
      subcategory: form.subcategory,
      price: form.price ? parseFloat(form.price) : undefined,
      currency: form.currency,
      paymentMethod: form.paymentMethod,
      notes: form.notes,
      // Always send the array so unlinking every transport actually persists, and
      // null out the legacy single-transport fields so the reverse index doesn't
      // resurrect a removed link from stale data.
      linkedTransports: form.linkedTransports,
      sharedCost: form.linkedTransports.length ? form.sharedCost : false,
      linkedTransportId: null,
      linkedTransportType: null,
      linkedTransportLabel: null,
      photos: form.photos,
      attachments: form.attachments,
    }
    try {
      if (editId) {
        await editorApi.updateTimelineEvent(travelId, editId, payload)
      } else if (editNoIdKey) {
        // Legacy item without id — delete original then create with proper id
        await editorApi.deleteTimelineEventByMatch(travelId, editNoIdKey.name, editNoIdKey.date)
        await editorApi.createTimelineEvent(travelId, payload)
      } else {
        await editorApi.createTimelineEvent(travelId, payload)
      }
      await load()
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.timeline(travelId) })
      void queryClient.invalidateQueries({ queryKey: ['places'] })
      setShowModal(false)
      setEditId(null)
      setEditName('')
      setEditNoIdKey(null)
      flashSaved()
    } catch {
      setError('Błąd podczas zapisu aktywności.')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (e: React.MouseEvent, item: TimelineEvent) => {
    e.stopPropagation()
    if (!(await confirm('Usunąć tę aktywność?'))) return
    try {
      if (item.id) {
        await editorApi.deleteTimelineEvent(travelId, item.id)
      } else if (item.name && item.date) {
        await editorApi.deleteTimelineEventByMatch(travelId, item.name, item.date)
      } else {
        setError('Nie można usunąć — brak identyfikatora. Edytuj i zapisz ten wpis, aby nadać mu ID.')
        return
      }
      await load()
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.timeline(travelId) })
      void queryClient.invalidateQueries({ queryKey: ['places'] })
    } catch {
      setError('Błąd podczas usuwania.')
    }
  }

  const hasTransports = transports && (
    transports.flights.length > 0 || transports.carTrips.length > 0 || transports.other.length > 0
  )

  return (
    <div>
      <div className="editor-step-header">
        <h2>Aktywności</h2>
        <p>Miejsca i aktywności odwiedzone podczas podróży</p>
      </div>

      <div className="items-section">
        <div className="items-header">
          <h3>Aktywności ({items.length})</h3>
          <button className="btn-primary" type="button" onClick={openAdd}>
            + Dodaj aktywność
          </button>
        </div>

        {saved && <div className="item-row-saved-toast">Zapisano pomyślnie!</div>}

        {loading ? (
          <div className="empty-state">Ładowanie...</div>
        ) : items.length === 0 ? (
          <div className="empty-state">Brak aktywności. Dodaj atrakcje, restauracje i inne miejsca.</div>
        ) : (
          <div className="items-list compact">
            {items.map((item, idx) => {
              const linked = getLinkedTransports(item)
              return (
                <div
                  key={item.id ?? idx}
                  className="item-row"
                  role="button"
                  tabIndex={0}
                  onClick={() => openEdit(item)}
                  onKeyDown={e => { if (e.key === 'Enter') openEdit(item) }}
                >
                  <div className="item-row-icon">{categoryIcon(item.category ?? '')}</div>
                  <div className="item-row-body">
                    <div className="item-row-title">
                      <span className="item-row-title-text">{item.name}</span>
                      {linked.length > 0 && (
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: 3, fontWeight: 400, flexShrink: 0 }}>
                          <Link2 size={10} />
                          {linked.length === 1 ? (linked[0].label || 'Transport powiązany') : `${linked.length} transporty`}
                          {item.sharedCost && ' · wspólny koszt'}
                        </span>
                      )}
                    </div>
                    <div className="item-row-sub">
                      {item.date}{item.time ? ` o ${item.time}` : ''}
                      {item.category ? ` · ${item.category}` : ''}
                      {item.location ? ` · ${item.location}` : ''}
                      {item.price ? ` · ${item.price} ${item.currency}` : ''}
                    </div>
                  </div>
                  <div className="item-row-actions">
                    <button className="item-row-action" type="button" title="Edytuj" onClick={() => openEdit(item)}>
                      <Pencil size={14} />
                    </button>
                    <button className="item-row-action danger" type="button" title="Usuń" onClick={e => handleDelete(e, item)}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {showModal && (
        <EditorModal
          title={editId || editNoIdKey ? `Edytuj: ${editName}` : 'Nowa aktywność'}
          subtitle={form.category}
          icon={<span style={{ fontSize: 22 }}>{categoryIcon(form.category)}</span>}
          maxWidth={720}
          onClose={handleCancel}
          onSubmit={handleSubmit}
          saving={saving}
          error={error}
        >
          <div className="editor-modal-section-label">Podstawowe dane</div>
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

          <div className="editor-modal-section-label">Lokalizacja</div>
          <LocationPicker
            label="Miejsce"
            coordinates={form.coordinates}
            address={form.location}
            onChange={(coords, addr) => {
              setF('coordinates', coords)
              if (addr) setF('location', addr)
            }}
          />

          <div className="field">
            <label>Adres</label>
            <input type="text" value={form.address} onChange={e => setF('address', e.target.value)} placeholder="Ulica i numer" />
          </div>

          <div className="editor-modal-section-label">Kategoria i cena</div>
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

          <div className="editor-modal-section-label">Notatki i załączniki</div>
          <div className="field">
            <label>Notatki</label>
            <textarea value={form.notes} onChange={e => setF('notes', e.target.value)} placeholder="Dodatkowe uwagi..." rows={2} />
          </div>

          <AttachmentsField
            travelId={travelId}
            value={form.attachments}
            onChange={next => setF('attachments', next)}
            subfolder="timeline"
            label="Załączniki (PDF, bilety, paragony)"
            hint="Dodaj bilety wstępu, potwierdzenia rezerwacji lub paragony do tej atrakcji/wydatku."
          />

          <div className="field">
            <div className="activity-photo-header">
              <label>Zdjęcia z galerii</label>
              <span>{form.photos.length} wybr.</span>
            </div>
            <div className="activity-photo-actions">
              <label className="btn-secondary activity-photo-upload">
                <ImagePlus size={14} />
                {uploadingPhotos ? 'Wgrywanie...' : 'Dodaj zdjęcia'}
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={uploadingPhotos}
                  onChange={e => {
                    void handleUploadPhotos(e.target.files)
                    e.currentTarget.value = ''
                  }}
                />
              </label>
            </div>
            {photosLoading ? (
              <div className="empty-state activity-photo-empty">Ładowanie zdjęć...</div>
            ) : galleryPhotos.length === 0 ? (
              <div className="empty-state activity-photo-empty">Brak zdjęć w galerii tej podróży.</div>
            ) : (
              <div className="activity-photo-grid">
                {galleryPhotos.map(photo => {
                  const selected = form.photos.includes(photo.id)
                  return (
                    <button
                      key={photo.id}
                      type="button"
                      className={`activity-photo-option${selected ? ' selected' : ''}`}
                      onClick={() => togglePhoto(photo.id)}
                      title={photo.description || photo.filename || 'Zdjęcie'}
                    >
                      <img src={photoSrc(photo) ?? ''} alt="" loading="lazy" />
                      <span>{selected ? 'Wybrane' : 'Wybierz'}</span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          {/* Transport linking */}
          {hasTransports && !showTransportPicker && (
            <button
              type="button"
              className="btn-secondary"
              style={{ fontSize: '0.8rem', padding: '4px 12px', alignSelf: 'flex-start' }}
              onClick={() => setShowTransportPicker(true)}
            >
              <Link2 size={13} style={{ marginRight: 5, verticalAlign: 'middle' }} />
              Powiąż z transportem
            </button>
          )}

          {showTransportPicker && (
            <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <label style={{ fontWeight: 600, fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Link2 size={14} /> Powiązane transporty {form.linkedTransports.length > 0 ? `(${form.linkedTransports.length})` : ''}
                </label>
                <button type="button" onClick={() => { setShowTransportPicker(false); setF('linkedTransports', []); setF('sharedCost', false) }}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)' }}>
                  <X size={14} />
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 220, overflowY: 'auto' }}>
                {([
                  ['Loty', transports!.flights, 'flight'],
                  ['Przejazdy autem', transports!.carTrips, 'car_trip'],
                  ['Inny transport', transports!.other, 'other'],
                ] as const).map(([groupLabel, groupItems, type]) => groupItems.length > 0 && (
                  <div key={type}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', margin: '4px 0 2px' }}>
                      {groupLabel}
                    </div>
                    {groupItems.map((t: any) => {
                      const label = transportLabel(type, t)
                      const checked = form.linkedTransports.some(lt => lt.id === t.id)
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => toggleLinkedTransport(t.id, type, label)}
                          style={{
                            display: 'flex', alignItems: 'center', gap: 8, width: '100%',
                            padding: '6px 10px', borderRadius: 6, textAlign: 'left',
                            border: `1px solid ${checked ? 'var(--accent-primary)' : 'var(--border-color)'}`,
                            background: checked ? 'rgba(99,102,241,0.1)' : 'transparent',
                            color: 'var(--text-primary)', fontSize: '0.82rem', cursor: 'pointer',
                          }}
                        >
                          <span style={{
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            width: 16, height: 16, borderRadius: 4, flexShrink: 0,
                            border: `1px solid ${checked ? 'var(--accent-primary)' : 'var(--border-color)'}`,
                            background: checked ? 'var(--accent-primary)' : 'transparent',
                          }}>
                            {checked && <Check size={12} color="white" />}
                          </span>
                          {label}
                        </button>
                      )
                    })}
                  </div>
                ))}
              </div>
              {form.linkedTransports.length > 0 && (
                <div className="field" style={{ marginTop: 8 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 400 }}>
                    <input
                      type="checkbox"
                      checked={form.sharedCost}
                      onChange={e => setF('sharedCost', e.target.checked)}
                    />
                    Koszt wspólny — cena jest już liczona w transporcie (nie dubluj w wydatkach)
                  </label>
                </div>
              )}
            </div>
          )}
        </EditorModal>
      )}
    </div>
  )
}
