import { Link } from 'react-router-dom'
import { Globe, Calendar, Building2 } from 'lucide-react'
import { Plane } from '../icons/vehicleIcons'
import AppModal from '../ui/AppModal'
import type { TravelSummary } from '../../types'

/** One visited country, aggregated from the travels list. */
export interface CountryData {
  name: string
  code: string | null
  continent: string | null
  visits: number
  totalDays: number
  citiesCount: number
  firstVisit: string | null
  lastVisit: string | null
  travels: TravelSummary[]
}

/** Detail modal of a visited country — opened through `openEntity({ kind: 'country' })`. */
export function CountryModal({ country, onClose }: { country: CountryData; onClose: () => void }) {
  const flagUrl = country.code ? `https://flagcdn.com/${country.code}.svg` : null
  const firstYear = country.firstVisit ? new Date(country.firstVisit).getFullYear() : null
  const lastYear  = country.lastVisit  ? new Date(country.lastVisit).getFullYear()  : null

  return (
    <AppModal
      onClose={onClose}
      title={country.name}
      subtitle={country.continent || undefined}
      icon={flagUrl
        ? <span className={`fi fi-${country.code}`} role="img" aria-label={country.name} style={{ display: 'block', width: '100%', height: '100%', backgroundSize: 'cover', backgroundPosition: 'center' }} />
        : <Globe size={22} />}
    >
          <div className="expense-modal-section">
            <div className="expense-modal-grid">
              <div className="expense-modal-field">
                <div className="expense-modal-field-label"><Plane size={12} />Liczba wizyt</div>
                <div className="expense-modal-field-value">{country.visits} {country.visits === 1 ? 'wizyta' : 'wizyt'}</div>
              </div>
              <div className="expense-modal-field">
                <div className="expense-modal-field-label"><Calendar size={12} />Łączne dni</div>
                <div className="expense-modal-field-value">{country.totalDays} {country.totalDays === 1 ? 'dzień' : 'dni'}</div>
              </div>
              {country.citiesCount > 0 && (
                <div className="expense-modal-field">
                  <div className="expense-modal-field-label"><Building2 size={12} />Odwiedzone miasta</div>
                  <div className="expense-modal-field-value">{country.citiesCount}</div>
                </div>
              )}
              {firstYear && (
                <div className="expense-modal-field">
                  <div className="expense-modal-field-label"><Calendar size={12} />Lata wizyt</div>
                  <div className="expense-modal-field-value">
                    {firstYear}{lastYear && lastYear !== firstYear ? ` → ${lastYear}` : ''}
                  </div>
                </div>
              )}
            </div>
          </div>

          {country.travels.length > 0 && (
            <div className="expense-modal-section">
              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '0.5rem' }}>
                Podróże
              </div>
              <div className="country-travels">
                {country.travels.map(t => (
                  <Link key={t.id} to={`/travel/${t.id}`} className="country-travel-chip" onClick={onClose}>
                    {t.name}
                  </Link>
                ))}
              </div>
            </div>
          )}
    </AppModal>
  )
}
