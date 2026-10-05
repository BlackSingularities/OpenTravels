import type { ReactNode } from 'react'
import AppIcon, { type AppIconName } from '../icons/AppIcon'

export interface BarStat { icon: AppIconName; label: string; value: ReactNode }

/** A line of headline figures — sits in the app top bar (pages portal it into
 *  `#topbar-slot`) or, where the bar is taken, at the top of the content. */
export default function BarStats({ stats, label, className }: { stats: BarStat[]; label: string; className?: string }) {
  return (
    <dl className={`bar-stats${className ? ` ${className}` : ''}`} aria-label={label}>
      {stats.map(s => (
        <div key={s.label} className="bar-stat">
          <dt><AppIcon name={s.icon} size={13} />{s.label}</dt>
          <dd className="num">{s.value}</dd>
        </div>
      ))}
    </dl>
  )
}
