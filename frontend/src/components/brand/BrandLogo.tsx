import { Link } from 'react-router-dom'
import AppIcon from '../icons/AppIcon'
import { t } from '../../i18n'

type BrandLogoProps = {
  compact?: boolean
  inverted?: boolean
  className?: string
  to?: string
  subtitle?: string
}

export default function BrandLogo({ compact = false, inverted = false, className = '', to, subtitle }: BrandLogoProps) {
  const content = (
    <span className={`brand-lockup${compact ? ` ${t('brand-lockup--compact')}` : ''}${inverted ? ` ${t('brand-lockup--inverted')}` : ''}${className ? ` ${className}` : ''}`}>
      <AppIcon name="compass" className="brand-lockup__mark" size={compact ? 34 : 48} />
      {!compact && (
        <span className="brand-lockup__copy">
          <strong>OpenTravels</strong>
          {subtitle && <small>{subtitle}</small>}
        </span>
      )}
    </span>
  )

  return to ? <Link to={to} className="brand-lockup-link" aria-label="OpenTravels">{content}</Link> : content
}
