import { createRoot } from 'react-dom/client'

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
    title = 'Potwierdź', confirmLabel = 'Usuń', cancelLabel = 'Anuluj', danger = true,
  } = opts
  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={() => onResult(false)}
      style={{
        position: 'fixed', inset: 0, zIndex: 5000, display: 'flex',
        alignItems: 'center', justifyContent: 'center', padding: '1rem',
        background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(3px)',
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          background: 'var(--bg-primary, #0f172a)', color: 'var(--text-primary)',
          border: '1px solid var(--border-color)', borderRadius: 14, padding: '1.25rem 1.4rem',
          maxWidth: 400, width: '100%', boxShadow: '0 12px 40px rgba(0,0,0,0.35)',
        }}
      >
        <h3 style={{ margin: '0 0 0.5rem', fontSize: '1.05rem', fontWeight: 700 }}>{title}</h3>
        <p style={{ margin: '0 0 1.1rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>{message}</p>
        <div style={{ display: 'flex', gap: '0.6rem', justifyContent: 'flex-end' }}>
          <button
            type="button" onClick={() => onResult(false)}
            style={{ padding: '0.5rem 1rem', borderRadius: 8, border: '1px solid var(--border-color)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', cursor: 'pointer', fontWeight: 600, minHeight: 44 }}
          >{cancelLabel}</button>
          <button
            type="button" onClick={() => onResult(true)} autoFocus
            style={{ padding: '0.5rem 1rem', borderRadius: 8, border: 'none', background: danger ? '#ef4444' : 'var(--accent-primary)', color: '#fff', cursor: 'pointer', fontWeight: 700, minHeight: 44 }}
          >{confirmLabel}</button>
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
