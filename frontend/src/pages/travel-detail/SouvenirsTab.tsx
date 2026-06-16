import { useQuery } from '@tanstack/react-query'
import { travelsApi } from '../../api/travels'
import { queryKeys } from '../../config/queryKeys'
import ImageWithFallback from '../../components/ui/ImageWithFallback'
import EmptyState from '../../components/ui/EmptyState'
import { imgUrl } from '../../utils/imageUrl'
import { formatCurrency, formatPriceWithPln } from '../../utils/formatters'
import { Gift, MapPin, Users } from 'lucide-react'
import { SOUVENIR_TYPES } from '../../config/constants'

interface Props { travelId: string }

const SOUVENIR_ICONS: Record<string, string> = {
  magnet: '🧲',
  figurine: '🗿',
  clothing: '👕',
  food: '🍫',
  drink: '🍷',
  art: '🎨',
  book: '📚',
  jewellery: '💍',
  cosmetics: '💄',
  toy: '🧸',
  other: '🎁',
}

export default function SouvenirsTab({ travelId }: Props) {
  const { data: souvenirs = [], isLoading } = useQuery({
    queryKey: queryKeys.travels.souvenirs(travelId),
    queryFn: () => travelsApi.souvenirs(travelId),
  })

  if (isLoading) return (
    <div className="souvenirs-grid">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="souvenir-card" style={{ height: 220, animation: 'pulse 2s infinite' }} />
      ))}
    </div>
  )

  if (!souvenirs.length) return <EmptyState icon={Gift} title="Brak pamiątek" description="Ta podróż nie ma jeszcze pamiątek" />

  const total = souvenirs.reduce((s: number, sv: any) => s + (sv.pricePln ?? sv.amountPln ?? sv.price ?? 0), 0)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>

      {/* Summary */}
      <div className="info-section">
        <div className="info-section-title">
          <Gift size={16} />
          Pamiątki
        </div>
        <div className="quick-stats-row">
          <div className="stat-item">
            <span className="stat-item-value">{souvenirs.length}</span>
            <span className="stat-item-label">Pamiątek</span>
          </div>
          {total > 0 && (
            <div className="stat-item">
              <span className="stat-item-value">{formatCurrency(total)}</span>
              <span className="stat-item-label">Łącznie (PLN)</span>
            </div>
          )}
        </div>
      </div>

      {/* Grid */}
      <div className="souvenirs-grid">
        {souvenirs.map((s: any) => {
          const hasImage = !!(s.thumbnailPath || s.imagePath)
          const icon = SOUVENIR_ICONS[s.type] ?? '🎁'

          return (
            <div key={s.id} className="souvenir-card">
              <div className="souvenir-image">
                {hasImage ? (
                  <ImageWithFallback
                    src={imgUrl(s.thumbnailPath ?? s.imagePath)}
                    alt={s.name}
                  />
                ) : (
                  <div className="souvenir-image-placeholder">
                    <span style={{ fontSize: '3rem', opacity: 0.35 }}>{icon}</span>
                  </div>
                )}
                <div className="souvenir-category-badge" title={SOUVENIR_TYPES[s.type] ?? s.type}>
                  {icon}
                </div>
              </div>
              <div className="souvenir-content">
                <p className="souvenir-name">{s.name}</p>
                {s.price != null && s.price > 0 && (
                  <p className="souvenir-price">{formatPriceWithPln(s.price, s.currency, s.pricePln)}</p>
                )}
                {s.location && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    <MapPin size={11} /> {s.location}
                  </div>
                )}
                {s.recipient && (
                  <div className="souvenir-recipient">
                    <Users size={10} /> dla: {s.recipient}
                  </div>
                )}
                {s.description && (
                  <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                    {s.description}
                  </p>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
