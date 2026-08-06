import { Link } from 'react-router-dom'
import { Compass } from 'lucide-react'

export default function NotFoundPage() {
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      minHeight: '60vh', gap: '1rem', padding: '2rem', textAlign: 'center',
    }}>
      <Compass size={64} aria-hidden="true" />
      <h1 style={{ margin: 0, fontSize: '2rem', fontWeight: 700, color: 'var(--text-primary)' }}>404</h1>
      <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '1rem', maxWidth: 360 }}>
        Tej strony nie ma na mapie. Może wróć na główną?
      </p>
      <Link
        to="/"
        style={{
          marginTop: '0.5rem', padding: '0.6rem 1.5rem', borderRadius: '8px',
          background: 'var(--accent-primary)', color: '#fff',
          fontWeight: 600, fontSize: '0.9rem', textDecoration: 'none',
          transition: 'opacity 0.15s',
        }}
        onMouseEnter={e => (e.currentTarget.style.opacity = '0.85')}
        onMouseLeave={e => (e.currentTarget.style.opacity = '1')}
      >
        Wróć do dashboardu
      </Link>
    </div>
  )
}
