import { useState, useCallback, useImperativeHandle } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { editorApi } from '../../../api/editor'
import { queryKeys } from '../../../config/queryKeys'
import type { OtherTransport } from '../../../types'
import LocationPicker from '../../../components/ui/LocationPicker'
import EditorModal from '../../../components/ui/EditorModal'
import TicketAttachmentsField from '../../../components/ui/TicketAttachmentsField'
import { confirm } from '../../../components/ui/confirm'
import GpxSection from './GpxSection'
import type { KindTabProps } from './kindTab'
import type { GpxStats } from '../../../types'
import {
  CANONICAL_TRANSPORT_TYPES,
  transportTypeLabel,
} from '../../../config/constants'
import { getTransportIcon } from '../../../utils/transportIcons'
import BookingFields, { bookingForm, bookingPayload, type BookingForm } from '../../../components/forms/BookingFields'
import { t } from '../../../i18n'
import { CURRENCIES, MAIN } from '../../../config/currency'

// Canonical English slugs stored in the DB; Polish labels/icons come from constants.
export const OTHER_TYPES = [...CANONICAL_TRANSPORT_TYPES]

// Split ISO datetime (or bare date/time) into { date, time }
function splitDateTime(val: string | undefined): { date: string; time: string } {
  if (!val) return { date: '', time: '' }
  const isoMatch = val.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/)
  if (isoMatch) return { date: isoMatch[1], time: isoMatch[2] }
  if (/^\d{4}-\d{2}-\d{2}$/.test(val)) return { date: val, time: '' }
  if (/^\d{2}:\d{2}/.test(val)) return { date: '', time: val.slice(0, 5) }
  return { date: '', time: '' }
}

// Combine date + time back to ISO for saving
function joinDateTime(date: string, time: string): string {
  if (date && time) return `${date}T${time}`
  return date || time || ''
}

interface OtherForm {
  type: string; from: string; to: string
  fromCoordinates: string; toCoordinates: string; timezone: string
  departureDate: string; departureTime: string
  arrivalDate: string; arrivalTime: string
  duration: string; distance: string; operator: string; price: string; currency: string; notes: string
  segmentsText: string
  booking: BookingForm
  ticketFiles: File[]
  existingTicketUrls: string[]
  gpxUrl?: string; gpxStats?: GpxStats
}

const emptyOther = (type = 'train'): OtherForm => ({
  type, from: '', to: '',
  fromCoordinates: '', toCoordinates: '', timezone: '',
  departureDate: '', departureTime: '',
  arrivalDate: '', arrivalTime: '',
  duration: '', distance: '', operator: '', price: '', currency: MAIN, notes: '', segmentsText: '',
  booking: bookingForm(),
  ticketFiles: [], existingTicketUrls: [],
})

export default function OtherTransportTab({ travelId, ref, onToast }: KindTabProps<OtherTransport>) {
  const typeFilter = 'train'
  const queryClient = useQueryClient()
  const [showModal, setShowModal] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [editLabel, setEditLabel] = useState('')
  const [form, setForm] = useState<OtherForm>(emptyOther(typeFilter))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // The list lives in StepTransport (React Query); refreshing it is all a save needs.
  const load = useCallback(() => queryClient.invalidateQueries({ queryKey: queryKeys.travels.transport(travelId) }), [queryClient, travelId])

  const flashSaved = () => onToast?.(t('Zapisano'))

  const setF = <K extends keyof OtherForm>(k: K, v: OtherForm[K]) =>
    setForm(p => ({ ...p, [k]: v }))

  const openAddOf = (type?: string) => {
    setEditId(null); setEditLabel(''); setForm(emptyOther(type || typeFilter)); setShowModal(true); setError(null)
  }

  const openEdit = (item: OtherTransport) => {
    setEditId(item.id)
    setEditLabel(`${item.from} → ${item.to}`)
    setForm({
      type: item.type ?? typeFilter, from: item.from ?? '', to: item.to ?? '',
      fromCoordinates: item.fromCoordinates ? item.fromCoordinates.join(',') : '',
      toCoordinates: item.toCoordinates ? item.toCoordinates.join(',') : '',
      timezone: item.timezone ?? '',
      ...(() => { const d = splitDateTime(item.departureTime); return { departureDate: d.date, departureTime: d.time } })(),
      ...(() => { const d = splitDateTime(item.arrivalTime); return { arrivalDate: d.date, arrivalTime: d.time } })(),
      duration: item.duration != null ? String(item.duration) : '',
      distance: item.distance != null ? String(item.distance) : '',
      operator: item.operator ?? '',
      price: item.price != null ? String(item.price) : '',
      currency: item.currency ?? MAIN, notes: item.notes ?? '',
      booking: bookingForm(item),
      segmentsText: Array.isArray((item as any).segments) ? (item as any).segments.map((s: any) => `${s.mode ?? 'other'} | ${s.from ?? ''} | ${s.to ?? ''}`).join('\n') : '',
      ticketFiles: [],
      existingTicketUrls: [...((item as any).ticketFile ?? []), ...((item as any).ticketUrls ?? [])],
      gpxUrl: (item as OtherTransport & { gpxUrl?: string }).gpxUrl,
      gpxStats: (item as OtherTransport & { gpxStats?: GpxStats }).gpxStats,
    })
    setShowModal(true)
    setError(null)
  }

  const handleCancel = () => {
    setShowModal(false)
    setEditId(null)
    setEditLabel('')
    setForm(emptyOther(typeFilter))
    setError(null)
    load()
  }

  const typeIcon = (type: string, size = 18) => {
    const TypeIcon = getTransportIcon(type)
    return <TypeIcon size={size} aria-hidden="true" />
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

    const parseCoords = (s: string): [number, number] | undefined => {
      const parts = s.split(',').map(p => parseFloat(p.trim()))
      if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
        return [parts[0], parts[1]]
      }
      return undefined
    }

    const payload: Record<string, unknown> = {
      type: form.type, from: form.from, to: form.to,
      ...(form.fromCoordinates ? { fromCoordinates: parseCoords(form.fromCoordinates) } : {}),
      ...(form.toCoordinates ? { toCoordinates: parseCoords(form.toCoordinates) } : {}),
      ...(form.timezone ? { timezone: form.timezone } : {}),
      departureTime: joinDateTime(form.departureDate, form.departureTime),
      arrivalTime: joinDateTime(form.arrivalDate, form.arrivalTime),
      duration: form.duration || undefined,
      distance: form.distance ? parseFloat(form.distance) : undefined,
      operator: form.operator,
      price: form.price ? parseFloat(form.price) : 0,
      currency: form.currency, notes: form.notes,
      ...bookingPayload(form.booking),
      segments: form.segmentsText.split(/\r?\n/).map(line => {
        const [mode, from, to] = line.split('|').map(value => value.trim())
        return { mode: mode || 'other', from, to }
      }).filter(segment => segment.from || segment.to),
      ticketUrls,
      ...(form.gpxUrl ? { gpxUrl: form.gpxUrl, gpxStats: form.gpxStats } : {}),
    }
    try {
      if (editId) { await editorApi.updateOtherTransport(editId, payload) }
      else { await editorApi.createOtherTransport(travelId, payload) }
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

  const handleDuplicate = async (item: OtherTransport) => {
    try {
      const { id, gpxUrl, gpxStats, ...rest } = item as any
      await editorApi.createOtherTransport(travelId, rest)
      await load()
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.transport(travelId) })
      void queryClient.invalidateQueries({ queryKey: ['transport'] })
      flashSaved()
    } catch {
      onToast?.(t('Błąd podczas duplikowania transportu.'), 'bad')
    }
  }

  const handleDelete = async (id: string) => {
    if (!(await confirm(t('Usunąć ten transport?')))) return
    try {
      await editorApi.deleteOtherTransport(id)
      await load()
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.transport(travelId) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.travels.timeline(travelId) })
      void queryClient.invalidateQueries({ queryKey: ['transport'] })
    } catch { onToast?.(t('Błąd podczas usuwania.'), 'bad') }
  }



  useImperativeHandle(ref, () => ({ add: openAddOf, edit: openEdit, duplicate: handleDuplicate, remove: handleDelete }))

  return (
    <>
      {showModal && (
        <EditorModal
          title={editId ? t('Edytuj: {editLabel}', { editLabel }) : t('Nowy transport: {type}', { type: transportTypeLabel(form.type) })}
          icon={<span style={{ fontSize: 22 }}>{typeIcon(form.type)}</span>}
          maxWidth={720}
          onClose={handleCancel}
          onSubmit={handleSubmit}
          saving={saving}
          error={error}
        >
          <div className="editor-modal-section-label">{t('Trasa')}</div>
          <div className="form-row">
            <div className="field">
              <label>{t('Typ')}</label>
              <select value={form.type} onChange={e => setF('type', e.target.value)}>
                {OTHER_TYPES.map(entry => <option key={entry} value={entry}>{transportTypeLabel(entry)}</option>)}
              </select>
            </div>
            <div className="field"><label>{t('Operator')}</label><input type="text" value={form.operator} onChange={e => setF('operator', e.target.value)} placeholder={t('np. PKP, Flixbus')} /></div>
          </div>
          <div className="form-row">
            <div className="field"><label>{t('Skąd *')}</label><input type="text" value={form.from} onChange={e => setF('from', e.target.value)} placeholder={t('np. Kraków')} required /></div>
            <div className="field"><label>{t('Dokąd *')}</label><input type="text" value={form.to} onChange={e => setF('to', e.target.value)} placeholder={t('np. Warszawa')} required /></div>
          </div>
          {(form.type === 'mixed' || form.type === 'other') && <div className="field">
            <label>{t('Odcinki trasy niestandardowej')}</label>
            <textarea rows={4} value={form.segmentsText} onChange={e => setF('segmentsText', e.target.value)} placeholder={t('bus | Pętla autobusowa Krowodrza | Dworzec Główny\ntrain | Kraków Główny | Katowice\nwalk | Katowice | Hotel')} />
            <small style={{ color: 'var(--text-muted)' }}>{t('Jeden odcinek w wierszu: środek transportu | skąd | dokąd. Możesz łączyć autobus, kolej, spacer, prom i własne etapy.')}</small>
          </div>}
          <LocationPicker
            label={t('Lokalizacja startowa (lat,lng)')}
            coordinates={form.fromCoordinates}
            onChange={(coords) => setF('fromCoordinates', coords)}
            placeholder="50.0647,19.9450"
          />
          <LocationPicker
            label={t('Lokalizacja docelowa (lat,lng)')}
            coordinates={form.toCoordinates}
            onChange={(coords) => setF('toCoordinates', coords)}
            placeholder="52.2297,21.0122"
          />
          <div className="editor-modal-section-label">{t('Terminy')}</div>
          <div className="form-row">
            <div className="field"><label>{t('Data odjazdu')}</label><input type="date" value={form.departureDate} onChange={e => setF('departureDate', e.target.value)} /></div>
            <div className="field"><label>{t('Godz. odjazdu')}</label><input type="time" value={form.departureTime} onChange={e => setF('departureTime', e.target.value)} /></div>
          </div>
          <div className="form-row">
            <div className="field"><label>{t('Data przyjazdu')}</label><input type="date" value={form.arrivalDate} onChange={e => setF('arrivalDate', e.target.value)} /></div>
            <div className="field"><label>{t('Godz. przyjazdu')}</label><input type="time" value={form.arrivalTime} onChange={e => setF('arrivalTime', e.target.value)} /></div>
          </div>
          <div className="editor-modal-section-label">{t('Cena i dokumenty')}</div>
          <div className="form-row">
            <div className="field"><label>{t('Dystans (km)')}</label><input type="number" min="0" step="any" value={form.distance} onChange={e => setF('distance', e.target.value)} placeholder={t('auto z GPX (bez GPX — wpisz ręcznie)')} /></div>
            <div className="field"><label>{t('Cena')}</label><input type="number" min="0" step="0.01" value={form.price} onChange={e => setF('price', e.target.value)} placeholder="0.00" /></div>
          </div>
          <div className="form-row">
            <div className="field"><label>{t('Waluta')}</label><select value={form.currency} onChange={e => setF('currency', e.target.value)}>{CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}</select></div>
            <div className="field"><label>{t('Notatki')}</label><input type="text" value={form.notes} onChange={e => setF('notes', e.target.value)} /></div>
          </div>
          <BookingFields value={form.booking} onChange={v => setF('booking', v)} />
          <TicketAttachmentsField
            existingUrls={form.existingTicketUrls}
            files={form.ticketFiles}
            onExistingChange={urls => setF('existingTicketUrls', urls)}
            onFilesChange={files => setF('ticketFiles', files)}
          />
          <GpxSection
            transportType="other_transport"
            itemId={editId}
            currentUrl={form.gpxUrl}
            currentStats={form.gpxStats}
            startCoord={form.fromCoordinates}
            endCoord={form.toCoordinates}
            travelId={travelId}
            transportSubtype={form.type}
            date={form.departureDate || undefined}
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
