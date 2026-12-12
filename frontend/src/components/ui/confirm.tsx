import { createRoot } from 'react-dom/client'
import { t } from '../../i18n'

interface ConfirmOptions {
  title?: string
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
}

function ConfirmDialog({
  message, opts, onResult,
}: {
  message: string
  opts: ConfirmOptions
  onResult: (v: boolean) => void
}) {
  const {
    title = t('Potwierdź'), confirmLabel = t('Usuń'), cancelLabel = t('Anuluj'), danger = true,
  } = opts
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="confirm-title" className="confirm-backdrop" onClick={() => onResult(false)}>
      <div className="confirm-card" onClick={e => e.stopPropagation()}>
        <h3 id="confirm-title">{title}</h3>
        <p>{message}</p>
        <div className="confirm-actions">
          <button type="button" className="btn-secondary" onClick={() => onResult(false)}>{cancelLabel}</button>
          <button type="button" className={danger ? 'btn-primary confirm-danger' : 'btn-primary'} onClick={() => onResult(true)} autoFocus>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

/** Promise-based replacement for window.confirm — styled, theme-aware, mobile-friendly. */
export function confirm(message: string, opts: ConfirmOptions = {}): Promise<boolean> {
  return new Promise(resolve => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    const finish = (v: boolean) => {
      root.unmount()
      host.remove()
      resolve(v)
    }
    root.render(<ConfirmDialog message={message} opts={opts} onResult={finish} />)
  })
}
