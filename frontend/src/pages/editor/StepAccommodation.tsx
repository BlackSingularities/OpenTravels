import { useState, useEffect, useCallback, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Bed, Building2, CalendarDays, X } from 'lucide-react'
import { travelsApi } from '../../api/travels'
import { editorApi } from '../../api/editor'
import { parseCoordInput } from '../../config/constants'
import { confirm } from '../../components/ui/confirm'
import { queryKeys } from '../../config/queryKeys'
import type { Accommodation } from '../../types'
import LocationPicker from '../../components/ui/LocationPicker'
import EditorModal from '../../components/ui/EditorModal'
import { imgUrl } from '../../utils/imageUrl'
import { accommodationNights, effectiveCheckIn, effectiveCheckOut } from '../../utils/accommodation'
import { EdAdd, EdBadge, EdDays, EdEmpty, EdLoading, EdRow, EdStep, fmtMoney, fmtShortDate, fmtTime, sumPln, useEdToast } from '../../features/editor-kit/EditorKit'
import FileDropArea from '../../components/ui/FileDropArea'
import BookingFields, { bookingForm, bookingPayload, type BookingForm } from '../../components/forms/BookingFields'
import { t, tn } from '../../i18n'
import { CURRENCIES, MAIN } from '../../config/currency'

interface StepAccommodationProps {
  travelId: string
  initialData?: Array<Record<string, unknown>>
  onDataChange?: () => void
  tripStart?: string
}


const CHECK_IN_TYPES = ['Recepcja', 'Samodzielne', 'Skrytka na klucz', 'Keypad', 'Inne']

const AMENITIES = [
  { key: 'wifi', label: 'WiFi' },
  { key: 'kitchen', label: t('Kuchnia') },
  { key: 'airConditioning', label: t('Klimatyzacja') },
  { key: 'washingMachine', label: t('Pralka') },
  { key: 'elevator', label: t('Winda') },
  { key: 'balcony', label: t('Balkon') },
]

interface AccForm {
  name: string
  city: string
  address: string
  timezone: string
  coordinates: string
  checkIn: string
  checkOut: string
  actualCheckIn: string
  actualCheckOut: string
  price: string
  booking: BookingForm
  currency: string
  beds: string
  floor: string
  checkInType: string
  provider: string
  offerlink: string
  wifi: boolean
  kitchen: boolean
  airConditioning: boolean
  washingMachine: boolean
  elevator: boolean
  balcony: boolean
  photos: string[]
}

const emptyForm = (): AccForm => ({
  name: '',
  city: '',
  address: '',
  timezone: '',
  coordinates: '',
  checkIn: '',
  checkOut: '',
  actualCheckIn: '',
  actualCheckOut: '',
  price: '',
  booking: bookingForm(),
  currency: 'EUR',
  beds: '',
  floor: '',
  checkInType: 'Recepcja',
  provider: '',
  offerlink: '',
  wifi: false,
  kitchen: false,
  airConditioning: false,
  washingMachine: false,
  elevator: false,
  balcony: false,
  photos: [],
})

function toDatetimeLocal(value?: string): string {
  if (!value) return ''
  if (value.includes('T')) return value.slice(0, 16)  // already datetime
  return `${value}T14:00`  // date-only → default 14:00 for check-in
}

export default function StepAccommodation({ travelId, onDataChange, tripStart }: StepAccommodationProps) {
  const toast = useEdToast()
  const queryClient = useQueryClient()
  const [items, setItems] = useState<(Accommodation & { _id?: string; id?: string })[]>([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [editName, setEditName] = useState<string>('')
  const [form, setForm] = useState<AccForm>(emptyForm())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [photoUploading, setPhotoUploading] = useState(false)
  const photoInputRef = useRef<HTMLInputElement>(null)

  const loadItems = useCallback(async () => {
    try {
      const data = await travelsApi.accommodations(travelId)
      setItems(Array.isArray(data) ? data : data.items ?? [])
    } catch {
      // silently fail — items stay empty
    } finally {
      setLoading(false)
    }
  }, [travelId])

  useEffect(() => { loadItems() }, [loadItems])

  const flashSaved = () => toast.show(t('Zapisano'))

  const openAdd = () => {
    setEditId(null)
    setEditName('')
    setForm(emptyForm())
    setShowModal(true)
    setError(null)
  }

  const openEdit = (item: Accommodation & { _id?: string; id?: string }) => {
    setEditId(item._id ?? item.id ?? null)
    setEditName(item.name ?? '')
    setForm({
      name: item.name ?? '',
      city: item.city ?? '',
      address: item.address ?? '',
      timezone: item.timezone ?? '',
      coordinates: Array.isArray(item.coordinates) ? item.coordinates.join(',') : (item.coordinates ?? ''),
      checkIn: toDatetimeLocal(item.checkIn),
      checkOut: toDatetimeLocal(item.checkOut),
      actualCheckIn: toDatetimeLocal(item.actualCheckIn),
      actualCheckOut: toDatetimeLocal(item.actualCheckOut),
      price: item.price != null ? String(item.price) : '',
      currency: item.currency ?? 'EUR',
      booking: bookingForm(item),
      beds: item.beds != null ? String(item.beds) : '',
      floor: item.floor != null ? String(item.floor) : '',
      checkInType: item.checkInType ?? 'Recepcja',
      provider: item.provider ?? item.usługodawca ?? '',
      offerlink: item.offerlink ?? '',
      wifi: item.wifi ?? false,
      kitchen: item.kitchen ?? false,
      airConditioning: item.airConditioning ?? false,
      washingMachine: item.washingMachine ?? false,
      elevator: item.elevator ?? false,
      balcony: item.balcony ?? false,
      photos: item.photos ?? [],
    })
    setShowModal(true)
    setError(null)
  }

  const handleCancel = () => {
    setShowModal(false)
    setEditId(null)
    setEditName('')
    setForm(emptyForm())
    setError(null)
  }

  const setField = <K extends keyof AccForm>(key: K, value: AccForm[K]) => {
    setForm(prev => ({ ...prev, [key]: value }))
  }

  const handlePhotoUpload = async (files: FileList | File[] | null) => {
    const list = Array.from(files ?? [])
    if (!list.length) return
    setPhotoUploading(true)
    setError(null)
    let failed = 0
    // One at a time and appended as each finishes, so the photos keep the
    // order they were picked in and a failure doesn't drop the others.
    for (const file of list) {
      try {
        const result = await editorApi.uploadImage(travelId, file, 'accommodation')
        setForm(prev => ({ ...prev, photos: [...prev.photos, result.url] }))
      } catch {
        failed += 1
      }
    }
    if (failed) setError(failed === list.length && list.length === 1
      ? t('Błąd podczas uploadu zdjęcia noclegu.')
      : t('Nie udało się wgrać {failed} z {list} zdjęć noclegu.', { failed, list: list.length }))
    setPhotoUploading(false)
    if (photoInputRef.current) photoInputRef.current.value = ''
  }

  const removePhoto = (url: string) => {
    setForm(prev => ({ ...prev, photos: prev.photos.filter(p => p !== url) }))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.name.trim() || !form.city.trim()) {
      setError(t('Nazwa obiektu i miasto są wymagane.'))
      return
    }
    setSaving(true)
    setError(null)
    const payload: Record<string, unknown> = {
      name: form.name.trim(),
      city: form.city.trim(),
      address: form.address,
      coordinates: parseCoordInput(form.coordinates),
      checkIn: form.checkIn,
      checkOut: form.checkOut,
      actualCheckIn: form.actualCheckIn,
      actualCheckOut: form.actualCheckOut,
      price: form.price ? parseFloat(form.price) : 0,
      currency: form.currency,
      ...bookingPayload(form.booking),
      beds: form.beds ? parseInt(form.beds) : undefined,
      floor: form.floor !== '' ? parseInt(form.floor) : undefined,
      checkInType: form.checkInType,
      provider: form.provider,
      offerlink: form.offerlink,
      wifi: form.wifi,
      kitchen: form.kitchen,
      airConditioning: form.airConditioning,
      washingMachine: form.washingMachine,
      elevator: form.elevator,
      balcony: form.balcony,
      photos: form.photos,
    }
    try {
      if (editId) {
        await editorApi.updateAccommodation(travelId, editId, payload)
      } else {
        await editorApi.createAccommodation(travelId, payload)
      }
      await loadItems()
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.accommodations(travelId) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.timeline(travelId) })
      void queryClient.invalidateQueries({ queryKey: ['accommodations'] })
      setShowModal(false)
      setEditId(null)
      setEditName('')
      flashSaved()
      onDataChange?.()
    } catch {
      setError(t('Błąd podczas zapisu noclegu.'))
    } finally {
      setSaving(false)
    }
  }

  const handleDuplicate = async (item: Accommodation & { _id?: string }) => {
    try {
      const { _id, id, ...rest } = item as any
      await editorApi.createAccommodation(travelId, { ...rest, name: `${rest.name} (kopia)`, checkIn: '', checkOut: '', actualCheckIn: '', actualCheckOut: '', ...bookingPayload(bookingForm()) })
      await loadItems()
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.accommodations(travelId) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.timeline(travelId) })
      flashSaved()
      onDataChange?.()
    } catch {
      toast.show(t('Nie udało się zduplikować noclegu.'), 'bad')
    }
  }

  const handleDelete = async (id: string) => {
    if (!(await confirm(t('Usunąć ten nocleg?')))) return
    try {
      await editorApi.deleteAccommodation(travelId, id)
      await loadItems()
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.accommodations(travelId) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.timeline(travelId) })
      void queryClient.invalidateQueries({ queryKey: ['accommodations'] })
      onDataChange?.()
    } catch {
      toast.show(t('Nie udało się usunąć noclegu.'), 'bad')
    }
  }

  const nights = items.reduce((n, it) => n + accommodationNights(it), 0)
  const costPln = sumPln(items, it => it.pricePln ?? (it.currency === MAIN ? Number(it.price) : null))

  return (
    <EdStep title={t('Noclegi')}
      lead={t('Gdzie spaliście, od kiedy do kiedy i za ile. Jeśli zameldowanie wyszło inaczej niż w rezerwacji, wpisz rzeczywiste godziny — liczba nocy i oś czasu wezmą je pod uwagę.')}
      figures={items.length ? [
        { label: t('Noclegi'), value: items.length },
        { label: t('Nocy'), value: nights || '—' },
        { label: t('Koszt'), value: costPln != null ? fmtMoney(Math.round(costPln)) : '—' },
        { label: t('Średnio za noc'), value: costPln != null && nights ? fmtMoney(Math.round(costPln / nights)) : '—' },
      ] : undefined}
      actions={<EdAdd label={t('Dodaj nocleg')} onAdd={openAdd} />}>
      {toast.node}
      {loading ? <EdLoading /> : items.length === 0 ? (
        <EdEmpty icon={<Bed size={22} />} title={t('Nie ma jeszcze żadnego noclegu')}
          text={t('Dodaj hotel, apartament albo kemping. Adres i współrzędne wyszukasz w formularzu, zdjęcia dołączysz od razu.')}
          action={<EdAdd label={t('Dodaj pierwszy nocleg')} onAdd={openAdd} />} />
      ) : (
        <EdDays items={items} dateOf={it => effectiveCheckIn(it)} tripStart={tripStart} render={item => {
          const n = accommodationNights(item)
          const actual = !!(item.actualCheckIn || item.actualCheckOut)
          const cin = effectiveCheckIn(item), cout = effectiveCheckOut(item)
          return <EdRow key={item._id ?? item.id ?? `${item.name}-${effectiveCheckIn(item)}`} tone="stay"
            media={item.photos?.[0] ? <img src={imgUrl(item.photos[0])} alt="" loading="lazy" /> : undefined}
            icon={<Building2 size={20} />}
            time={fmtTime(cin)}
            title={item.name || t('Bez nazwy')}
            meta={[
              [item.city, item.country].filter(Boolean).join(', '),
              cin && cout ? <><CalendarDays size={12} />{fmtShortDate(cin)} – {fmtShortDate(cout)}{fmtTime(cout) ? t(', wyjazd {cout}', { cout: fmtTime(cout) }) : ''}</> : t('Brak dat'),
              item.provider,
            ]}
            badges={<>
              {n > 0 && <EdBadge>{n} {tn(n, 'noc', 'noce', 'nocy')}</EdBadge>}
              {actual && <EdBadge tone="info" title={t('Wpisane rzeczywiste zameldowanie lub wymeldowanie')}>{t('rzeczywiste')}</EdBadge>}
            </>}
            price={item.price ? fmtMoney(Number(item.price), item.currency || MAIN) : undefined}
            priceNote={item.price && n > 1 ? `${fmtMoney(Math.round(Number(item.price) / n), item.currency || MAIN)} / noc` : undefined}
            onOpen={() => openEdit(item)}
            onDuplicate={() => void handleDuplicate(item)}
            onDelete={(item._id ?? item.id) ? () => void handleDelete((item._id ?? item.id)!) : undefined} />
        }} />
      )}

      {showModal && (
        <EditorModal
          title={editId ? t('Edytuj: {editName}', { editName }) : t('Nowy nocleg')}
          subtitle={form.city || undefined}
          icon={<Building2 size={22} />}
          onClose={handleCancel}
          onSubmit={handleSubmit}
          saving={saving}
          error={error}
        >
          <div className="editor-modal-section-label">{t('Podstawowe dane')}</div>
          <div className="form-row">
            <div className="field">
              <label>{t('Nazwa obiektu *')}</label>
              <input type="text" value={form.name} onChange={e => setField('name', e.target.value)} placeholder={t('np. Hotel Ibis')} required />
            </div>
            <div className="field">
              <label>{t('Miasto *')}</label>
              <input type="text" value={form.city} onChange={e => setField('city', e.target.value)} placeholder={t('np. Oslo')} required />
            </div>
          </div>

          <LocationPicker
            label={t('Lokalizacja noclegu')}
            coordinates={form.coordinates}
            address={form.address}
            onChange={(coords, addr) => {
              setField('coordinates', coords)
              if (addr) setField('address', addr)
            }}
          />

          <div className="editor-modal-section-label">{t('Pobyt')}</div>
          <div className="form-row">
            <div className="field">
              <label>{t('Data i godz. zameldowania (rezerwacja)')}</label>
              <input type="datetime-local" value={form.checkIn} onChange={e => setField('checkIn', e.target.value)} />
            </div>
            <div className="field">
              <label>{t('Data i godz. wymeldowania (rezerwacja)')}</label>
              <input type="datetime-local" value={form.checkOut} onChange={e => setField('checkOut', e.target.value)} />
            </div>
          </div>

          <div className="form-row">
            <div className="field">
              <label>{t('Rzeczywiste zameldowanie')}</label>
              <input type="datetime-local" value={form.actualCheckIn} onChange={e => setField('actualCheckIn', e.target.value)} />
              <small style={{ color: 'var(--text-muted)', display: 'block', marginTop: 4 }}>
                {t('Uzupełnij tylko, jeśli inne niż rezerwacja — wtedy to ono liczy się w aplikacji (np. w osi czasu).')}
              </small>
            </div>
            <div className="field">
              <label>{t('Rzeczywiste wymeldowanie')}</label>
              <input type="datetime-local" value={form.actualCheckOut} onChange={e => setField('actualCheckOut', e.target.value)} />
              <small style={{ color: 'var(--text-muted)', display: 'block', marginTop: 4 }}>
                {t('Uzupełnij tylko, jeśli inne niż rezerwacja.')}
              </small>
            </div>
          </div>

          <div className="form-row three">
            <div className="field">
              <label>{t('Cena')}</label>
              <input type="number" min="0" step="0.01" value={form.price} onChange={e => setField('price', e.target.value)} placeholder="0.00" />
            </div>
            <div className="field">
              <label>{t('Waluta')}</label>
              <select value={form.currency} onChange={e => setField('currency', e.target.value)}>
                {CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div className="field">
              <label>{t('Typ meldunku')}</label>
              <select value={form.checkInType} onChange={e => setField('checkInType', e.target.value)}>
                {CHECK_IN_TYPES.map(entry => <option key={entry} value={entry}>{t(entry)}</option>)}
              </select>
            </div>
          </div>

          <div className="form-row">
            <div className="field">
              <label>{t('Liczba łóżek')}</label>
              <input type="number" min="0" value={form.beds} onChange={e => setField('beds', e.target.value)} placeholder={t('np. 2')} />
            </div>
            <div className="field">
              <label>{t('Piętro')}</label>
              <input type="number" value={form.floor} onChange={e => setField('floor', e.target.value)} placeholder={t('np. 3')} />
            </div>
          </div>

          <BookingFields value={form.booking} onChange={v => setField('booking', v)} />
          <div className="form-row">
            <div className="field">
              <label>{t('Usługodawca')}</label>
              <input type="text" value={form.provider} onChange={e => setField('provider', e.target.value)} placeholder={t('np. Booking.com, Airbnb')} />
            </div>
            <div className="field">
              <label>{t('Link do oferty')}</label>
              <input type="url" value={form.offerlink} onChange={e => setField('offerlink', e.target.value)} placeholder="https://..." />
            </div>
          </div>

          <div className="field">
            <label>{t('Udogodnienia')}</label>
            <div className="amenities-grid">
              {AMENITIES.map(a => (
                <label key={a.key} className="amenity-check">
                  <input
                    type="checkbox"
                    checked={form[a.key as keyof AccForm] as boolean}
                    onChange={e => setField(a.key as keyof AccForm, e.target.checked as AccForm[keyof AccForm])}
                  />
                  {a.label}
                </label>
              ))}
            </div>
          </div>

          <FileDropArea className="field" accept="image/*" disabled={photoUploading} hint={t('Upuść zdjęcia noclegu')} onFiles={files => void handlePhotoUpload(files)}>
            <label>{t('Zdjęcia noclegu')}</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.5rem' }}>
              {form.photos.map(url => (
                <div key={url} style={{ position: 'relative', display: 'inline-block' }}>
                  <img src={imgUrl(url)} alt="nocleg" style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 6 }} />
                  <button
                    type="button"
                    onClick={() => removePhoto(url)}
                    style={{ position: 'absolute', top: 2, right: 2, width: 18, height: 18, borderRadius: '50%', background: 'var(--color-danger)', color: '#fff', border: 'none', cursor: 'pointer', fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}
                  ><X size={12} /></button>
                </div>
              ))}
            </div>
            <label className="btn-upload">
              {photoUploading ? t('Wgrywanie...') : t('+ Dodaj zdjęcia')}
              <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                multiple
                hidden
                onChange={e => void handlePhotoUpload(e.target.files)}
                disabled={photoUploading}
              />
            </label>
            <small className="file-drop-hint">{t('Możesz wybrać lub przeciągnąć tu jedno albo wiele zdjęć naraz.')}</small>
          </FileDropArea>
        </EditorModal>
      )}
    </EdStep>
  )
}
