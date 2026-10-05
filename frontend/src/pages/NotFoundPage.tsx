import { Link } from 'react-router-dom'
import AppIcon from '../components/icons/AppIcon'

export default function NotFoundPage() {
  return (
    <div className="not-found">
      <span className="not-found-code num" aria-hidden="true">404</span>
      <span className="not-found-compass"><AppIcon name="compass" size={36} /></span>
      <h1>Tej strony nie ma na mapie</h1>
      <p>Adres mógł się zmienić albo podróż została usunięta. Wróć na pulpit i wybierz trasę stamtąd.</p>
      <Link to="/dashboard" className="btn-primary">
        <AppIcon name="dashboard" size={16} /> Wróć na pulpit
      </Link>
    </div>
  )
}
