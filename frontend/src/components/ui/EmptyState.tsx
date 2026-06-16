import { type LucideIcon } from 'lucide-react'

interface EmptyStateProps {
  icon?: LucideIcon
  title?: string
  description?: string
}

export default function EmptyState({
  icon: Icon,
  title = 'Brak wyników',
  description = 'Nie znaleziono pasujących elementów.',
}: EmptyStateProps) {
  return (
    <div className="empty-state-wrap">
      {Icon && (
        <div className="empty-state-icon">
          <Icon size={28} />
        </div>
      )}
      <h3 className="empty-state-title">{title}</h3>
      {description && <p className="empty-state-desc">{description}</p>}
    </div>
  )
}
