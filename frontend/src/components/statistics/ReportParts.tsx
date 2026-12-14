import type { ReactNode } from 'react'
import AppIcon, { type AppIconName } from '../icons/AppIcon'
import { getCountryCode } from '../../utils/countryUtils'
import { locale } from '../../i18n'

/* Report building blocks shared by the statistics pages: a panel, key
   figures, ranked bars (one hue, value on every row) and record cards. */

const nf = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 })
const cap = (v: string) => v.charAt(0).toUpperCase() + v.slice(1)

/** A report section; without `title` it is a bare panel (no header). */
export function Panel({ icon, title, lead, wide, children }: { icon?: AppIconName; title?: string; lead?: ReactNode; wide?: boolean; children: ReactNode }) {
  return (
    <section className={`st-panel${wide ? ' is-wide' : ''}`}>
      {title && (
        <header className="st-panel-head">
          <h2>{icon && <AppIcon name={icon} size={16} />}{title}</h2>
          {lead && <p>{lead}</p>}
        </header>
      )}
      {children}
    </section>
  )
}

/** A key number laid out like a field of the record modals: icon and label over
 *  the value, an optional line of context and, when the page counts a part of
 *  the trips, its share of the whole (`share` 0–1). */
export function Fig({ value, label, sub, icon, share }: { value: ReactNode; label: string; sub?: ReactNode; icon?: AppIconName; share?: number | null }) {
  // a figure with nothing to say is left out rather than shown as a dash
  if (value === '—' || value === null || value === undefined) return null
  return (
    <div className="expense-modal-field st-fig">
      <span className="expense-modal-field-label">{icon && <AppIcon name={icon} size={12} />}{label}</span>
      <strong className="num">{value}</strong>
      {sub && <span className="st-fig-sub">{sub}</span>}
      {share != null && <Share value={share} />}
    </div>
  )
}

/** A part of the whole: a thin bar and the percentage. */
export function Share({ value, of }: { value: number; of?: ReactNode }) {
  const pct = Math.max(0, Math.min(1, value)) * 100
  return (
    <span className="st-share" title={of ? String(of) : undefined}>
      <span className="st-share-track"><i style={{ width: `${Math.max(pct > 0 ? 2 : 0, pct)}%` }} /></span>
      <span className="st-share-pct num">{pct >= 10 || pct === 0 ? Math.round(pct) : pct.toFixed(1).replace('.', ',')}%</span>
    </span>
  )
}

export function Figs({ children }: { children: ReactNode }) {
  return <div className="expense-modal-grid st-figs">{children}</div>
}

export interface Row { name: ReactNode; value: number; label?: string; sub?: string; key?: string }

/** Ranked horizontal bars — one hue, the value printed on every row, so colour never carries meaning alone. */
export function Ranked({ title, rows, unit = '', limit = 8 }: { title: string; rows: Row[]; unit?: string; limit?: number }) {
  const shown = rows.filter(r => r.value > 0).slice(0, limit)
  if (!shown.length) return null
  const max = Math.max(...shown.map(r => r.value))
  return (
    <div className="st-ranked">
      <h3>{title}</h3>
      <ol>
        {shown.map((r, i) => (
          <li key={r.key ?? i} title={`${typeof r.name === 'string' ? r.name : ''}: ${r.label ?? `${nf.format(r.value)}${unit}`}`}>
            <span className="st-ranked-name">{typeof r.name === 'string' ? cap(r.name) : r.name}</span>
            <span className="st-ranked-track"><i style={{ width: `${Math.max(2, (r.value / max) * 100)}%` }} /></span>
            <span className="st-ranked-value num">{r.label ?? `${nf.format(r.value)}${unit}`}{r.sub && <small>{r.sub}</small>}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}

export function Flag({ country }: { country: string }) {
  const code = getCountryCode(country)
  return code ? <img className="st-flag" src={`https://flagcdn.com/${code}.svg`} alt="" loading="lazy" /> : null
}

export function Record({ icon, label, value, sub }: { icon: AppIconName; label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="st-record">
      <span className="expense-modal-field-label"><AppIcon name={icon} size={12} />{label}</span>
      <strong className="num">{value}</strong>
      {sub && <span className="st-record-sub">{sub}</span>}
    </div>
  )
}
