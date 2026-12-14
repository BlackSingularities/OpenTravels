import { useMemo, useState } from 'react'
import { Plus, Trash2, Undo2, X } from '../icons/symbols'
import type { FieldDef } from '../../config/entityFields'
import { visibleFieldsFor, transportTypeOptionLabel } from '../../config/entityFields'
import TagInput from '../ui/TagInput'
import AttachmentsField from '../ui/AttachmentsField'
import LocationPicker from '../ui/LocationPicker'
import { imgUrl } from '../../utils/imageUrl'
import { t } from '../../i18n'

type Data = Record<string, unknown>

interface EntityFieldsFormProps {
  section: string
  value: Data
  /** Stored record the change is based on — drives the "AI zmieniło" markers. */
  before?: Data | null
  onChange: (next: Data) => void
  travelId?: string
  /** Section labels are redundant when the form sits inside a titled card. */
  hideGroups?: boolean
}

// ── dot-path helpers ────────────────────────────────────────────────────────

export function valueAtPath(data: Data | null | undefined, path: string): unknown {
  return path.split('.').reduce<unknown>(
    (current, key) => (current && typeof current === 'object' ? (current as Data)[key] : undefined),
    data,
  )
}

export function setAtPath(data: Data, path: string, next: unknown): Data {
  const [head, ...rest] = path.split('.')
  if (!rest.length) return { ...data, [head]: next }
  const child = data[head]
  const childObject = child && typeof child === 'object' && !Array.isArray(child) ? (child as Data) : {}
  return { ...data, [head]: setAtPath(childObject, rest.join('.'), next) }
}

const coordsToInput = (raw: unknown): string => {
  if (Array.isArray(raw)) return raw.join(',')
  return typeof raw === 'string' ? raw : ''
}

const coordsFromInput = (raw: string): [number, number] | undefined => {
  const parts = raw.split(',').map(p => parseFloat(p.trim()))
  return parts.length === 2 && parts.every(n => !isNaN(n)) ? [parts[0], parts[1]] : undefined
}

const asStringList = (raw: unknown): string[] =>
  Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string') : []

/** Loose equality good enough to decide whether to show a "before" badge. */
const sameValue = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

function previewValue(raw: unknown): string {
  if (raw === undefined || raw === null || raw === '') return '—'
  if (typeof raw === 'boolean') return raw ? t('Tak') : t('Nie')
  if (Array.isArray(raw)) return raw.length ? raw.map(v => (typeof v === 'object' ? JSON.stringify(v) : String(v))).join(', ') : '—'
  if (typeof raw === 'object') return JSON.stringify(raw)
  return String(raw)
}

// ── single field ────────────────────────────────────────────────────────────

interface FieldProps {
  def: FieldDef
  root: Data
  value: unknown
  before: unknown
  hasBefore: boolean
  onChange: (next: unknown) => void
  onRevert: () => void
  travelId?: string
}

function EntityField({ def, root, value, before, hasBefore, onChange, onRevert, travelId }: FieldProps) {
  const changed = hasBefore && !sameValue(value, before)
  const text = typeof value === 'string' || typeof value === 'number' ? String(value) : ''

  const control = (() => {
    switch (def.kind) {
      case 'tags':
        return <TagInput label={def.label} values={asStringList(value)} onChange={onChange} placeholder={def.placeholder} />

      case 'attachments':
        return travelId ? (
          <AttachmentsField travelId={travelId} value={asStringList(value)} onChange={onChange} label={def.label} />
        ) : (
          <UrlChips label={def.label} value={asStringList(value)} onChange={onChange} />
        )

      case 'photos':
        return <PhotoChips label={def.label} value={value} onChange={onChange} />

      case 'coordinates':
        return (
          <LocationPicker
            label={def.label}
            coordinates={coordsToInput(value)}
            onChange={coords => onChange(coordsFromInput(coords))}
          />
        )

      case 'checkbox':
        return (
          <label className="field field-checkbox">
            <input type="checkbox" checked={value === true} onChange={e => onChange(e.target.checked)} />
            <span>{def.label}</span>
          </label>
        )

      case 'select':
        return (
          <div className="field">
            <label>{def.label}</label>
            <select value={text} onChange={e => onChange(e.target.value || undefined)}>
              <option value="">—</option>
              {(def.options ?? []).map(option => (
                <option key={option} value={option}>
                  {def.key === 'type' ? transportTypeOptionLabel(option) : t(option)}
                </option>
              ))}
            </select>
          </div>
        )

      case 'textarea':
      case 'markdown':
        return (
          <div className="field">
            <label>{def.label}{def.kind === 'markdown' && <span className="field-hint"> {t('(Markdown)')}</span>}</label>
            <textarea
              rows={def.rows ?? 4}
              value={text}
              placeholder={def.placeholder}
              onChange={e => onChange(e.target.value || undefined)}
            />
          </div>
        )

      case 'number':
        return (
          <div className="field">
            <label>{def.label}</label>
            <input
              type="number"
              value={text}
              placeholder={def.placeholder}
              onChange={e => onChange(e.target.value === '' ? undefined : Number(e.target.value))}
            />
          </div>
        )

      case 'objectList':
        return <ObjectList def={def} root={root} value={value} onChange={onChange} travelId={travelId} />

      case 'json':
        return <JsonField label={def.label} value={value} onChange={onChange} />

      default: {
        const inputType = def.kind === 'date' ? 'date'
          : def.kind === 'time' ? 'time'
          : def.kind === 'datetime' ? 'datetime-local'
          : 'text'
        // datetime-local rejects seconds/offsets that the stored ISO strings carry.
        const inputValue = def.kind === 'datetime' ? text.slice(0, 16) : text
        return (
          <div className="field">
            <label>{def.label}</label>
            <input
              type={inputType}
              value={inputValue}
              placeholder={def.placeholder}
              onChange={e => onChange(e.target.value || undefined)}
            />
          </div>
        )
      }
    }
  })()

  return (
    <div className={`entity-field${changed ? ' entity-field-changed' : ''}`}>
      {control}
      {changed && (
        <div className="entity-field-before">
          <span title={t('Wartość przed zmianą AI')}>{t('było:')} {previewValue(before)}</span>
          <button type="button" onClick={onRevert} title={t('Przywróć poprzednią wartość')}>
            <Undo2 size={12} /> {t('przywróć')}
          </button>
        </div>
      )}
    </div>
  )
}

/** Free-form JSON: kept as typed until it parses, then handed back as a value. */
function JsonField({ label, value, onChange }: { label: string; value: unknown; onChange: (next: unknown) => void }) {
  const [draft, setDraft] = useState(() => JSON.stringify(value ?? null, null, 2))
  const [bad, setBad] = useState(false)
  return (
    <div className="field">
      <label>{label}</label>
      <textarea
        rows={8}
        spellCheck={false}
        style={{ fontFamily: 'var(--font-mono)', fontSize: '0.78rem' }}
        value={draft}
        onChange={e => {
          setDraft(e.target.value)
          try {
            onChange(JSON.parse(e.target.value))
            setBad(false)
          } catch {
            setBad(true)
          }
        }}
      />
      {bad && <span className="field-hint">{t('Niepoprawny JSON, zmiana nie została zapisana')}</span>}
    </div>
  )
}

// ── list helpers ────────────────────────────────────────────────────────────

function UrlChips({ label, value, onChange }: { label: string; value: string[]; onChange: (next: string[]) => void }) {
  if (!value.length) return <div className="field"><label>{label}</label><div className="entity-field-empty">{t('Brak')}</div></div>
  return (
    <div className="field">
      <label>{label}</label>
      <div className="attachment-chips">
        {value.map((url, i) => (
          <span key={`${url}-${i}`} className="attachment-chip">
            <a href={url} target="_blank" rel="noopener noreferrer">{url.split('/').pop()?.split('?')[0]}</a>
            <button type="button" title={t('Usuń')} onClick={() => onChange(value.filter((_, j) => j !== i))}><X size={12} /></button>
          </span>
        ))}
      </div>
    </div>
  )
}

function PhotoChips({ label, value, onChange }: { label: string; value: unknown; onChange: (next: unknown) => void }) {
  const isSingle = typeof value === 'string'
  const list = isSingle ? [value as string] : asStringList(value)
  const remove = (index: number) => onChange(isSingle ? undefined : list.filter((_, i) => i !== index))
  return (
    <div className="field">
      <label>{label}</label>
      {list.length ? (
        <div className="entity-photo-chips">
          {list.map((url, i) => (
            <div className="entity-photo-chip" key={`${url}-${i}`}>
              <img src={imgUrl(url)} alt="" loading="lazy" />
              <button type="button" title={t('Usuń')} onClick={() => remove(i)}><X size={12} /></button>
            </div>
          ))}
        </div>
      ) : (
        <div className="entity-field-empty">{t('Brak — dodaj zdjęcia w zwykłym edytorze lub jako załącznik')}</div>
      )}
    </div>
  )
}

function ObjectList({ def, root, value, onChange, travelId }: {
  def: FieldDef
  root: Data
  value: unknown
  onChange: (next: unknown) => void
  travelId?: string
}) {
  const items = Array.isArray(value) ? (value as Data[]) : []
  const itemFields = (def.itemFields ?? []).filter(f => !f.derived)

  const updateItem = (index: number, next: Data) =>
    onChange(items.map((item, i) => (i === index ? next : item)))

  return (
    <div className="field entity-object-list">
      <label>{def.label}</label>
      {items.map((item, index) => (
        <div className="entity-object-item" key={index}>
          <div className="entity-object-item-head">
            <span>{String(item?.[def.itemTitleKey ?? 'name'] ?? t('Pozycja {index}', { index: index + 1 }))}</span>
            <button type="button" title={t('Usuń pozycję')} onClick={() => onChange(items.filter((_, i) => i !== index))}>
              <Trash2 size={13} />
            </button>
          </div>
          <div className="entity-field-grid">
            {itemFields.map(childDef => (
              <EntityField
                key={childDef.key}
                def={childDef}
                root={root}
                value={valueAtPath(item, childDef.key)}
                before={undefined}
                hasBefore={false}
                onChange={next => updateItem(index, setAtPath(item ?? {}, childDef.key, next))}
                onRevert={() => {}}
                travelId={travelId}
              />
            ))}
          </div>
        </div>
      ))}
      <button type="button" className="btn-secondary entity-object-add" onClick={() => onChange([...items, {}])}>
        <Plus size={13} /> {def.addLabel ?? t('Dodaj pozycję')}
      </button>
    </div>
  )
}

// ── form ────────────────────────────────────────────────────────────────────

/**
 * Renders one entity as a normal editor form, driven by `SECTION_FIELDS`.
 *
 * Used both by the wizard steps and by the AI-draft review screen, so the two
 * always agree on which fields exist and which are server-derived (and thus
 * never shown).
 */
export default function EntityFieldsForm({
  section, value, before, onChange, travelId, hideGroups,
}: EntityFieldsFormProps) {
  const groups = useMemo(() => {
    const fields = visibleFieldsFor(section, value)
    const out: Array<{ name: string; fields: FieldDef[] }> = []
    for (const field of fields) {
      const name = field.group ?? ''
      const last = out[out.length - 1]
      if (last && last.name === name) last.fields.push(field)
      else out.push({ name, fields: [field] })
    }
    return out
  }, [section, value])

  if (!groups.length) {
    return <div className="entity-field-empty">{t('Ta sekcja nie ma pól do edycji.')}</div>
  }

  return (
    <div className="entity-fields-form">
      {groups.map(group => (
        <fieldset className="entity-field-group" key={group.name || 'default'}>
          {!hideGroups && group.name && <legend>{group.name}</legend>}
          <div className="entity-field-grid">
            {group.fields.map(def => (
              <EntityField
                key={def.key}
                def={def}
                root={value}
                value={valueAtPath(value, def.key)}
                before={valueAtPath(before, def.key)}
                hasBefore={!!before}
                onChange={next => onChange(setAtPath(value, def.key, next))}
                onRevert={() => onChange(setAtPath(value, def.key, valueAtPath(before, def.key)))}
                travelId={travelId}
              />
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  )
}
