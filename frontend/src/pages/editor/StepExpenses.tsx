import { useModule } from '../../hooks/useInstance'
import { useState, useEffect, useCallback, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ImagePlus, Link2, X, Check, Ticket, ShoppingBag, Search, Users, Wallet } from 'lucide-react'
import { travelsApi } from '../../api/travels'
import { editorApi } from '../../api/editor'
import { CURRENCIES, ACTIVITY_CATEGORIES, PURCHASE_CATEGORIES, PAYMENT_METHODS, parseCoordInput, purchaseCategoryLabel } from '../../config/constants'
import { confirm } from '../../components/ui/confirm'
import { queryKeys } from '../../config/queryKeys'
import type { ExpenseItem, Photo } from '../../types'
import LocationPicker from '../../components/ui/LocationPicker'
import AttachmentsField from '../../components/ui/AttachmentsField'
import EditorModal from '../../components/ui/EditorModal'
import TagInput from '../../components/ui/TagInput'
import { imgUrl } from '../../utils/imageUrl'
import MediaImage from '../../components/ui/MediaImage'
import { mediaUrl } from '../../config/env'
import { getLinkedTransports, type LinkedTransportRef } from '../../utils/linkedTransports'
import { isImageFile } from '../../utils/fileType'
import FileDropArea from '../../components/ui/FileDropArea'
import { EdAdd, EdBadge, EdChips, EdDays, EdEmpty, EdLoading, EdRow, EdStep, fmtMoney, sumPln, useEdToast } from '../../features/editor-kit/EditorKit'
import { t, tn } from '../../i18n'
import { MAIN } from '../../config/currency'

interface StepExpensesProps {
  travelId: string
  tripStart?: string
}

type Kind = 'activity' | 'purchase'

interface ExpenseForm {
  kind: Kind
  date: string
  time: string
  name: string
  category: string
  subcategory: string
  description: string
  location: string
  address: string
  country: string
  coordinates: string
  price: string
  currency: string
  paymentMethod: string
  shop: string
  recipient: string
  notes: string
  tags: string[]
  linkedTransports: LinkedTransportRef[]
  sharedCost: boolean
  photos: string[]
  attachments: string[]
  imageFile: File | null
  model3dPath?: string
}

const emptyForm = (kind: Kind): ExpenseForm => ({
  kind,
  date: '',
  time: '',
  name: '',
  category: kind === 'activity' ? 'Atrakcja' : 'Inne',
  subcategory: '',
  description: '',
  location: '',
  address: '',
  country: '',
  coordinates: '',
  price: '',
  currency: MAIN,
  paymentMethod: 'Karta',
  shop: '',
  recipient: '',
  notes: '',
  tags: [],
  linkedTransports: [],
  sharedCost: false,
  photos: [],
  attachments: [],
  imageFile: null,
  model3dPath: undefined,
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
    return `${num}${num && (from || to) ? ': ' : ''}${from}${from && to ? ' → ' : ''}${to}`
  }
  if (type === 'car_trip') {
    return `${item.from || ''} → ${item.to || ''}`
  }
  const typeIcons: Record<string, string> = {
    pociąg: '', autobus: '', prom: '', metro: '',
    tramwaj: '', taksówka: '', inne: '',
  }
  const icon = typeIcons[item.type] || ''
  return `${icon} ${item.from || ''} → ${item.to || ''}`
}

const ACTIVITY_ICONS: Record<string, string> = {
  Muzeum: '', Restauracja: '', Atrakcja: '', Sport: '',
  Natura: '', Kultura: '', Wycieczka: '', Inne: '',
}
const PURCHASE_ICONS: Record<string, string> = {
  Wiza: '', Magnesy: '', Koszulka: '', Brelok: '', Pocztówki: '',
  Alkohol: '', Sztuka: '', Biżuteria: '', Jedzenie: '', Inne: '',
  Figurki: '', Tkaniny: '', Akcesoria: '', Pluszak: '',
}

function itemIcon(kind: Kind, category?: string): string {
  if (kind === 'activity') return ACTIVITY_ICONS[category ?? ''] ?? ''
  return PURCHASE_ICONS[category ?? ''] ?? ''
}

export default function StepExpenses({ travelId, tripStart }: StepExpensesProps) {
  const toast = useEdToast()
  const [q, setQ] = useState('')
  const queryClient = useQueryClient()
  const [items, setItems] = useState<ExpenseItem[]>([])
  const [filter, setFilter] = useState<'all' | Kind>('all')
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [form, setForm] = useState<ExpenseForm>(emptyForm('activity'))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [transports, setTransports] = useState<TransportData | null>(null)
  const [showTransportPicker, setShowTransportPicker] = useState(false)
  const [galleryPhotos, setGalleryPhotos] = useState<Photo[]>([])
  const [photosLoading, setPhotosLoading] = useState(false)
  const [uploadingPhotos, setUploadingPhotos] = useState(false)
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const [model3dUploading, setModel3dUploading] = useState(false)
  const model3dInputRef = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    try {
      const data: ExpenseItem[] = await travelsApi.expenseItems(travelId)
      const sorted = (Array.isArray(data) ? data : []).sort((a, b) => (a.date ?? '') < (b.date ?? '') ? -1 : 1)
      setItems(sorted)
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

  const flashSaved = () => toast.show(t('Zapisano'))

  const setF = <K extends keyof ExpenseForm>(k: K, v: ExpenseForm[K]) =>
    setForm(p => ({ ...p, [k]: v }))

  const setKind = (kind: Kind) => {
    setForm(p => ({ ...emptyForm(kind), date: p.date, time: p.time, name: p.name, price: p.price, currency: p.currency }))
  }

  const openAdd = (kind?: string) => {
    setEditId(null)
    setEditName('')
    setForm(emptyForm(kind === 'purchase' || (!kind && filter === 'purchase') ? 'purchase' : 'activity'))
    setImagePreview(null)
    setShowModal(true)
    setShowTransportPicker(false)
    setError(null)
  }

  const openEdit = (item: ExpenseItem) => {
    setEditId(item.id)
    setEditName(item.name ?? '')
    setForm({
      kind: item.kind,
      date: item.date ?? '',
      time: item.time ?? '',
      name: item.name ?? '',
      category: item.kind === 'purchase'
        ? purchaseCategoryLabel(item.category) || 'Inne'
        : (item.category ?? 'Atrakcja'),
      subcategory: item.subcategory ?? '',
      description: item.description ?? '',
      location: item.location ?? '',
      address: item.address ?? '',
      country: item.country ?? '',
      coordinates: Array.isArray(item.coordinates) ? item.coordinates.join(',') : (item.coordinates ?? ''),
      price: item.price != null ? String(item.price) : '',
      currency: item.currency ?? MAIN,
      paymentMethod: item.paymentMethod ?? 'Karta',
      shop: item.shop ?? '',
      recipient: item.recipient ?? '',
      notes: item.notes ?? '',
      tags: item.tags ?? [],
      linkedTransports: getLinkedTransports(item),
      sharedCost: item.sharedCost ?? false,
      photos: item.photos ?? [],
      attachments: item.attachments ?? [],
      imageFile: null,
      model3dPath: item.model3dPath,
    })
    setImagePreview(item.imagePath ?? null)
    setShowTransportPicker(getLinkedTransports(item).length > 0)
    setShowModal(true)
    setError(null)
  }

  const handleCancel = () => {
    setShowModal(false)
    setEditId(null)
    setEditName('')
    setForm(emptyForm('activity'))
    setShowTransportPicker(false)
    setError(null)
    setImagePreview(null)
  }

  const toggleLinkedTransport = (id: string, type: string, label: string) => {
    setForm(prev => {
      const exists = prev.linkedTransports.some(ride => ride.id === id)
      const linkedTransports = exists
        ? prev.linkedTransports.filter(ride => ride.id !== id)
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

  const canUpload = useModule('photo_upload')
  const handleUploadPhotos = async (files: FileList | File[] | null) => {
    const imageFiles = Array.from(files ?? []).filter(isImageFile)
    if (!imageFiles.length) return
    setUploadingPhotos(true)
    setError(null)
    try {
      const uploaded = await Promise.all(imageFiles.map(file => editorApi.uploadPhoto(travelId, file, {
        date: form.date || undefined,
        location: form.location || undefined,
        description: form.name ? t('Zdjęcie aktywności: {name}', { name: form.name }) : undefined,
        tags: [t('aktywność')],
      })))
      const uploadedPhotos = uploaded.filter((photo: Photo | null): photo is Photo => !!photo?.id)
      setGalleryPhotos(prev => [...uploadedPhotos, ...prev])
      setForm(prev => ({
        ...prev,
        photos: [...prev.photos, ...uploadedPhotos.map(photo => photo.id).filter(id => !prev.photos.includes(id))],
      }))
    } catch {
      setError(t('Błąd podczas uploadu zdjęć.'))
    } finally {
      setUploadingPhotos(false)
    }
  }

  const handleImageChange = (file: File | undefined) => {
    if (!file) return
    setF('imageFile', file)
    const reader = new FileReader()
    reader.onload = ev => setImagePreview(ev.target?.result as string)
    reader.readAsDataURL(file)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.name.trim()) {
      setError(t('Nazwa jest wymagana.'))
      return
    }
    if (form.kind === 'activity' && !form.date) {
      setError(t('Data jest wymagana dla aktywności.'))
      return
    }
    setSaving(true)
    setError(null)

    let imagePath: string | undefined
    if (form.kind === 'purchase' && form.imageFile) {
      try {
        const result = await editorApi.uploadImage(travelId, form.imageFile, 'expenses')
        imagePath = result.url
      } catch {
        setError(t('Błąd podczas uploadu zdjęcia.'))
        setSaving(false)
        return
      }
    }

    const payload: Record<string, unknown> = {
      kind: form.kind,
      date: form.date,
      time: form.time || undefined,
      name: form.name.trim(),
      category: form.category,
      location: form.location || undefined,
      coordinates: parseCoordInput(form.coordinates),
      price: form.price ? parseFloat(form.price) : undefined,
      currency: form.currency,
      notes: form.notes || undefined,
      attachments: form.attachments,
      ...(form.kind === 'activity' ? {
        subcategory: form.subcategory,
        description: form.description,
        address: form.address || undefined,
        paymentMethod: form.paymentMethod,
        linkedTransports: form.linkedTransports,
        sharedCost: form.linkedTransports.length ? form.sharedCost : false,
        photos: form.photos,
      } : {
        country: form.country,
        shop: form.shop,
        recipient: form.recipient,
        tags: form.tags,
        ...(imagePath ? { imagePath } : {}),
      }),
    }

    try {
      if (editId) {
        await editorApi.updateExpenseItem(editId, payload)
      } else {
        await editorApi.createExpenseItem(travelId, payload)
      }
      await load()
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.expenseItems(travelId) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.timeline(travelId) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.expenses(travelId) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.expenseItems.all() })
      setShowModal(false)
      setEditId(null)
      setEditName('')
      flashSaved()
    } catch {
      setError(t('Błąd podczas zapisu.'))
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (item: ExpenseItem) => {
    if (!(await confirm(item.kind === 'activity' ? t('Usunąć tę aktywność?') : t('Usunąć ten zakup?')))) return
    try {
      await editorApi.deleteExpenseItem(item.id)
      await load()
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.expenseItems(travelId) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.timeline(travelId) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.expenses(travelId) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.expenseItems.all() })
    } catch {
      toast.show(t('Nie udało się usunąć pozycji.'), 'bad')
    }
  }

  const hasTransports = transports && (
    transports.flights.length > 0 || transports.carTrips.length > 0 || transports.other.length > 0
  )

  const needle = q.trim().toLocaleLowerCase('pl-PL')
  const visibleItems = items.filter(i => (filter === 'all' || i.kind === filter)
    && (!needle || [i.name, i.category, i.location, i.shop, i.recipient].join(' ').toLocaleLowerCase('pl-PL').includes(needle)))
  const plnOf = (i: ExpenseItem) => i.pricePln ?? (i.currency === MAIN ? Number(i.price) : null)
  const totalPln = sumPln(items, plnOf)
  const actPln = sumPln(items.filter(i => i.kind === 'activity'), plnOf)
  const buyPln = sumPln(items.filter(i => i.kind === 'purchase'), plnOf)
  const nActivity = items.filter(i => i.kind === 'activity').length
  const categories = form.kind === 'activity' ? ACTIVITY_CATEGORIES : PURCHASE_CATEGORIES

  return (
    <EdStep title={t('Aktywności i zakupy')}
      lead={t('Co robiliście i co kupiliście: bilety wstępu, wycieczki, jedzenie, pamiątki. Aktywność może wskazać przejazd, który obejmowała — wtedy jej cena trafia tam jako wspólny koszt.')}
      figures={items.length ? [
        { label: t('Aktywności'), value: nActivity },
        { label: t('Zakupy'), value: items.length - nActivity },
        { label: t('Na aktywności'), value: actPln != null ? fmtMoney(Math.round(actPln)) : '—' },
        { label: t('Na zakupy'), value: buyPln != null ? fmtMoney(Math.round(buyPln)) : '—' },
        { label: t('Razem'), value: totalPln != null ? fmtMoney(Math.round(totalPln)) : '—' },
      ] : undefined}
      actions={<EdAdd label={t('Dodaj')} options={[
        { key: 'activity', label: t('Aktywność'), icon: <Ticket size={16} /> },
        { key: 'purchase', label: t('Zakup'), icon: <ShoppingBag size={16} /> },
      ].filter(o => filter === 'all' || o.key === filter)} onAdd={k => openAdd(k)} />}
      toolbar={items.length > 0 ? <>
        <EdChips value={filter} onChange={setFilter} label={t('Rodzaj')} chips={[
          { key: 'all', label: t('Wszystko'), count: items.length },
          { key: 'activity', label: t('Aktywności'), count: nActivity, icon: <Ticket size={14} /> },
          { key: 'purchase', label: t('Zakupy'), count: items.length - nActivity, icon: <ShoppingBag size={14} /> },
        ]} />
        <label className="ed-search"><Search size={14} /><input value={q} onChange={e => setQ(e.target.value)} placeholder={t('Szukaj nazwy, miejsca, sklepu…')} aria-label={t('Szukaj')} />
          {q && <button type="button" className="icon-btn" onClick={() => setQ('')} aria-label={t('Wyczyść')}><X size={12} /></button>}</label>
      </> : undefined}>
      {toast.node}
      {loading ? <EdLoading /> : items.length === 0 ? (
        <EdEmpty icon={<Wallet size={22} />} title={t('Nie ma jeszcze żadnej aktywności ani zakupu')}
          text={t('Dodaj muzeum, rejs, kolację albo pamiątkę. Do aktywności możesz podpiąć zdjęcia z galerii tej podróży.')}
          action={<EdAdd label={t('Dodaj pierwszą pozycję')} options={[
            { key: 'activity', label: t('Aktywność'), icon: <Ticket size={16} /> },
            { key: 'purchase', label: t('Zakup'), icon: <ShoppingBag size={16} /> },
          ]} onAdd={k => openAdd(k)} />} />
      ) : visibleItems.length === 0 ? (
        <EdEmpty title={t('Nic nie pasuje do filtrów')}
          action={<button type="button" className="btn-secondary" onClick={() => { setQ(''); setFilter('all') }}>{t('Pokaż wszystko')}</button>} />
      ) : (
        <EdDays items={visibleItems} dateOf={i => i.date} tripStart={tripStart} render={item => {
          const linked = item.kind === 'activity' ? getLinkedTransports(item) : []
          const photos = Array.isArray(item.photos) ? item.photos.length : 0
          return <EdRow key={item.id} tone={item.kind}
            media={item.thumbnailPath || item.imagePath ? <MediaImage sources={[item.thumbnailPath, item.imagePath]} alt="" loading="lazy" /> : undefined}
            icon={item.kind === 'activity' ? <Ticket size={20} /> : <ShoppingBag size={20} />}
            time={item.time ?? ''}
            title={item.name || t('Bez nazwy')}
            meta={[
              t(item.kind === 'purchase' ? purchaseCategoryLabel(item.category) : item.category ?? ''),
              item.location,
              item.kind === 'purchase' && item.shop,
              item.kind === 'purchase' && item.recipient ? <><Users size={12} />{t('dla:')} {item.recipient}</> : null,
            ]}
            badges={<>
              {linked.length > 0 && <EdBadge tone="info" title={linked.map(l => l.label).filter(Boolean).join(', ') || t('Powiązany transport')}>
                <Link2 size={11} />{linked.length} {tn(linked.length, 'przejazd', 'przejazdy', 'przejazdów')}{item.sharedCost ? ` ${t('· wspólny koszt')}` : ''}</EdBadge>}
              {photos > 0 && <EdBadge title={t('Podpięte zdjęcia')}><ImagePlus size={11} />{photos}</EdBadge>}
            </>}
            price={item.price ? fmtMoney(Number(item.price), item.currency || MAIN) : undefined}
            priceNote={item.price && item.currency && item.currency !== MAIN && item.pricePln ? `≈ ${fmtMoney(Math.round(item.pricePln))}` : undefined}
            onOpen={() => openEdit(item)}
            onDelete={() => void handleDelete(item)} />
        }} />
      )}

      {showModal && (
        <EditorModal
          title={editId ? t('Edytuj: {editName}', { editName }) : (form.kind === 'activity' ? t('Nowa aktywność') : t('Nowy zakup'))}
          subtitle={form.category}
          icon={<span style={{ fontSize: 22 }}>{itemIcon(form.kind, form.category)}</span>}
          maxWidth={720}
          onClose={handleCancel}
          onSubmit={handleSubmit}
          saving={saving}
          error={error}
        >
          <div className="editor-modal-section-label">{t('Rodzaj')}</div>
          <div className="segmented-control" style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className={form.kind === 'activity' ? 'btn-primary' : 'btn-secondary'}
              style={{ flex: 1 }}
              onClick={() => setKind('activity')}
            >
              {t('Aktywność')}
            </button>
            <button
              type="button"
              className={form.kind === 'purchase' ? 'btn-primary' : 'btn-secondary'}
              style={{ flex: 1 }}
              onClick={() => setKind('purchase')}
            >
              {t('Zakup')}
            </button>
          </div>

          <div className="editor-modal-section-label">{t('Podstawowe dane')}</div>
          <div className="form-row">
            <div className="field">
              <label>{t('Data')}{form.kind === 'activity' ? ' *' : ''}</label>
              <input type="date" value={form.date} onChange={e => setF('date', e.target.value)} required={form.kind === 'activity'} />
            </div>
            <div className="field">
              <label>{t('Godzina')}</label>
              <input type="time" value={form.time} onChange={e => setF('time', e.target.value)} />
            </div>
          </div>

          <div className="field">
            <label>{t('Nazwa *')}</label>
            <input
              type="text" value={form.name} onChange={e => setF('name', e.target.value)}
              placeholder={form.kind === 'activity' ? t('np. Muzeum Narodowe') : t('np. Magnes z Oslofjordem')}
              required
            />
          </div>

          {form.kind === 'activity' && (
            <div className="field">
              <label>{t('Opis')}</label>
              <textarea value={form.description} onChange={e => setF('description', e.target.value)} placeholder={t('Opcjonalny opis...')} rows={2} />
            </div>
          )}

          <div className="editor-modal-section-label">{t('Lokalizacja')}</div>
          <LocationPicker
            label={t('Miejsce')}
            coordinates={form.coordinates}
            address={form.location}
            onChange={(coords, addr) => {
              setF('coordinates', coords)
              if (addr) setF('location', addr)
            }}
          />

          {form.kind === 'activity' ? (
            <div className="field">
              <label>{t('Adres')}</label>
              <input type="text" value={form.address} onChange={e => setF('address', e.target.value)} placeholder={t('Ulica i numer')} />
            </div>
          ) : (
            <div className="field">
              <label>{t('Kraj')}</label>
              <input type="text" value={form.country} onChange={e => setF('country', e.target.value)} placeholder={t('np. Norwegia')} />
            </div>
          )}

          <div className="editor-modal-section-label">{t('Kategoria i cena')}</div>
          <div className="form-row">
            <div className="field">
              <label>{t('Kategoria')}</label>
              <select value={form.category} onChange={e => setF('category', e.target.value)}>
                {categories.map(c => <option key={c} value={c}>{t(c)}</option>)}
              </select>
            </div>
            {form.kind === 'activity' && (
              <div className="field">
                <label>{t('Podkategoria')}</label>
                <input type="text" value={form.subcategory} onChange={e => setF('subcategory', e.target.value)} placeholder={t('np. Sztuka nowoczesna')} />
              </div>
            )}
          </div>

          <div className="form-row three">
            <div className="field">
              <label>{t('Cena')}</label>
              <input type="number" min="0" step="0.01" value={form.price} onChange={e => setF('price', e.target.value)} placeholder="0.00" />
            </div>
            <div className="field">
              <label>{t('Waluta')}</label>
              <select value={form.currency} onChange={e => setF('currency', e.target.value)}>
                {CURRENCIES.map(c => <option key={c} value={c}>{t(c)}</option>)}
              </select>
            </div>
            {form.kind === 'activity' ? (
              <div className="field">
                <label>{t('Płatność')}</label>
                <select value={form.paymentMethod} onChange={e => setF('paymentMethod', e.target.value)}>
                  {PAYMENT_METHODS.map(p => <option key={p} value={p}>{t(p)}</option>)}
                </select>
              </div>
            ) : (
              <div className="field">
                <label>{t('Odbiorca')}</label>
                <input type="text" value={form.recipient} onChange={e => setF('recipient', e.target.value)} placeholder={t('np. dla siebie, mama')} />
              </div>
            )}
          </div>

          {form.kind === 'purchase' && (
            <div className="form-row">
              <div className="field">
                <label>{t('Sklep / Miejsce zakupu')}</label>
                <input type="text" value={form.shop} onChange={e => setF('shop', e.target.value)} placeholder={t('np. Duty Free Oslo')} />
              </div>
            </div>
          )}

          <div className="editor-modal-section-label">{form.kind === 'activity' ? t('Notatki i załączniki') : t('Opis i tagi')}</div>
          {form.kind === 'purchase' && (
            <div className="field">
              <label>{t('Opis')}</label>
              <textarea value={form.description} onChange={e => setF('description', e.target.value)} placeholder={t('Opcjonalny opis...')} rows={2} />
            </div>
          )}
          <div className="field">
            <label>{t('Notatki')}</label>
            <textarea value={form.notes} onChange={e => setF('notes', e.target.value)} placeholder={t('Dodatkowe uwagi...')} rows={2} />
          </div>
          {form.kind === 'purchase' && (
            <TagInput label={t('Tagi')} values={form.tags} onChange={tags => setF('tags', tags)} placeholder={t('np. zakup, prezent, dokument...')} />
          )}

          <AttachmentsField
            travelId={travelId}
            value={form.attachments}
            onChange={next => setF('attachments', next)}
            subfolder={form.kind === 'activity' ? 'timeline' : 'souvenirs'}
            label={t('Załączniki (PDF, bilety, paragony)')}
            hint={t('Dodaj bilety wstępu, paragony lub dokumenty do tej pozycji.')}
          />

          {form.kind === 'activity' ? (
            <FileDropArea className="field" accept="image/*" disabled={uploadingPhotos || !canUpload} hint={t('Upuść zdjęcia aktywności')} onFiles={files => void handleUploadPhotos(files)}>
              <div className="activity-photo-header">
                <label>{t('Zdjęcia z galerii')}</label>
                <span>{form.photos.length} {t('wybr.')}</span>
              </div>
              {canUpload && <div className="activity-photo-actions">
                <label className="btn-secondary activity-photo-upload">
                  <ImagePlus size={14} />
                  {uploadingPhotos ? t('Wgrywanie...') : t('Dodaj zdjęcia')}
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
              </div>}
              {canUpload && <small className="file-drop-hint">{t('Możesz też przeciągnąć tu jedno lub wiele zdjęć — trafią do galerii i zostaną zaznaczone.')}</small>}
              {photosLoading ? (
                <div className="empty-state activity-photo-empty">{t('Ładowanie zdjęć...')}</div>
              ) : galleryPhotos.length === 0 ? (
                <div className="empty-state activity-photo-empty">{t('Brak zdjęć w galerii tej podróży.')}</div>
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
                        title={photo.description || photo.filename || t('Zdjęcie')}
                      >
                        <img src={photoSrc(photo) ?? ''} alt="" loading="lazy" />
                        <span>{selected ? t('Wybrane') : t('Wybierz')}</span>
                      </button>
                    )
                  })}
                </div>
              )}
            </FileDropArea>
          ) : (
            <>
              <FileDropArea className="field" accept="image/*" multiple={false} hint={t('Upuść zdjęcie')} onFiles={files => handleImageChange(files[0])}>
                <label>{t('Zdjęcie')}</label>
                <div className="cover-upload">
                  {imagePreview ? (
                    <MediaImage sources={[imagePreview]} alt={t('podgląd')} className="cover-preview" />
                  ) : (
                    <div className="cover-placeholder"></div>
                  )}
                  <label className="btn-upload">
                    {t('Wybierz zdjęcie')}
                    <input type="file" accept="image/*" hidden onChange={e => { handleImageChange(e.target.files?.[0]); e.currentTarget.value = '' }} />
                  </label>
                  {imagePreview && (
                    <button type="button" className="btn-danger" onClick={() => { setImagePreview(null); setF('imageFile', null) }}>
                      {t('Usuń')}
                    </button>
                  )}
                </div>
              </FileDropArea>

              <div style={{
                borderRadius: 10, border: '1px solid var(--border-color)',
                background: 'var(--bg-secondary)', padding: '0.75rem 1rem',
                display: 'flex', flexDirection: 'column', gap: '0.5rem',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                    {t('Model 3D')}
                  </span>

                  {form.model3dPath && (
                    <>
                      <a href={mediaUrl(form.model3dPath) ?? form.model3dPath} download
                        style={{ fontSize: '0.78rem', color: 'var(--accent-primary)', textDecoration: 'none', padding: '2px 8px', border: '1px solid var(--accent-primary)', borderRadius: 5 }}>
                        {form.model3dPath.split('/').pop()}
                      </a>
                      <button type="button"
                        onClick={async () => {
                          if (!editId) return
                          try { await editorApi.deleteModel3d(editId); setF('model3dPath', undefined) } catch { /* ignore */ }
                        }}
                        style={{ fontSize: '0.75rem', color: '#ef4444', padding: '2px 8px', border: '1px solid #ef4444', borderRadius: 5, background: 'transparent', cursor: 'pointer' }}>
                        {t('Usuń')}
                      </button>
                    </>
                  )}

                  {!editId ? (
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                      {t('Zapisz najpierw, aby dodać model 3D')}
                    </span>
                  ) : (
                    <label style={{ fontSize: '0.8rem', cursor: 'pointer', padding: '2px 10px', borderRadius: 5, border: '1px dashed var(--border-color)', color: 'var(--text-secondary)' }}>
                      {model3dUploading ? t('Wgrywanie...') : form.model3dPath ? t('↺ Zastąp model') : t('+ Dodaj model 3D (.glb/.gltf/.obj)')}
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
                            setError(t('Błąd uploadu modelu 3D.'))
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
                    {t('Format GLB/GLTF można przeglądać w przeglądarce z obsługą WebGL (model-viewer)')}
                  </div>
                )}
              </div>
            </>
          )}

          {form.kind === 'activity' && (
            <>
              {hasTransports && !showTransportPicker && (
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ fontSize: '0.8rem', padding: '4px 12px', alignSelf: 'flex-start' }}
                  onClick={() => setShowTransportPicker(true)}
                >
                  <Link2 size={13} style={{ marginRight: 5, verticalAlign: 'middle' }} />
                  {t('Powiąż z transportem')}
                </button>
              )}

              {showTransportPicker && (
                <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                    <label style={{ fontWeight: 600, fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Link2 size={14} /> {t('Powiązane transporty')} {form.linkedTransports.length > 0 ? `(${form.linkedTransports.length})` : ''}
                    </label>
                    <button type="button" onClick={() => { setShowTransportPicker(false); setF('linkedTransports', []); setF('sharedCost', false) }}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)' }}>
                      <X size={14} />
                    </button>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 220, overflowY: 'auto' }}>
                    {([
                      [t('Loty'), transports?.flights ?? [], 'flight'],
                      [t('Przejazdy autem'), transports?.carTrips ?? [], 'car_trip'],
                      [t('Inny transport'), transports?.other ?? [], 'other'],
                    ] as const).map(([groupLabel, groupItems, type]) => groupItems.length > 0 && (
                      <div key={type}>
                        <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', margin: '4px 0 2px' }}>
                          {groupLabel}
                        </div>
                        {groupItems.map((entry: any) => {
                          const label = transportLabel(type, entry)
                          const checked = form.linkedTransports.some(lt => lt.id === entry.id)
                          return (
                            <button
                              key={entry.id}
                              type="button"
                              onClick={() => toggleLinkedTransport(entry.id, type, label)}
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
                        {t('Koszt wspólny — cena jest już liczona w transporcie (nie dubluj w wydatkach)')}
                      </label>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </EditorModal>
      )}
    </EdStep>
  )
}
