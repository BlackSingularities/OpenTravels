import { Link } from 'react-router-dom'
import { withBase } from '../../config/env'

type BrandLogoProps = {
  compact?: boolean
  inverted?: boolean
  className?: string
  to?: string
  subtitle?: string
}

export default function BrandLogo({ compact = false, inverted = false, className = '', to, subtitle }: BrandLogoProps) {
  const content = (
    <span className={`brand-lockup${compact ? ' brand-lockup--compact' : ''}${inverted ? ' brand-lockup--inverted' : ''}${className ? ` ${className}` : ''}`}>
      <img
        className="brand-lockup__mark"
        src={withBase(compact ? '/brand-mark-64.png?v=20260806' : '/brand-mark-128.png?v=20260806')}
        srcSet={compact
          ? `${withBase('/brand-mark-32.png?v=20260806')} 1x, ${withBase('/brand-mark-64.png?v=20260806')} 2x`
          : `${withBase('/brand-mark-64.png?v=20260806')} 1x, ${withBase('/brand-mark-128.png?v=20260806')} 2x`}
        alt=""
        width={compact ? 64 : 128}
        height={compact ? 64 : 128}
      />
      {!compact && (
        <span className="brand-lockup__copy">
          <strong>Podróżownik</strong>
          {subtitle && <small>{subtitle}</small>}
        </span>
      )}
    </span>
  )

  return to ? <Link to={to} className="brand-lockup-link" aria-label="Podróżownik">{content}</Link> : content
}
