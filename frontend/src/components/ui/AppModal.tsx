import { useEffect, type ReactNode } from 'react'
import { X } from '../icons/symbols'
import { t } from '../../i18n'

interface AppModalProps {
  children: ReactNode
  onClose: () => void
  title?: string
  subtitle?: string
  icon?: ReactNode
  actions?: ReactNode
  maxWidth?: number | string
  closeOnEscape?: boolean
  contentClassName?: string
  bodyClassName?: string
}

export default function AppModal({
  children,
  onClose,
  title,
  subtitle,
  icon,
  actions,
  maxWidth = 680,
  closeOnEscape = true,
  contentClassName = '',
  bodyClassName = 'expense-modal-body',
}: AppModalProps) {
  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && closeOnEscape) onClose()
    }
    document.addEventListener('keydown', handler)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', handler)
      document.body.style.overflow = previousOverflow
    }
  }, [closeOnEscape, onClose])

  return (
    <div
      className="expense-modal active app-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title || t('Okno dialogowe')}
      onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}
    >
      <div className={`expense-modal-content app-modal-content ${contentClassName}`} style={{ maxWidth }}>
        {(title || subtitle || icon) && (
          <div className="expense-modal-header app-modal-header">
            <button className="expense-modal-close" onClick={onClose} title={t('Zamknij')} type="button" aria-label={t('Zamknij')}>
              <X size={16} />
            </button>
            {icon && <div className="expense-modal-icon app-modal-icon">{icon}</div>}
            <div className="expense-modal-title-section">
              {title && <h3 className="expense-modal-title">{title}</h3>}
              {subtitle && <p className="app-modal-subtitle">{subtitle}</p>}
            </div>
          </div>
        )}
        <div className={bodyClassName}>{children}</div>
        {actions && <div className="app-modal-actions">{actions}</div>}
      </div>
    </div>
  )
}
