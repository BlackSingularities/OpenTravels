import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useUIStore } from '../../stores/uiStore'
import { travelsApi } from '../../api/travels'
import { queryKeys } from '../../config/queryKeys'
import ImageWithFallback from '../../components/ui/ImageWithFallback'
import EmptyState from '../../components/ui/EmptyState'
import MarkdownText from '../../components/ui/MarkdownText'
import { imgUrl } from '../../utils/imageUrl'
import { formatCurrency, formatPriceWithPln } from '../../utils/formatters'
import {
  Gift, MapPin, Users,
  Magnet, Stamp, Trophy, Shirt, UtensilsCrossed, Diamond,
  Heart, Palette, Wine, Sparkles, Coffee, Scissors, BookOpen,
} from 'lucide-react'
import { SOUVENIR_TYPES } from '../../config/constants'
import { SouvenirModal } from '../SouvenirsPage'

interface Props { travelId: string }

function SouvenirIcon({ type, size = 18 }: { type?: string; size?: number }) {
  const p = { size }
  switch (type?.toLowerCase()) {
    case 'magnesy': case 'magnet':                        return <Magnet {...p} />
    case 'pocztówki': case 'postcards':                   return <Stamp {...p} />
    case 'figurki': case 'figurine': case 'figurka':      return <Trophy {...p} />
    case 'tkaniny': case 'odzież': case 'clothing':       return <Shirt {...p} />
    case 'jedzenie': case 'food':                         return <UtensilsCrossed {...p} />
    case 'akcesoria': case 'accessory': case 'jewellery': return <Diamond {...p} />
    case 'pluszak': case 'toy':                           return <Heart {...p} />
    case 'sztuka': case 'art':                            return <Palette {...p} />
    case 'alkohol': case 'drink':                         return <Wine {...p} />
    case 'kosmetyki': case 'cosmetics':                   return <Sparkles {...p} />
    case 'kubek':                                         return <Coffee {...p} />
    case 'rękodzieło':                                    return <Scissors {...p} />
    case 'book':                                          return <BookOpen {...p} />
    case 'wiza':                                          return <Stamp {...p} />
    default:                                              return <Gift {...p} />
  }
}

export default function SouvenirsTab({ travelId }: Props) {
  const { souvenirsLayout } = useUIStore()
  const [selected, setSelected] = useState<any>(null)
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

  if (!souvenirs.length) return <EmptyState icon={Gift} title="Brak zakupów" description="Ta podróż nie ma jeszcze zakupów" />

  const total = souvenirs.reduce((s: number, sv: any) => s + (sv.pricePln ?? sv.amountPln ?? sv.price ?? 0), 0)

  if (souvenirsLayout === 'table') {
    return (
      <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div className="info-section" style={{ padding: '0.5rem 0.75rem' }}>
          <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>{souvenirs.length} zakupów · {formatCurrency(total)} PLN łącznie</span>
        </div>
        <div className="tab-table-container">
          <table className="tab-table">
            <thead>
              <tr>
                <th>Nazwa</th>
                <th>Typ</th>
                <th>Kraj / Lokalizacja</th>
                <th>Data</th>
                <th>Dla</th>
                <th style={{ textAlign: 'right' }}>Kwota</th>
              </tr>
            </thead>
            <tbody>
              {souvenirs.map((s: any) => (
                <tr key={s.id} onClick={() => setSelected(s)} style={{ cursor: 'pointer' }}>
                  <td style={{ fontWeight: 500 }}>{s.name}</td>
                  <td style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{SOUVENIR_TYPES[s.type] ?? s.type ?? '—'}</td>
                  <td style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{[s.country, s.location].filter(Boolean).join(' · ') || '—'}</td>
                  <td style={{ whiteSpace: 'nowrap', color: 'var(--text-muted)' }}>{s.date ?? '—'}</td>
                  <td style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{s.recipient ?? '—'}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    {s.price > 0 ? formatPriceWithPln(s.price, s.currency, s.pricePln) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {selected && <SouvenirModal s={selected} onClose={() => setSelected(null)} />}
      </>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>

      {/* Summary */}
      <div className="info-section">
        <div className="info-section-title">
          <Gift size={16} />
          Zakupy
        </div>
        <div className="quick-stats-row">
          <div className="stat-item">
            <span className="stat-item-value">{souvenirs.length}</span>
            <span className="stat-item-label">Zakupów</span>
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

          return (
            <div key={s.id} className="souvenir-card" onClick={() => setSelected(s)} role="button" tabIndex={0} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') setSelected(s) }} style={{ cursor: 'pointer' }}>
              <div className="souvenir-image">
                {hasImage ? (
                  <ImageWithFallback
                    src={imgUrl(s.thumbnailPath ?? s.imagePath)}
                    alt={s.name}
                  />
                ) : (
                  <div className="souvenir-image-placeholder">
                    <SouvenirIcon type={s.type} size={40} />
                  </div>
                )}
                <div className="souvenir-category-badge" title={SOUVENIR_TYPES[s.type] ?? s.type}>
                  <SouvenirIcon type={s.type} size={16} />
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
                  <MarkdownText className="souvenir-description" text={s.description} />
                )}
              </div>
            </div>
          )
        })}
      </div>
      {selected && <SouvenirModal s={selected} onClose={() => setSelected(null)} />}
    </div>
  )
}
