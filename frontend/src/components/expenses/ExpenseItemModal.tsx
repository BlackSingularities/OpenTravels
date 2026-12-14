import { useMemo, useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import {
  Gift, MapPin, CreditCard, X, Calendar, Store, Users, Maximize2,
  Landmark, Utensils, ShoppingBag, Trees, Building2, Music2, Dumbbell, Pin,
  Briefcase, Trash2, Link2, FileText,
  Magnet, Stamp, Trophy, Shirt, UtensilsCrossed, Diamond, Heart, Palette, Wine,
} from '../icons/symbols'
import { formatDate, formatPriceWithPln } from '../../utils/formatters'
import { ATTRACTION_SUBCATEGORY_LABELS, purchaseCategoryLabel } from '../../config/constants'
import { imgUrl, modelUrl } from '../../utils/imageUrl'
import MarkdownText from '../ui/MarkdownText'
import StructuredNote from '../ui/StructuredNote'
import AppModal from '../ui/AppModal'
import { RecordPhotoGrid } from '../photos/RecordPhotos'
import { getLinkedTransports } from '../../utils/linkedTransports'
import { getFlagEmoji } from '../../utils/countryFlags'
import { t } from '../../i18n'

export type Kind = 'activity' | 'purchase'

function isPdfFile(name: string): boolean {
  return name.toLowerCase().split('?')[0].endsWith('.pdf')
}

export function ItemIcon({ kind, category, size = 16 }: { kind: Kind; category?: string; size?: number }) {
  const p = { size }
  if (kind === 'purchase') {
    switch ((category ?? '').toLowerCase()) {
      case 'magnesy': case 'magnet':                        return <Magnet {...p} />
      case 'pocztówki': case 'postcards':                   return <Stamp {...p} />
      case 'figurki': case 'figurine': case 'figurka':      return <Trophy {...p} />
      case 'tkaniny': case 'odzież': case 'clothing': case 'koszulka': return <Shirt {...p} />
      case 'jedzenie': case 'food':                         return <UtensilsCrossed {...p} />
      case 'akcesoria': case 'accessory': case 'biżuteria':  return <Diamond {...p} />
      case 'pluszak': case 'toy':                           return <Heart {...p} />
      case 'sztuka': case 'art':                            return <Palette {...p} />
      case 'alkohol':                                       return <Wine {...p} />
      case 'wiza':                                          return <Stamp {...p} />
      default:                                              return <Gift {...p} />
    }
  }
  switch (category) {
    case 'atrakcje': case 'Atrakcja': return <Landmark {...p} />
    case 'jedzenie': case 'Restauracja': return <Utensils {...p} />
    case 'zakupy': return <ShoppingBag {...p} />
    case 'natura': case 'Natura': return <Trees {...p} />
    case 'nocleg': return <Building2 {...p} />
    case 'rozrywka': case 'Kultura': return <Music2 {...p} />
    case 'sport': case 'Sport': return <Dumbbell {...p} />
    default: return <Pin {...p} />
  }
}

export function categoryLabel(item: any): string {
  if (item.kind === 'purchase') return t(purchaseCategoryLabel(item.category))
  return item.category ? t(item.category.charAt(0).toUpperCase() + item.category.slice(1)) : ''
}

// ── Unified detail modal ───────────────────────────────────────────────────────

function ItemMedia({ item, fullscreen = false }: { item: any; fullscreen?: boolean }) {
  const src3d = modelUrl(item.model3dPath)
  const srcImg = imgUrl(item.imagePath)
  if (src3d) {
    return (
      <model-viewer
        src={src3d} alt={item.name} auto-rotate="" camera-controls=""
        style={{ width: '100%', height: fullscreen ? '100%' : 420, background: 'transparent', display: 'block' }}
      />
    )
  }
  if (srcImg) {
    return <img src={srcImg} alt={item.name} style={{ width: '100%', height: fullscreen ? '100%' : 420, objectFit: fullscreen ? 'contain' : 'cover', display: 'block' }} />
  }
  return null
}

/** Detail modal of one activity or purchase (`item.kind`); read-only when `onDelete` is omitted. */
export function ExpenseItemModal({ item, onClose, onDelete }: { item: any; onClose: () => void; onDelete?: (item: any) => void }) {
  const [fullscreen, setFullscreen] = useState(false)
  const subcategoryLabel = item.subcategory ? t(ATTRACTION_SUBCATEGORY_LABELS[item.subcategory] ?? item.subcategory) : ''
  // `photos` holds trip photo ids (shown by RecordPhotoGrid, opening the viewer)
  // and, in older records, plain image/PDF paths (shown here as before)
  const photoItems: any[] = Array.isArray(item.photoItems) ? item.photoItems : []
  const known = useMemo(() => new Map(photoItems.filter(p => p?.id).map(p => [String(p.id), p])), [photoItems])
  const refs: string[] = Array.isArray(item.photos) ? item.photos.filter((r: unknown) => typeof r === 'string') : []
  const isPathRef = (r: string) => r.startsWith('/') || /^https?:/.test(r)
  const pathRefs = [...refs.filter(isPathRef), ...(Array.isArray(item.photoUrls) ? item.photoUrls.filter((u: unknown) => typeof u === 'string' && isPathRef(u)) : [])]
  const modalPhotos = [...new Set(pathRefs)]
    .map((url: string) => ({ src: imgUrl(url), alt: item.name, isPdf: isPdfFile(url) }))
    .filter(p => p.src)
  const hasMedia = item.kind === 'purchase' && !!(item.model3dPath || item.imagePath)
  const is3d = !!item.model3dPath
  const flagEmoji = item.country ? getFlagEmoji(item.country) : ''
  const linkedTransports = item.kind === 'activity' ? getLinkedTransports(item) : []

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape' && fullscreen) setFullscreen(false) }
    if (!fullscreen) return
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [fullscreen])

  return (
    <>
      <AppModal
        onClose={onClose}
        closeOnEscape={!fullscreen}
        maxWidth={620}
        title={item.name}
        subtitle={[categoryLabel(item), subcategoryLabel, is3d ? t('Model 3D') : '', flagEmoji ? item.country : ''].filter(Boolean).join(' · ')}
        icon={<ItemIcon kind={item.kind} category={item.category} size={22} />}
        bodyClassName="expense-modal-body app-modal-media-body"
      >
        {hasMedia && (
          <div style={{ position: 'relative', background: 'var(--bg-secondary)' }}>
            <ItemMedia item={item} />
            <button
              type="button" onClick={() => setFullscreen(true)} title={is3d ? t('Pełny ekran 3D') : t('Pełny ekran')}
              style={{
                position: 'absolute', bottom: 10, right: 10,
                background: 'rgba(0,0,0,0.5)', border: 'none', borderRadius: 8,
                color: 'white', cursor: 'pointer', padding: '6px 8px',
                display: 'flex', alignItems: 'center', gap: 5,
                fontSize: '0.75rem', fontWeight: 600, backdropFilter: 'blur(4px)',
              }}
            >
              <Maximize2 size={14} />
              {is3d ? t('Model 3D') : t('Powiększ')}
            </button>
          </div>
        )}

        <div style={{ padding: '1.25rem' }}>
          {onDelete && item.id && item.travelId && (
            <button
              type="button" title={t('Usuń')} onClick={() => onDelete(item)}
              style={{
                position: 'absolute', top: '1rem', right: '3.5rem',
                width: 34, height: 34, border: 'none', borderRadius: 8,
                background: 'var(--bg-secondary)', color: 'var(--color-danger, #e53e3e)',
                cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}
            >
              <Trash2 size={15} />
            </button>
          )}

          {item.description && item.description !== item.name && (
            <div className="expense-modal-section"><MarkdownText className="expense-modal-description" text={item.description} /></div>
          )}
          {item.notes && (
            <div className="expense-modal-section"><StructuredNote text={item.notes} /></div>
          )}

          <div className="expense-modal-section">
            <div className="expense-modal-grid">
              {item.date && (
                <div className="expense-modal-field">
                  <div className="expense-modal-field-label"><Calendar size={12} />{t('Data')}</div>
                  <div className="expense-modal-field-value">{formatDate(item.date)}{item.time ? ` · ${item.time.slice(0, 5)}${item.endTime ? `–${item.endTime.slice(0, 5)}` : ''}` : ''}</div>
                </div>
              )}
              {item.location && (
                <div className="expense-modal-field">
                  <div className="expense-modal-field-label"><MapPin size={12} />{t('Lokalizacja')}</div>
                  <div className="expense-modal-field-value">{item.location}</div>
                </div>
              )}
              {item.kind === 'activity' && item.address && (
                <div className="expense-modal-field">
                  <div className="expense-modal-field-label"><MapPin size={12} />{t('Adres')}</div>
                  <div className="expense-modal-field-value">{item.address}</div>
                </div>
              )}
              {item.price > 0 && (
                <div className="expense-modal-field">
                  <div className="expense-modal-field-label"><CreditCard size={12} />{t('Cena')}</div>
                  <div className="expense-modal-field-value">{formatPriceWithPln(item.price, item.currency, item.pricePln)}</div>
                </div>
              )}
              {item.kind === 'purchase' && item.shop && (
                <div className="expense-modal-field">
                  <div className="expense-modal-field-label"><Store size={12} />{t('Sklep')}</div>
                  <div className="expense-modal-field-value">{item.shop}</div>
                </div>
              )}
              {item.country && (
                <div className="expense-modal-field">
                  <div className="expense-modal-field-label"><MapPin size={12} />{t('Kraj')}</div>
                  <div className="expense-modal-field-value">{item.country}</div>
                </div>
              )}
              {item.kind === 'purchase' && item.recipient && (
                <div className="expense-modal-field">
                  <div className="expense-modal-field-label"><Users size={12} />{t('Dla osoby')}</div>
                  <div className="expense-modal-field-value">{item.recipient}</div>
                </div>
              )}
            </div>
          </div>

          <RecordPhotoGrid refs={refs} known={known} />

          {modalPhotos.length > 0 && (
            <div className="expense-modal-section">
              <div className="activity-modal-photos">
                {modalPhotos.map((photo, index) => (
                  <a key={`${photo.src}-${index}`} href={photo.src} target="_blank" rel="noreferrer"
                    className={`activity-modal-photo${photo.isPdf ? ' activity-modal-photo-pdf' : ''}`}
                    title={photo.isPdf ? photo.alt : undefined}>
                    {photo.isPdf ? (
                      <>
                        <iframe src={`${photo.src}#toolbar=0&navpanes=0&view=FitH`} title={photo.alt} />
                        <span className="activity-modal-photo-pdf-badge"><FileText size={11} />PDF</span>
                      </>
                    ) : <img src={photo.src} alt={photo.alt} loading="lazy" />}
                  </a>
                ))}
              </div>
            </div>
          )}

          {linkedTransports.length > 0 && (
            <div className="expense-modal-section">
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: '0.875rem', color: 'var(--text-secondary)', padding: '6px 0' }}>
                <Link2 size={14} style={{ marginTop: 3, flexShrink: 0 }} />
                <div>
                  <strong style={{ color: 'var(--text-primary)' }}>
                    {linkedTransports.length === 1 ? t('Transport:') : t('Transporty ({linkedTransports}):', { linkedTransports: linkedTransports.length })}
                  </strong>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 4 }}>
                    {linkedTransports.map((transport, i) => (
                      <Link key={transport.id || i} to={`/transport?openId=${encodeURIComponent(transport.id)}`} onClick={onClose}
                        style={{ color: 'var(--accent-primary)', textDecoration: 'underline' }}>
                        {transport.label || t('Transport')}
                      </Link>
                    ))}
                  </div>
                  {item.sharedCost && <span style={{ fontSize: '0.78rem', color: '#38a169' }}>{t('· koszt wspólny')}</span>}
                </div>
              </div>
            </div>
          )}

          {item.travelName && (
            <div className="expense-modal-section">
              <div className="expense-modal-links">
                {item.travelId ? (
                  <Link to={`/travel/${item.travelId}`} className="expense-modal-link" onClick={onClose}>
                    <Briefcase size={18} />
                    <div>
                      <div className="font-weight-600">{item.travelName}</div>
                      <div className="font-size-0-75">{t('Kliknij, aby przejść do podróży')}</div>
                    </div>
                  </Link>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
                    <Briefcase size={16} /> {item.travelName}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </AppModal>

      {fullscreen && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 20000, background: 'rgba(0,0,0,0.95)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          onClick={e => { if (e.target === e.currentTarget) setFullscreen(false) }}
        >
          <button type="button" onClick={() => setFullscreen(false)}
            style={{ position: 'absolute', top: 16, right: 16, zIndex: 20001, background: 'rgba(255,255,255,0.15)', border: 'none', borderRadius: 8, color: 'white', cursor: 'pointer', padding: 10, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <X size={22} />
          </button>
          <div style={{ width: '100vw', height: '100vh' }}>
            <ItemMedia item={item} fullscreen />
          </div>
        </div>
      )}
    </>
  )
}
