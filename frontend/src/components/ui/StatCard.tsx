import { type LucideIcon } from 'lucide-react'

interface StatCardProps {
  icon?: LucideIcon
  value: string | number
  label: string
  iconColor?: string
  className?: string
}

export default function StatCard({ icon: Icon, value, label, className }: StatCardProps) {
  return (
    <div className={`stat-card${className ? ' ' + className : ''}`}>
      {Icon && (
        <div className="stat-icon">
          <Icon size={20} strokeWidth={2} />
        </div>
      )}
      <div>
        <div className="stat-value">{value}</div>
        <div className="stat-label">{label}</div>
      </div>
    </div>
  )
}
