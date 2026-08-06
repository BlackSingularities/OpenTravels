import { getFlagEmoji } from '../../utils/countryFlags'

/**
 * Flag for a country name.
 *
 * `getFlagEmoji` returns a **flag-icons CSS class** (`"fi fi-pl"`), not an emoji
 * — rendering its result as text prints the class name on screen. This wraps it
 * correctly and falls back to a two-letter badge for countries outside the map.
 */
export default function CountryFlag({ country, className = '' }: { country?: string | null; className?: string }) {
  if (!country) return null
  const flagClass = getFlagEmoji(country)
  if (!flagClass) {
    return <span className={`country-flag-badge ${className}`.trim()} title={country}>{country.slice(0, 2).toUpperCase()}</span>
  }
  return <span className={`country-flag ${flagClass} ${className}`.trim()} title={country} aria-label={country} role="img" />
}
