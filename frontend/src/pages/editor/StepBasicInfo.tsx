import { useState, useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Image as ImageIcon, MapPin, Pencil, Trash2 } from '../../components/icons/symbols'
import { editorApi } from '../../api/editor'
import { EdStep } from '../../features/editor-kit/EditorKit'
import type { OdwiedzoneMiasto, VisitedCity } from '../../types'
import { imgUrl } from '../../utils/imageUrl'
import EditorModal from '../../components/ui/EditorModal'
import TagInput from '../../components/ui/TagInput'
import FileDropArea from '../../components/ui/FileDropArea'
import { t } from '../../i18n'

interface StepBasicInfoProps {
  travelId: string | null
  initialData?: Record<string, unknown>
  onSaved: (travelId: string, data: Record<string, unknown>) => void
}

interface CityForm {
  kraj: string
  miasto: string
  daty: string[]
}

const emptyCityForm = (): CityForm => ({ kraj: '', miasto: '', daty: [] })

export default function StepBasicInfo({ travelId, initialData, onSaved }: StepBasicInfoProps) {
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [countries, setCountries] = useState<string[]>([])
  const [participants, setParticipants] = useState<string[]>([])
  const [coverUrl, setCoverUrl] = useState('')
  const [coverUploading, setCoverUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Odwiedzone miasta
  const [odwiedzoneMiasta, setOdwiedzoneMiasta] = useState<OdwiedzoneMiasto[]>([])
  const [citiesDirty, setCitiesDirty] = useState(false)
  const [showCityForm, setShowCityForm] = useState(false)
  const [editCityIdx, setEditCityIdx] = useState<number | null>(null)
  const [cityForm, setCityForm] = useState<CityForm>(emptyCityForm())

  useEffect(() => {
    if (initialData) {
      setName((initialData.name as string) ?? '')
      setDescription((initialData.description as string) ?? '')
      setStartDate((initialData.startDate as string) ?? '')
      setEndDate((initialData.endDate as string) ?? '')
      setCountries((initialData.countries as string[]) ?? [])
      setParticipants((initialData.participants as string[]) ?? [])
      setCoverUrl((initialData.coverImage as string) ?? '')
      // Prefer canonical visitedCities; fall back to legacy odwiedzone_miasta.
      const canonicalCities = (initialData.visitedCities as VisitedCity[] | undefined)
        ?.map(v => ({ kraj: v.country, miasto: v.city, daty: v.dates ?? [] }))
      setOdwiedzoneMiasta(canonicalCities ?? (initialData.odwiedzone_miasta as OdwiedzoneMiasto[]) ?? [])
      setCitiesDirty(false)
    }
  }, [initialData])

  const handleCoverChange = async (file: File | undefined) => {
    if (!file) return
    if (!travelId) {
      setError(t('Najpierw zapisz podstawowe dane podróży, aby móc dodać okładkę.'))
      return
    }
    setCoverUploading(true)
    setError(null)
    try {
      const result = await editorApi.uploadImage(travelId, file, 'cover')
      setCoverUrl(result.url)
    } catch {
      setError(t('Błąd podczas uploadu okładki.'))
    } finally {
      setCoverUploading(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !startDate || !endDate) {
      setError(t('Wypełnij wymagane pola: nazwa, data rozpoczęcia, data zakończenia.'))
      return
    }
    setSaving(true)
    setError(null)
    const data: Record<string, unknown> = {
      name: name.trim(),
      description,
      startDate,
      endDate,
      countries,
      participants,
      visitedCities: odwiedzoneMiasta.map(m => ({ country: m.kraj, city: m.miasto, dates: m.daty })),
      ...(coverUrl ? { coverImage: coverUrl } : {}),
    }
    try {
      let result: Record<string, unknown>
      if (travelId) {
        result = await editorApi.updateTravel(travelId, data)
      } else {
        result = await editorApi.createTravel(data)
      }
      const savedId = (result.id as string) ?? travelId!
      void queryClient.invalidateQueries({ queryKey: ['travels'] })
      void queryClient.invalidateQueries({ queryKey: ['travel'] })
      setCitiesDirty(false)
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
      onSaved(savedId, { ...data, id: savedId })
    } catch {
      setError(t('Błąd podczas zapisu. Sprawdź połączenie z serwerem.'))
    } finally {
      setSaving(false)
    }
  }

  // City form handlers
  const openAddCity = () => {
    setEditCityIdx(null)
    setCityForm(emptyCityForm())
    setShowCityForm(true)
  }

  const openEditCity = (idx: number) => {
    setEditCityIdx(idx)
    setCityForm({ ...odwiedzoneMiasta[idx] })
    setShowCityForm(true)
  }

  const handleCityCancel = () => {
    setShowCityForm(false)
    setEditCityIdx(null)
    setCityForm(emptyCityForm())
  }

  const handleCitySave = () => {
    if (!cityForm.kraj.trim() || !cityForm.miasto.trim()) return
    if (editCityIdx !== null) {
      setOdwiedzoneMiasta(prev => prev.map((m, i) => i === editCityIdx ? { ...cityForm } : m))
    } else {
      setOdwiedzoneMiasta(prev => [...prev, { ...cityForm }])
    }
    setCitiesDirty(true)
    setShowCityForm(false)
    setEditCityIdx(null)
    setCityForm(emptyCityForm())
  }

  const removeCity = (idx: number) => {
    setOdwiedzoneMiasta(prev => prev.filter((_, i) => i !== idx))
    setCitiesDirty(true)
  }

  return (
    <EdStep title={travelId ? t('Podstawowe informacje') : t('Nowa podróż')}
      lead={travelId ? t('Nazwa, daty, kraje i uczestnicy. Daty wyznaczają dni na osi czasu i w każdym kroku edytora.') : t('Zacznij od nazwy i dat. Po zapisaniu odblokują się noclegi, transport, wydatki, zdjęcia i plan.')}>
      <form className="editor-form" onSubmit={handleSubmit}>
        <div className="field">
          <label>{t('Nazwa podróży *')}</label>
          <input
            type="text"
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder={t('np. Wakacje w Norwegii 2024')}
            required
          />
        </div>

        <div className="field">
          <label>{t('Opis')}</label>
          <textarea
            value={description}
            onChange={e => setDescription(e.target.value)}
            placeholder={t('Krótki opis podróży...')}
            rows={3}
          />
        </div>

        <div className="form-row">
          <div className="field">
            <label>{t('Data rozpoczęcia *')}</label>
            <input
              type="date"
              value={startDate}
              onChange={e => setStartDate(e.target.value)}
              required
            />
          </div>
          <div className="field">
            <label>{t('Data zakończenia *')}</label>
            <input
              type="date"
              value={endDate}
              onChange={e => setEndDate(e.target.value)}
              required
            />
          </div>
        </div>

        <TagInput
          label={t('Kraje')}
          values={countries}
          onChange={setCountries}
          placeholder={t('np. Norwegia, Szwecja...')}
        />

        <TagInput
          label={t('Uczestnicy')}
          values={participants}
          onChange={setParticipants}
          placeholder={t('np. Adam, Kasia...')}
        />

        {/* Odwiedzone miasta */}
        <div className="items-section" style={{ marginTop: '1.5rem' }}>
          <div className="items-header">
            <h3>{t('Odwiedzone miasta (')}{odwiedzoneMiasta.length})</h3>
            <button type="button" className="btn-primary" onClick={openAddCity}>
              {t('+ Dodaj miasto')}
            </button>
          </div>

          {odwiedzoneMiasta.length > 0 && (
            <div className="items-list compact">
              {odwiedzoneMiasta.map((m, idx) => (
                <div
                  key={idx}
                  className="item-row"
                  role="button"
                  tabIndex={0}
                  onClick={() => openEditCity(idx)}
                  onKeyDown={e => { if (e.key === 'Enter') openEditCity(idx) }}
                >
                  <div className="item-row-icon"><MapPin size={15} /></div>
                  <div className="item-row-body">
                    <div className="item-row-title"><span className="item-row-title-text">{m.miasto}, {m.kraj}</span></div>
                    {m.daty.length > 0 && (
                      <div className="item-row-sub">{m.daty.join(', ')}</div>
                    )}
                  </div>
                  <div className="item-row-actions">
                    <button type="button" className="item-row-action" title={t('Edytuj')} onClick={e => { e.stopPropagation(); openEditCity(idx) }}>
                      <Pencil size={14} />
                    </button>
                    <button type="button" className="item-row-action danger" title={t('Usuń')} onClick={e => { e.stopPropagation(); removeCity(idx) }}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <FileDropArea className="field" style={{ marginTop: '1.5rem' }} accept="image/*" multiple={false} disabled={coverUploading} hint={t('Upuść okładkę')} onFiles={files => void handleCoverChange(files[0])}>
          <label>{t('Okładka')}</label>
          <div className="cover-upload">
            {coverUrl ? (
              <img src={imgUrl(coverUrl)} alt={t('okładka')} className="cover-preview" />
            ) : (
              <div className="cover-placeholder"><ImageIcon size={24} /></div>
            )}
            <label className="btn-upload">
              {coverUploading ? t('Wgrywanie...') : t('Wybierz zdjęcie')}
              <input
                type="file"
                accept="image/*"
                hidden
                onChange={e => { void handleCoverChange(e.target.files?.[0]); e.currentTarget.value = '' }}
                disabled={coverUploading}
              />
            </label>
            {coverUrl && (
              <button
                type="button"
                className="btn-danger"
                onClick={() => { editorApi.deleteImage(coverUrl).catch(() => {}); setCoverUrl('') }}
              >
                {t('Usuń')}
              </button>
            )}
          </div>
        </FileDropArea>

        {error && (
          <div style={{ color: 'var(--color-danger)', fontSize: '0.875rem', padding: '0.5rem 0' }}>
            {error}
          </div>
        )}

        {saved && (
          <div style={{ color: 'var(--color-success, #22c55e)', fontSize: '0.875rem', padding: '0.5rem 0' }}>
            {t('Zapisano pomyślnie!')}
          </div>
        )}

        <div className="editor-actions">
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? t('Zapisywanie...') : (travelId ? t('Zapisz zmiany') : t('Utwórz podróż i dalej'))}
            {citiesDirty && !saving && (
              <span style={{ marginLeft: 8, fontSize: '0.7rem', background: '#f59e0b', color: '#fff', borderRadius: 99, padding: '1px 7px', fontWeight: 700 }}>
                {t('niezapisane')}
              </span>
            )}
          </button>
        </div>
      </form>

      {showCityForm && (
        <EditorModal
          title={editCityIdx !== null ? t('Edytuj: {miasto}', { miasto: odwiedzoneMiasta[editCityIdx].miasto }) : t('Nowe miasto')}
          icon={<MapPin size={22} />}
          onClose={handleCityCancel}
          onSubmit={e => { e.preventDefault(); handleCitySave() }}
          saveLabel={t('Zapisz')}
        >
          <div className="form-row">
            <div className="field">
              <label>{t('Kraj *')}</label>
              <input
                type="text"
                value={cityForm.kraj}
                onChange={e => setCityForm(p => ({ ...p, kraj: e.target.value }))}
                placeholder={t('np. Norwegia')}
              />
            </div>
            <div className="field">
              <label>{t('Miasto *')}</label>
              <input
                type="text"
                value={cityForm.miasto}
                onChange={e => setCityForm(p => ({ ...p, miasto: e.target.value }))}
                placeholder={t('np. Oslo')}
              />
            </div>
          </div>

          <TagInput
            label={t('Daty (YYYY-MM-DD)')}
            values={cityForm.daty}
            onChange={daty => setCityForm(p => ({ ...p, daty }))}
            placeholder={t('np. 2024-07-15')}
          />
        </EditorModal>
      )}
    </EdStep>
  )
}
