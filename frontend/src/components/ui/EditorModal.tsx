import { useEffect, type FormEvent, type ReactNode } from 'react'
import { X } from '../icons/symbols'
import { t } from '../../i18n'

interface EditorModalProps {
  title: string
  subtitle?: string
  icon?: ReactNode
  iconColor?: string
  onClose: () => void
  onSubmit: (e: FormEvent) => void
  saving?: boolean
  saveLabel?: string
  error?: string | null
  children: ReactNode
  maxWidth?: number | string
  closeOnEscape?: boolean
  /** More buttons between Anuluj and the main save (e.g. save and go on). */
  extraActions?: ReactNode
}

/**
 * Add/edit form shell for the travel editor. Reuses the same `expense-modal*`
 * CSS as AppModal/TransportModal (already themed), but adds a sticky footer
 * with Save/Cancel so long forms (GPX, tickets, amenities...) don't hide the
 * save button below the fold — only the body scrolls.
 *
 * Deliberately does NOT close on backdrop click, and closeOnEscape defaults
 * to off: a stray click outside or Escape press must never silently discard
 * an in-progress edit. Only the explicit × / Anuluj / Zapisz buttons close it.
 */
export default function EditorModal({
  title,
  subtitle,
  icon,
  iconColor,
  onClose,
  onSubmit,
  saving = false,
  saveLabel = t('Zapisz'),
  error,
  children,
  maxWidth = 640,
  closeOnEscape = false,
  extraActions,
}: EditorModalProps) {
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
      className="expense-modal active editor-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <form
        className="expense-modal-content editor-modal-content"
        style={{ maxWidth }}
        onSubmit={onSubmit}
      >
        <div className="expense-modal-header editor-modal-header">
          <button type="button" className="expense-modal-close" onClick={onClose} title={t('Zamknij')} aria-label={t('Zamknij')}>
            <X size={16} />
          </button>
          {icon && (
            <div
              className="expense-modal-icon editor-modal-icon"
              style={iconColor ? { color: iconColor } : undefined}
            >
              {icon}
            </div>
          )}
          <div className="expense-modal-title-section">
            <h3 className="expense-modal-title editor-modal-title">{title}</h3>
            {subtitle && <p className="editor-modal-subtitle">{subtitle}</p>}
          </div>
        </div>

        <div className="editor-modal-body">
          {children}
        </div>

        <div className="editor-modal-footer">
          {error && <div className="editor-modal-error">{error}</div>}
          <div className="editor-modal-footer-actions">
            <button type="button" className="btn-secondary" onClick={onClose}>{t('Anuluj')}</button>
            {extraActions}
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? t('Zapisywanie...') : saveLabel}
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}
