import type { ReactNode } from 'react'
import { t } from '../../i18n'

/** One block of the admin console: a heading, an optional aside on the right, the body. */
export default function AdminPanel({ title, aside, children, className, flush }: {
  title: ReactNode
  aside?: ReactNode
  children: ReactNode
  className?: string
  /** Body touches the panel edges (tables, lists with their own padding). */
  flush?: boolean
}) {
  return (
    <section className={`adm-panel${flush ? ` ${t('adm-panel--flush')}` : ''}${className ? ` ${className}` : ''}`}>
      <header className="adm-panel-head">
        <h2>{title}</h2>
        {aside && <div className="adm-panel-aside">{aside}</div>}
      </header>
      <div className="adm-panel-body">{children}</div>
    </section>
  )
}

export function AdminLoading({ label = t('Wczytywanie…') }: { label?: string }) {
  return <p className="adm-loading" role="status">{label}</p>
}

export function AdminEmpty({ children }: { children: ReactNode }) {
  return <p className="adm-empty">{children}</p>
}

/** A thin share-of-whole meter; `tone` is a CSS colour. */
export function Meter({ value, max, tone, label }: { value: number; max: number; tone?: string; label?: string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0
  return (
    <span className="adm-meter" role="meter" aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} aria-label={label}>
      <span style={{ width: `${pct}%`, background: tone }} />
    </span>
  )
}
