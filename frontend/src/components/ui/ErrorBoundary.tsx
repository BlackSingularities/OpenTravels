import { Component, type ErrorInfo, type ReactNode } from 'react'
import { TriangleAlert } from '../icons/symbols'
import { t } from '../../i18n'

interface Props {
  children: ReactNode
  fallback?: ReactNode
}

interface State {
  hasError: boolean
  error?: Error
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack)
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback
      return (
        <div style={{
          minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
          flexDirection: 'column', gap: '1rem', padding: '2rem', textAlign: 'center',
          background: 'var(--bg-primary, #0f172a)', color: 'var(--text-primary, #f1f5f9)',
        }}>
          <TriangleAlert size={48} aria-hidden="true" />
          <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 700 }}>{t('Coś poszło nie tak')}</h2>
          <p style={{ margin: 0, color: 'var(--text-secondary, #94a3b8)', maxWidth: 400, fontSize: '0.9rem' }}>
            {t('Wystąpił nieoczekiwany błąd. Spróbuj odświeżyć stronę.')}
          </p>
          <button
            onClick={() => window.location.reload()}
            style={{
              padding: '0.6rem 1.5rem', borderRadius: '8px', border: 'none', cursor: 'pointer',
              background: '#6366f1', color: '#fff', fontWeight: 600, fontSize: '0.9rem',
            }}
          >
            {t('Odśwież stronę')}
          </button>
        </div>
      )
    }
    return this.props.children
  }
}
