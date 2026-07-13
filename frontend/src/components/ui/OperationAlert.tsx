import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react'

export type OperationAlertTone = 'success' | 'danger' | 'info'

export default function OperationAlert({
  tone = 'info',
  title,
  message,
  onClose,
}: {
  tone?: OperationAlertTone
  title?: string
  message: string
  onClose?: () => void
}) {
  const Icon = tone === 'success' ? CheckCircle2 : tone === 'danger' ? AlertCircle : Info
  return (
    <div className={`operation-alert operation-alert--${tone}`} role={tone === 'danger' ? 'alert' : 'status'}>
      <Icon size={18} />
      <div>
        {title && <strong>{title}</strong>}
        <span>{message}</span>
      </div>
      {onClose && (
        <button type="button" onClick={onClose} aria-label="Zamknij komunikat">
          <X size={15} />
        </button>
      )}
    </div>
  )
}
