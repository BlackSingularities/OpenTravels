import { useState, useCallback, useImperativeHandle } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Car } from '../../../components/icons/vehicleIcons'
import { editorApi } from '../../../api/editor'
import { queryKeys } from '../../../config/queryKeys'
import type { CarTrip } from '../../../types'
import LocationPicker from '../../../components/ui/LocationPicker'
import EditorModal from '../../../components/ui/EditorModal'
import TicketAttachmentsField from '../../../components/ui/TicketAttachmentsField'
import { confirm } from '../../../components/ui/confirm'
import GpxSection from './GpxSection'
import type { KindTabProps } from './kindTab'
import type { GpxStats } from '../../../types'
import BookingFields, { bookingForm, bookingPayload, type BookingForm } from '../../../components/forms/BookingFields'
import { t } from '../../../i18n'
import { CURRENCIES, MAIN } from '../../../config/currency'


interface CarForm {
  from: string; to: string
  date: string; departureTime: string
  arrivalDate: string; arrivalTime: string
  vehicle: string; owner: string; driver: string
  fromCoordinates: string; toCoordinates: string
  distance: string; tripCost: string; tripCurrency: string; fuelCost: string; fuelCurrency: string; notes: string
  booking: BookingForm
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
  distance: '', tripCost: '', tripCurrency: 'EUR', fuelCost: '', fuelCurrency: MAIN, notes: '',
  booking: bookingForm(),
  ticketFiles: [], existingTicketUrls: [],
})

export default function CarTripsTab({ travelId, ref, onToast }: KindTabProps<CarTrip>) {
  const queryClient = useQueryClient()
  const [showModal, setShowModal] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [editLabel, setEditLabel] = useState('')
  const [form, setForm] = useState<CarForm>(emptyCar())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // The list lives in StepTransport (React Query); refreshing it is all a save needs.
  const load = useCallback(() => queryClient.invalidateQueries({ queryKey: queryKeys.travels.transport(travelId) }), [queryClient, travelId])

  const flashSaved = () => onToast?.(t('Zapisano'))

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
      fuelCurrency: item.fuelCurrency ?? MAIN,
      notes: item.notes ?? '',
      booking: bookingForm(item),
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
      setError(t('Skąd i dokąd są wymagane.'))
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
      ...bookingPayload(form.booking),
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
    } catch { setError(t('Błąd podczas zapisu.')) }
    finally { setSaving(false) }
  }

  const handleDuplicate = async (item: CarTrip) => {
    try {
      const { id, gpxUrl, gpxStats, ...rest } = item as any
      await editorApi.createCarTrip(travelId, rest)
      await load()
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.transport(travelId) })
      void queryClient.invalidateQueries({ queryKey: ['transport'] })
      flashSaved()
    } catch {
      onToast?.(t('Błąd podczas duplikowania przejazdu.'), 'bad')
    }
  }

  const handleDelete = async (id: string) => {
    if (!(await confirm(t('Usunąć ten przejazd samochodem?')))) return
    try {
      await editorApi.deleteCarTrip(id)
      await load()
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.transport(travelId) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.timeline(travelId) })
      void queryClient.invalidateQueries({ queryKey: ['transport'] })
    } catch { onToast?.(t('Błąd podczas usuwania.'), 'bad') }
  }


  useImperativeHandle(ref, () => ({ add: openAdd, edit: openEdit, duplicate: handleDuplicate, remove: handleDelete }))

  return (
    <>
      {showModal && (
        <EditorModal
          title={editId ? t('Edytuj: {editLabel}', { editLabel }) : t('Nowy przejazd samochodem')}
          icon={<Car size={22} />}
          maxWidth={720}
          onClose={handleCancel}
          onSubmit={handleSubmit}
          saving={saving}
          error={error}
        >
          <div className="editor-modal-section-label">{t('Trasa')}</div>
          <div className="form-row">
            <div className="field"><label>{t('Skąd *')}</label><input type="text" value={form.from} onChange={e => setF('from', e.target.value)} placeholder={t('np. Oslo')} required /></div>
            <div className="field"><label>{t('Dokąd *')}</label><input type="text" value={form.to} onChange={e => setF('to', e.target.value)} placeholder={t('np. Bergen')} required /></div>
          </div>
          <LocationPicker
            label={t('Lokalizacja startowa')}
            coordinates={form.fromCoordinates}
            onChange={(coords) => setF('fromCoordinates', coords)}
            placeholder={t('np. 59.9139,10.7522')}
          />
          <LocationPicker
            label={t('Lokalizacja docelowa')}
            coordinates={form.toCoordinates}
            onChange={(coords) => setF('toCoordinates', coords)}
            placeholder={t('np. 60.3913,5.3221')}
          />
          <div className="editor-modal-section-label">{t('Pojazd i kierowca')}</div>
          <div className="form-row">
            <div className="field"><label>{t('Model samochodu')}</label><input type="text" value={form.vehicle} onChange={e => setF('vehicle', e.target.value)} placeholder={t('np. VW Golf')} /></div>
            <div className="field"><label>{t('Czyj samochód')}</label><input type="text" value={form.owner} onChange={e => setF('owner', e.target.value)} placeholder={t('np. Adam, Avis')} /></div>
            <div className="field"><label>{t('Kierowca')}</label><input type="text" value={form.driver} onChange={e => setF('driver', e.target.value)} placeholder={t('np. Adam')} /></div>
          </div>
          <div className="editor-modal-section-label">{t('Terminy')}</div>
          <div className="form-row">
            <div className="field"><label>{t('Data wyjazdu')}</label><input type="date" value={form.date} onChange={e => setF('date', e.target.value)} /></div>
            <div className="field"><label>{t('Godz. wyjazdu')}</label><input type="time" value={form.departureTime} onChange={e => setF('departureTime', e.target.value)} /></div>
          </div>
          <div className="form-row">
            <div className="field"><label>{t('Data przyjazdu')}</label><input type="date" value={form.arrivalDate} onChange={e => setF('arrivalDate', e.target.value)} placeholder={t('jeśli inny dzień')} /></div>
            <div className="field"><label>{t('Godz. przyjazdu')}</label><input type="time" value={form.arrivalTime} onChange={e => setF('arrivalTime', e.target.value)} /></div>
          </div>
          <div className="editor-modal-section-label">{t('Dystans i koszty')}</div>
          <div className="form-row">
            <div className="field"><label>{t('Dystans (km)')}</label><input type="number" min="0" step="any" value={form.distance} onChange={e => setF('distance', e.target.value)} placeholder="0" /></div>
          </div>
          <div className="form-row">
            <div className="field"><label>{t('Koszt przejazdu (opcjonalny)')}</label><input type="number" min="0" step="0.01" value={form.tripCost} onChange={e => setF('tripCost', e.target.value)} placeholder="0.00" /></div>
            <div className="field"><label>{t('Waluta')}</label><select value={form.tripCurrency} onChange={e => setF('tripCurrency', e.target.value)}>{CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}</select></div>
          </div>
          <div className="form-row">
            <div className="field"><label>{t('Koszt paliwa (opcjonalny)')}</label><input type="number" min="0" step="0.01" value={form.fuelCost} onChange={e => setF('fuelCost', e.target.value)} placeholder="0.00" /></div>
            <div className="field"><label>{t('Waluta paliwa')}</label><select value={form.fuelCurrency} onChange={e => setF('fuelCurrency', e.target.value)}>{CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}</select></div>
          </div>
          <BookingFields value={form.booking} onChange={v => setF('booking', v)} />
          <div className="editor-modal-section-label">{t('Notatki i dokumenty')}</div>
          <div className="field"><label>{t('Notatki')}</label><textarea value={form.notes} onChange={e => setF('notes', e.target.value)} rows={2} /></div>
          <TicketAttachmentsField
            existingUrls={form.existingTicketUrls}
            files={form.ticketFiles}
            onExistingChange={urls => setF('existingTicketUrls', urls)}
            onFilesChange={files => setF('ticketFiles', files)}
          />
          <GpxSection
            transportType="car_trip"
            itemId={editId}
            currentUrl={form.gpxUrl}
            currentStats={form.gpxStats}
            startCoord={form.fromCoordinates}
            endCoord={form.toCoordinates}
            travelId={travelId}
            date={form.date || undefined}
            title={[form.from, form.to].filter(Boolean).join(' → ') || t('Przejazd')}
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
    </>
  )
}
