import type { ReactNode } from 'react'
import AppIcon, { type AppIconName } from '../icons/AppIcon'

export interface BarStat {
  icon: AppIconName
  /** Replaces `icon` where the picture comes from another set (means of transport). */
  glyph?: ReactNode
  label: string
  value: ReactNode
}

/** Headline figures: icon and label over the value. Placed by PageBar, in a line or as a grid in its panel. */
export default function BarStats({ stats, label, className }: { stats: BarStat[]; label: string; className?: string }) {
  return (
    <dl className={`bar-stats${className ? ` ${className}` : ''}`} aria-label={label}>
      {stats.map(s => (
        <div key={s.label} className="bar-stat">
          <dt>{s.glyph ?? <AppIcon name={s.icon} size={13} />}{s.label}</dt>
          <dd className="num">{s.value}</dd>
        </div>
      ))}
    </dl>
  )
}
