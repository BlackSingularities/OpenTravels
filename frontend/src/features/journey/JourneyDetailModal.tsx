import { useEffect, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { visibleFieldsFor, type FieldDef } from '../../config/entityFields'
import { formatDate } from '../../utils/formatters'
import MarkdownText from '../../components/ui/MarkdownText'

/** What the journey hands the modal: a record plus how to present it. */
export interface JourneyDetail {
  /** entityFields section the record belongs to (accommodation, timeline, souvenir). */
  section: 'accommodation' | 'timeline' | 'souvenir'
  data: Record<string, unknown>
  title: string
  subtitle?: string
  icon: ReactNode
  color: string
  cost?: string | null
  images?: string[]
}

// shown in their own blocks or not meant for reading
const SKIP_KINDS = new Set(['photos', 'attachments', 'objectList', 'coordinates', 'markdown', 'textarea'])
const SKIP_KEYS = new Set(['name'])

const getPath = (obj: Record<string, unknown>, path: string): unknown =>
  path.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), obj)

function display(def: FieldDef, v: unknown): string | null {
  if (v == null || v === '' || (Array.isArray(v) && !v.length)) return null
  switch (def.kind) {
    case 'checkbox': return v ? 'Tak' : null
    case 'tags': return Array.isArray(v) ? v.map(t => `#${t}`).join(' ') : String(v)
    case 'date': return formatDate(String(v), 'd MMM yyyy')
    case 'datetime': return String(v).replace('T', ', ').slice(0, 17)
    default: return Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? null : String(v)
  }
}

export function JourneyDetailModal({ detail, travelName, travelId, onClose, onOpenImage }: {
  detail: JourneyDetail
  travelName?: string
  travelId?: string
  onClose: () => void
  onOpenImage?: (src: string) => void
}) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [onClose])

  const defs = visibleFieldsFor(detail.section, detail.data)
  const rows = defs
    .filter(d => !SKIP_KINDS.has(d.kind) && !SKIP_KEYS.has(d.key))
    .map(d => [d.label, display(d, getPath(detail.data, d.key))] as const)
    .filter(([, v]) => v)
  const texts = defs
    .filter(d => d.kind === 'markdown' || d.kind === 'textarea')
    .map(d => [d.label, getPath(detail.data, d.key)] as const)
    .filter(([, v]) => typeof v === 'string' && v.trim()) as Array<readonly [string, string]>

  return (
    <div className="expense-modal active" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="expense-modal-content">
        <div className="expense-modal-header">
          <button className="expense-modal-close" onClick={onClose} title="Zamknij"><X size={15} /></button>
          <div className="expense-modal-icon" style={{ background: `color-mix(in srgb, ${detail.color} 14%, transparent)`, border: `2px solid color-mix(in srgb, ${detail.color} 40%, transparent)`, color: detail.color }}>
            {detail.icon}
          </div>
          <div className="expense-modal-title-section">
            <h3 className="expense-modal-title">{detail.title}</h3>
            {(detail.subtitle || detail.cost) && (
              <div className="expense-modal-amount">{[detail.subtitle, detail.cost].filter(Boolean).join(' · ')}</div>
            )}
          </div>
        </div>

        <div className="expense-modal-body">
          {rows.length > 0 && (
            <div className="expense-modal-section">
              <div className="expense-modal-grid">
                {rows.map(([label, value]) => (
                  <div key={label} className="expense-modal-field">
                    <div className="expense-modal-field-label">{label}</div>
                    <div className="expense-modal-field-value">{value}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {travelName && (
            <div className="expense-modal-section">
              <div className="expense-modal-field">
                <div className="expense-modal-field-label">Podróż</div>
                <div className="expense-modal-field-value">
                  {travelId
                    ? <Link to={`/travel/${travelId}`} style={{ color: 'var(--accent-primary)', textDecoration: 'underline' }} onClick={onClose}>{travelName}</Link>
                    : travelName}
                </div>
              </div>
            </div>
          )}

          {texts.map(([label, text]) => (
            <div key={label} className="expense-modal-section">
              <div className="expense-modal-field-label">{label}</div>
              <div className="expense-modal-description"><MarkdownText text={text} /></div>
            </div>
          ))}

          {(detail.images?.length ?? 0) > 0 && (
            <div className="expense-modal-section jr-modal-images">
              {detail.images!.map(src => (
                <button key={src} type="button" onClick={() => onOpenImage?.(src)}>
                  <img src={src} alt="" loading="lazy" />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
