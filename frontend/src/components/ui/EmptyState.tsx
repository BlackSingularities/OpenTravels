import type { ElementType } from 'react'
import { t } from '../../i18n'

interface EmptyStateProps {
  icon?: ElementType
  title?: string
  description?: string
}

export default function EmptyState({
  icon: Icon,
  title = t('Brak wyników'),
  description = t('Nie znaleziono pasujących elementów.'),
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
