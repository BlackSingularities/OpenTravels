import { useState, useEffect, useRef, useCallback } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { editorApi } from '../../api/editor'
import type { OdwiedzoneMiasto } from '../../types'
import { imgUrl } from '../../utils/imageUrl'

interface StepBasicInfoProps {
  travelId: string | null
  initialData?: Record<string, unknown>
  onSaved: (travelId: string, data: Record<string, unknown>) => void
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

  const removeTag = (tag: string) => {
    onChange(values.filter(v => v !== tag))
  }

  return (
    <div className="field">
      <label>{label}</label>
      <div
        className="tag-input-container"
        onClick={() => inputRef.current?.focus()}
      >
        {values.map(tag => (
          <span key={tag} className="tag-item">
            {tag}
            <button type="button" onClick={() => removeTag(tag)}>×</button>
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
  const [tags, setTags] = useState<string[]>([])
  const [coverUrl, setCoverUrl] = useState('')
  const [coverUploading, setCoverUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Odwiedzone miasta
  const [odwiedzoneMiasta, setOdwiedzoneMiasta] = useState<OdwiedzoneMiasto[]>([])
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
      setTags((initialData.tags as string[]) ?? [])
      setCoverUrl((initialData.coverImage as string) ?? '')
      setOdwiedzoneMiasta((initialData.odwiedzone_miasta as OdwiedzoneMiasto[]) ?? [])
    }
  }, [initialData])

  const handleCoverChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (!travelId) {
      setError('Najpierw zapisz podstawowe dane podróży, aby móc dodać okładkę.')
      return
    }
    setCoverUploading(true)
    setError(null)
    try {
      const result = await editorApi.uploadImage(travelId, file, 'cover')
      setCoverUrl(result.url)
    } catch {
      setError('Błąd podczas uploadu okładki.')
    } finally {
      setCoverUploading(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !startDate || !endDate) {
      setError('Wypełnij wymagane pola: nazwa, data rozpoczęcia, data zakończenia.')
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
      tags,
      odwiedzone_miasta: odwiedzoneMiasta,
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
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
      onSaved(savedId, { ...data, id: savedId })
    } catch {
      setError('Błąd podczas zapisu. Sprawdź połączenie z serwerem.')
    } finally {
      setSaving(false)
    }
  }

  // Auto-save cities immediately to backend (if travelId already exists)
  const autoSaveCities = useCallback(async (newCities: OdwiedzoneMiasto[]) => {
    if (!travelId) return
    const data: Record<string, unknown> = {
      name: name || '',
      description,
      startDate,
      endDate,
      countries,
      participants,
      tags,
      odwiedzone_miasta: newCities,
      ...(coverUrl ? { coverImage: coverUrl } : {}),
    }
    try {
      await editorApi.updateTravel(travelId, data)
      void queryClient.invalidateQueries({ queryKey: ['travels'] })
      void queryClient.invalidateQueries({ queryKey: ['travel'] })
    } catch {
      // silent – user can still save via main form
    }
  }, [travelId, name, description, startDate, endDate, countries, participants, tags, coverUrl, queryClient])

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

  const handleCitySave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!cityForm.kraj.trim() || !cityForm.miasto.trim()) return
    const newCities = editCityIdx !== null
      ? odwiedzoneMiasta.map((m, i) => i === editCityIdx ? { ...cityForm } : m)
      : [...odwiedzoneMiasta, { ...cityForm }]
    setOdwiedzoneMiasta(newCities)
    setShowCityForm(false)
    setEditCityIdx(null)
    setCityForm(emptyCityForm())
    await autoSaveCities(newCities)
  }

  const removeCity = async (idx: number) => {
    const newCities = odwiedzoneMiasta.filter((_, i) => i !== idx)
    setOdwiedzoneMiasta(newCities)
    await autoSaveCities(newCities)
  }

  return (
    <div>
      <div className="editor-step-header">
        <h2>Podstawowe informacje</h2>
        <p>Nazwa, daty, kraje i uczestnicy podróży</p>
      </div>

      <form className="editor-form" onSubmit={handleSubmit}>
        <div className="field">
          <label>Nazwa podróży *</label>
          <input
            type="text"
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="np. Wakacje w Norwegii 2024"
            required
          />
        </div>

        <div className="field">
          <label>Opis</label>
          <textarea
            value={description}
            onChange={e => setDescription(e.target.value)}
            placeholder="Krótki opis podróży..."
            rows={3}
          />
        </div>

        <div className="form-row">
          <div className="field">
            <label>Data rozpoczęcia *</label>
            <input
              type="date"
              value={startDate}
              onChange={e => setStartDate(e.target.value)}
              required
            />
          </div>
          <div className="field">
            <label>Data zakończenia *</label>
            <input
              type="date"
              value={endDate}
              onChange={e => setEndDate(e.target.value)}
              required
            />
          </div>
        </div>

        <TagInput
          label="Kraje"
          values={countries}
          onChange={setCountries}
          placeholder="np. Norwegia, Szwecja..."
        />

        <TagInput
          label="Uczestnicy"
          values={participants}
          onChange={setParticipants}
          placeholder="np. Adam, Kasia..."
        />

        <TagInput
          label="Tagi"
          values={tags}
          onChange={setTags}
          placeholder="np. góry, fiordy..."
        />

        {/* Odwiedzone miasta */}
        <div className="items-section" style={{ marginTop: '1.5rem' }}>
          <div className="items-header">
            <h3>Odwiedzone miasta ({odwiedzoneMiasta.length})</h3>
            {!showCityForm && (
              <button type="button" className="btn-primary" onClick={openAddCity}>
                + Dodaj miasto
              </button>
            )}
          </div>

          {odwiedzoneMiasta.length > 0 && (
            <div className="items-list">
              {odwiedzoneMiasta.map((m, idx) => (
                <div key={idx} className="item-card">
                  <div className="item-card-icon">🏙️</div>
                  <div className="item-card-body">
                    <div className="item-card-title">{m.miasto}, {m.kraj}</div>
                    {m.daty.length > 0 && (
                      <div className="item-card-sub">{m.daty.join(', ')}</div>
                    )}
                  </div>
                  <div className="item-card-actions">
                    <button type="button" className="btn-icon" onClick={() => openEditCity(idx)}>Edytuj</button>
                    <button type="button" className="btn-danger" onClick={() => removeCity(idx)}>Usuń</button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {showCityForm && (
            <form className="inline-form" onSubmit={handleCitySave}>
              <div className="inline-form-header">
                {editCityIdx !== null
                  ? `Edytujesz: ${odwiedzoneMiasta[editCityIdx].miasto}`
                  : 'Nowe miasto'}
              </div>

              <div className="form-row">
                <div className="field">
                  <label>Kraj *</label>
                  <input
                    type="text"
                    value={cityForm.kraj}
                    onChange={e => setCityForm(p => ({ ...p, kraj: e.target.value }))}
                    placeholder="np. Norwegia"
                    required
                  />
                </div>
                <div className="field">
                  <label>Miasto *</label>
                  <input
                    type="text"
                    value={cityForm.miasto}
                    onChange={e => setCityForm(p => ({ ...p, miasto: e.target.value }))}
                    placeholder="np. Oslo"
                    required
                  />
                </div>
              </div>

              <TagInput
                label="Daty (YYYY-MM-DD)"
                values={cityForm.daty}
                onChange={daty => setCityForm(p => ({ ...p, daty }))}
                placeholder="np. 2024-07-15"
              />

              <div className="editor-actions">
                <button type="submit" className="btn-primary">Zapisz</button>
                <button type="button" className="btn-secondary" onClick={handleCityCancel}>Anuluj</button>
              </div>
            </form>
          )}
        </div>

        <div className="field" style={{ marginTop: '1.5rem' }}>
          <label>Okładka</label>
          <div className="cover-upload">
            {coverUrl ? (
              <img src={imgUrl(coverUrl)} alt="okładka" className="cover-preview" />
            ) : (
              <div className="cover-placeholder">🖼️</div>
            )}
            <label className="btn-upload">
              {coverUploading ? 'Wgrywanie...' : 'Wybierz zdjęcie'}
              <input
                type="file"
                accept="image/*"
                hidden
                onChange={handleCoverChange}
                disabled={coverUploading}
              />
            </label>
            {coverUrl && (
              <button
                type="button"
                className="btn-danger"
                onClick={() => { editorApi.deleteImage(coverUrl).catch(() => {}); setCoverUrl('') }}
              >
                Usuń
              </button>
            )}
          </div>
        </div>

        {error && (
          <div style={{ color: 'var(--color-danger)', fontSize: '0.875rem', padding: '0.5rem 0' }}>
            {error}
          </div>
        )}

        {saved && (
          <div style={{ color: 'var(--color-success, #22c55e)', fontSize: '0.875rem', padding: '0.5rem 0' }}>
            Zapisano pomyślnie!
          </div>
        )}

        <div className="editor-actions">
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? 'Zapisywanie...' : (travelId ? 'Zapisz zmiany' : 'Utwórz podróż i dalej')}
          </button>
        </div>
      </form>
    </div>
  )
}
