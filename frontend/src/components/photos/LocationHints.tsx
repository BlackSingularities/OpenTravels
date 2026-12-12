import { Loader2, MapPin } from '../icons/symbols'
import AppIcon, { type AppIconName } from '../icons/AppIcon'
import type { LocationHint, LocationHintsResponse } from '../../types/locationHints'
import { t } from '../../i18n'

const KIND_ICON: Record<LocationHint['kind'], AppIconName> = {
  recorder: 'recorder',
  flight: 'plane',
  transport: 'train',
  car: 'car',
  stay: 'bed',
  activity: 'attraction',
  purchase: 'store',
  timeline: 'calendar',
  photo: 'camera',
}

export function hintIcon(kind: LocationHint['kind']): AppIconName { return KIND_ICON[kind] ?? 'pin' }

function delta(min: number | null): string {
  if (min == null) return ''
  const a = Math.abs(min)
  if (a < 1) return 'w tej chwili'
  const txt = a < 60 ? `${a} min` : a < 60 * 24 ? `${Math.floor(a / 60)} h ${a % 60 ? `${a % 60} min` : ''}`.trim() : `${Math.round(a / 60 / 24)} d`
  return min < 0 ? t('{txt} wcześniej', { txt }) : t('{txt} później', { txt })
}

const hhmm = (s: string | null | undefined) => (s && s.length >= 16 ? s.slice(11, 16) : s ?? '')
const day = (s: string | null | undefined) => (s ? s.slice(0, 10) : '')

interface Props {
  data: LocationHintsResponse | undefined
  loading: boolean
  active: number | null
  onFocus: (index: number) => void
  onApply: (hint: LocationHint) => void
  busy: boolean
}

/** Ranked "where was I then?" list for the selected photos (photo editor, web). */
export default function LocationHints({ data, loading, active, onFocus, onApply, busy }: Props) {
  if (loading) return <div className="loc-hints"><div className="loc-hints-empty"><Loader2 size={14} className="app-spin" /> {t('Szukam, co działo się w tym czasie…')}</div></div>
  if (!data) return null
  const m = data.moment
  return (
    <div className="loc-hints">
      {m ? (
        <div className="loc-hints-moment">
          <div>
            <span className="loc-hints-cap">{t('Czas aparatu (')}{m.cameraZone === 'Europe/Warsaw' ? 'polski' : m.cameraZone})</span>
            <strong>{m.dayOnly ? day(m.camera) : `${day(m.camera)} ${hhmm(m.camera)}`}</strong>
          </div>
          {m.local && m.localZone && m.localZone !== m.cameraZone && !m.dayOnly && (
            <div>
              <span className="loc-hints-cap">{t('Na miejscu (')}{m.localZone})</span>
              <strong>{day(m.local) !== day(m.camera) ? `${day(m.local)} ` : ''}{hhmm(m.local)}</strong>
            </div>
          )}
          {m.spreadMinutes > 1 && <div><span className="loc-hints-cap">{t('Rozrzut zaznaczenia')}</span><strong>{m.spreadMinutes} min</strong></div>}
          {m.dayOnly && <p className="loc-hints-note">{t('Zdjęcia znają tylko dzień (data z folderu) — podpowiedzi dotyczą całego dnia.')}</p>}
        </div>
      ) : (
        <div className="loc-hints-empty">{data.note ?? t('Brak daty zdjęć.')}</div>
      )}

      {m && data.hints.length === 0 && (
        <div className="loc-hints-empty">{t('Nic nie wiadomo o tym czasie — kliknij miejsce na mapie albo wyszukaj je.')}</div>
      )}

      <ol className="loc-hints-list">
        {data.hints.map((h, i) => (
          <li key={`${h.kind}-${h.ref ?? i}-${i}`} className={`loc-hint${active === i ? ' is-active' : ''}`}>
            <button type="button" className="loc-hint-main" onClick={() => onFocus(i)} title={t('Pokaż na mapie')}>
              <span className={`loc-hint-badge k-${h.kind}`}>{i + 1}</span>
              <span className="loc-hint-body">
                <span className="loc-hint-top">
                  <AppIcon name={hintIcon(h.kind)} size={13} />
                  <span className="loc-hint-kind">{h.kindLabel}</span>
                  {h.at && <span className="loc-hint-time">{h.at.length > 10 ? hhmm(h.at) : h.at}{h.span ? ` · ${h.span}` : ''}</span>}
                  {h.deltaMinutes != null && <span className="loc-hint-delta">{delta(h.deltaMinutes)}</span>}
                </span>
                <span className="loc-hint-title">{h.title}{h.count && h.count > 1 ? ` (+${h.count - 1})` : ''}</span>
                {h.detail && <span className="loc-hint-detail">{h.detail}</span>}
              </span>
            </button>
            <button type="button" className="btn-secondary loc-hint-apply" disabled={busy} onClick={() => onApply(h)}>
              <MapPin size={13} /> {t('Ustaw')}
            </button>
          </li>
        ))}
      </ol>
    </div>
  )
}
