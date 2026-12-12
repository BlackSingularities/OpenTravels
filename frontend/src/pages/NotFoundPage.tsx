import { Link } from 'react-router-dom'
import AppIcon from '../components/icons/AppIcon'
import { t } from '../i18n'

export default function NotFoundPage() {
  return (
    <div className="not-found">
      <span className="not-found-code num" aria-hidden="true">404</span>
      <span className="not-found-compass"><AppIcon name="compass" size={36} /></span>
      <h1>{t('Tej strony nie ma na mapie')}</h1>
      <p>{t('Adres mógł się zmienić albo podróż została usunięta. Wróć na pulpit i wybierz trasę stamtąd.')}</p>
      <Link to="/dashboard" className="btn-primary">
        <AppIcon name="dashboard" size={16} /> {t('Wróć na pulpit')}
      </Link>
    </div>
  )
}
