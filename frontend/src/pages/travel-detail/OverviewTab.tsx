import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useQuery } from '@tanstack/react-query'
import { travelsApi } from '../../api/travels'
import { mapApi } from '../../api/index'
import { queryKeys } from '../../config/queryKeys'
import {
  Building2, MapPin, Camera, Wallet, Route, Gift, Calendar, Clock, Calculator,
  Trophy, ChevronLeft, ChevronRight,
  LogIn, LogOut, Ruler, X, Utensils, ShoppingBag, Bed, Store, CreditCard, type LucideIcon,
} from 'lucide-react'
import { Plane, Car, Train, Bus, Ship } from '../../components/icons/vehicleIcons'
import ImageWithFallback from '../../components/ui/ImageWithFallback'
import TripCalendar from '../../components/travel/TripCalendar'
import TravelMiniMap, { type Route as MapRoute } from '../../components/travel/TravelMiniMap'
import { useUIStore } from '../../stores/uiStore'
import { imgUrl } from '../../utils/imageUrl'
import { TRANSPORT_CONFIG } from '../../config/constants'
import { formatDate, formatCurrency, formatPriceWithPln, formatDuration, formatDistance, pluralize } from '../../utils/formatters'
import { accommodationNights, effectiveCheckIn, effectiveCheckOut } from '../../utils/accommodation'
import type { Photo } from '../../types'
import QueuedImage from '../../components/ui/QueuedImage'
import { purchaseCategoryIcon } from '../../config/purchaseIcons'
import { JourneyHero } from '../../features/journey/JourneyView'
import { t, tn } from '../../i18n'
import { MAIN } from '../../config/currency'

interface Props { travel: any; travelId: string; onOpenPhotos?: () => void; onPickDay?: (date: string) => void }

// ─── category config ──────────────────────────────────────────────────────────

const CATEGORY_CFG: Record<string, { icon: LucideIcon; color: string; label: string }> = {
  transport:        { icon: Plane, color: '#c2392d', label: t('Transport') },
  zakwaterowanie:   { icon: Bed, color: '#2c64a8', label: t('Zakwaterowanie') },
  jedzenie:         { icon: Utensils, color: '#3e8a46', label: t('Jedzenie') },
  atrakcje:         { icon: MapPin, color: '#b7791f', label: t('Atrakcje') },
  zakupy:           { icon: ShoppingBag, color: '#8a4fb5', label: t('Zakupy') },
  'pamiątki':       { icon: Gift, color: '#8a4fb5', label: t('Zakupy') },
  inne:             { icon: Store, color: '#6b7c8e', label: t('Inne') },
}
const TRANSPORT_CFG: Record<string, { icon: LucideIcon; label: string; color: string }> = {
  // colours follow TRANSPORT_CONFIG so every view agrees on one hue per mode
  flight:   { icon: Plane, label: t('Loty'), color: TRANSPORT_CONFIG.flight.color },
  car:      { icon: Car, label: t('Samochód'), color: TRANSPORT_CONFIG.car.color },
  train:    { icon: Train, label: t('Pociągi'), color: TRANSPORT_CONFIG.train.color },
  bus:      { icon: Bus, label: t('Autobusy'), color: TRANSPORT_CONFIG.bus.color },
  ferry:    { icon: Ship, label: t('Promy'), color: TRANSPORT_CONFIG.ferry.color },
  taxi:     { icon: Car, label: t('Taxi'), color: TRANSPORT_CONFIG.taxi.color },
  'tuk-tuk':{ icon: Car, label: t('Tuk-tuk'), color: TRANSPORT_CONFIG['tuk-tuk'].color },
  scooter:  { icon: Car, label: t('Skuter'), color: TRANSPORT_CONFIG.scooter.color },
}

// ─── helpers ─────────────────────────────────────────────────────────────────

function parseDurationToMins(dur: string | number | undefined): number {
  if (!dur) return 0
  if (typeof dur === 'number') return dur
  const parts = dur.split(':').map(Number)
  return (parts[0] || 0) * 60 + (parts[1] || 0)
}

function catCfg(cat: string) {
  return CATEGORY_CFG[cat] ?? CATEGORY_CFG['inne']
}

function storedPlnCost(item: any): number {
  if (item?.pricePln != null && Number.isFinite(Number(item.pricePln))) return Number(item.pricePln)
  if (item?.tripCost != null || item?.rentalCost != null || item?.fuelCost != null) {
    const tripCurrency = String(item.tripCurrency || item.currency || MAIN).toUpperCase()
    const fuelCurrency = String(item.fuelCurrency || MAIN).toUpperCase()
    if (tripCurrency !== MAIN || fuelCurrency !== MAIN) return 0
    return Number(item.tripCost ?? item.rentalCost ?? 0) + Number(item.fuelCost ?? 0)
  }
  return String(item?.currency || MAIN).toUpperCase() === MAIN ? Number(item?.price ?? 0) : 0
}

function MetricIcon({ icon: Icon, size = 15 }: { icon: LucideIcon; size?: number }) {
  return <Icon size={size} aria-hidden="true" />
}

// ─── sub-components ───────────────────────────────────────────────────────────

function DonutChart({ total, segments }: {
  total: number
  segments: { color: string; percent: number; startPercent: number }[]
}) {
  const r = 80
  const circ = 2 * Math.PI * r
  return (
    <div className="budget-donut-chart">
      <svg viewBox="0 0 200 200" className="donut-svg">
        <circle cx="100" cy="100" r={r} fill="none" stroke="var(--bg-secondary)" strokeWidth="40" />
        {segments.map((s, i) => {
          const offset = circ - (s.percent / 100) * circ
          const rot = (s.startPercent / 100) * 360 - 90
          return (
            <circle
              key={i} cx="100" cy="100" r={r}
              fill="none" stroke={s.color} strokeWidth="40"
              strokeDasharray={`${circ}`} strokeDashoffset={offset}
              transform={`rotate(${rot} 100 100)`}
            />
          )
        })}
      </svg>
      <div className="donut-center">
        <div className="donut-center-value">{formatCurrency(total)}</div>
        <div className="donut-center-label">{MAIN}</div>
      </div>
    </div>
  )
}

function AccommodationCard({ acc }: { acc: any }) {
  const [currentPhoto, setCurrentPhoto] = useState(0)
  const [fullscreen, setFullscreen] = useState<number | null>(null)
  const photos: string[] = acc.photos ?? []
  const hasPhotos = photos.length > 0

  useEffect(() => {
    if (fullscreen === null) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreen(null)
      else if (e.key === 'ArrowLeft')  setFullscreen(i => Math.max(0, (i ?? 0) - 1))
      else if (e.key === 'ArrowRight') setFullscreen(i => Math.min(photos.length - 1, (i ?? 0) + 1))
    }
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = '' }
  }, [fullscreen, photos.length])

  const accCheckIn = effectiveCheckIn(acc)
  const accCheckOut = effectiveCheckOut(acc)
  const nights = (accCheckIn && accCheckOut) ? accommodationNights(acc) : null
  const perNight = (nights && acc.price && nights > 0) ? acc.price / nights : null

  const provider = acc.provider || acc.usługodawca

  const amenities = [
    acc.beds      && `${acc.beds} ${tn(acc.beds, 'łóżko', 'łóżka', 'łóżek')}`,
    acc.kitchen   && t('Kuchnia'),
    acc.wifi      && 'WiFi',
    acc.airConditioning && t('Klimatyzacja'),
    acc.washingMachine  && t('Pralka'),
    acc.balcony   && t('Balkon'),
    acc.elevator  && t('Winda'),
    acc.checkInType && t(acc.checkInType),
    acc.floor != null && acc.floor !== '' && `${acc.floor === 0 ? t('Parter') : t('{floor} piętro', { floor: acc.floor })}`,
  ].filter(Boolean) as string[]

  const fsIdx = fullscreen ?? 0

  return (
    <>
      {fullscreen !== null && createPortal(
        <div className="fullscreen-image-modal" onClick={() => setFullscreen(null)}>
          <button className="fullscreen-close" type="button" onClick={() => setFullscreen(null)}><X size={24} /></button>
          {photos.length > 1 && (
            <>
              <button className="fullscreen-nav fullscreen-prev" type="button"
                onClick={e => { e.stopPropagation(); setFullscreen(i => Math.max(0, (i ?? 0) - 1)) }}>
                <ChevronLeft size={26} />
              </button>
              <button className="fullscreen-nav fullscreen-next" type="button"
                onClick={e => { e.stopPropagation(); setFullscreen(i => Math.min(photos.length - 1, (i ?? 0) + 1)) }}>
                <ChevronRight size={26} />
              </button>
              <div className="fullscreen-counter">{fsIdx + 1} / {photos.length}</div>
            </>
          )}
          <img src={imgUrl(photos[fsIdx])} alt={acc.name} onClick={e => e.stopPropagation()} />
        </div>,
        document.body,
      )}
      <div className="accommodation-card">
      <div className="accommodation-gallery">
          <div className="accommodation-gallery-main">
            {hasPhotos ? (
              <ImageWithFallback
                src={imgUrl(photos[currentPhoto])}
                alt={acc.name}
                className="accommodation-photo-main accommodation-photo-clickable"
                onClick={() => setFullscreen(currentPhoto)}
              />
            ) : (
              <div className="accommodation-photo-placeholder">
                <Building2 size={34} />
              </div>
            )}
            {provider && (
              <div className="accommodation-provider">
                {provider}
              </div>
            )}
            {photos.length > 1 && (
              <div className="accommodation-gallery-nav">
                <button className="gallery-nav-btn" onClick={e => { e.stopPropagation(); setCurrentPhoto(p => Math.max(0, p - 1)) }} disabled={currentPhoto === 0}>
                  <ChevronLeft size={16} />
                </button>
                <button className="gallery-nav-btn" onClick={e => { e.stopPropagation(); setCurrentPhoto(p => Math.min(photos.length - 1, p + 1)) }} disabled={currentPhoto === photos.length - 1}>
                  <ChevronRight size={16} />
                </button>
              </div>
            )}
            {photos.length > 1 && (
              <div className="accommodation-photo-counter">
                {currentPhoto + 1} / {photos.length}
              </div>
            )}
            <div className="accommodation-image-title">
              <Building2 size={16} />
              <span>{acc.name}</span>
            </div>
          </div>
          {photos.length > 1 && (
            <div className="accommodation-gallery-thumbnails">
              {photos.slice(0, 9).map((p, i) => (
                <button key={i} className={`accommodation-thumbnail${i === currentPhoto ? ' active' : ''}`} onClick={() => setCurrentPhoto(i)}>
                  <img src={imgUrl(p)} alt="" />
                  {i === 8 && photos.length > 9 && (
                    <div className="accommodation-thumbnail-more">+{photos.length - 9}</div>
                  )}
                </button>
              ))}
            </div>
          )}
      </div>
      <div className="accommodation-card-body">
        {(acc.address || acc.city) && (
          <div className="accommodation-address">
            <MapPin size={13} />
            {acc.address || [acc.city, acc.country].filter(Boolean).join(', ')}
          </div>
        )}
        {(acc.checkIn || acc.checkOut) && (
          <div className="accommodation-dates-section">
            <div className="accommodation-dates-row">
              <div className="accommodation-date-item">
                <div className="accommodation-date-label"><LogIn size={11} /> {t('Zameldowanie')}</div>
                <div className="accommodation-date-value">
                  {formatDate(acc.checkIn, 'dd-MM-yyyy')}
                  {acc.checkIn?.includes('T') && (
                    <span style={{ color: 'var(--text-secondary)', fontSize: '0.8em', marginLeft: 4 }}>
                      {acc.checkIn.slice(11, 16)}
                    </span>
                  )}
                </div>
              </div>
              {nights !== null && (
                <div className="accommodation-nights">→ {pluralize(nights, 'noc', 'noce', 'nocy')}</div>
              )}
              <div className="accommodation-date-item">
                <div className="accommodation-date-label"><LogOut size={11} /> {t('Wymeldowanie')}</div>
                <div className="accommodation-date-value">
                  {formatDate(acc.checkOut, 'dd-MM-yyyy')}
                  {acc.checkOut?.includes('T') && (
                    <span style={{ color: 'var(--text-secondary)', fontSize: '0.8em', marginLeft: 4 }}>
                      {acc.checkOut.slice(11, 16)}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
        {acc.price != null && acc.price > 0 && (
          <div className="accommodation-price">
            <div className="accommodation-price-label">{t('Koszt pobytu')}</div>
            <div className="accommodation-price-value">{formatPriceWithPln(acc.price, acc.currency, acc.pricePln)}</div>
            {perNight !== null && (
              <div className="accommodation-price-per-night">
                {formatPriceWithPln(perNight, acc.currency, acc.pricePln && nights ? acc.pricePln / nights : undefined)} {t('/ noc')}
              </div>
            )}
          </div>
        )}
        {amenities.length > 0 && (
          <div className="accommodation-amenities">
            {amenities.map((a, i) => (
              <span key={i} className="accommodation-amenity">{a}</span>
            ))}
          </div>
        )}
      </div>
    </div>
    </>
  )
}

// ─── main component ───────────────────────────────────────────────────────────

export default function OverviewTab({ travel, travelId, onOpenPhotos, onPickDay }: Props) {
  const [accSlide, setAccSlide] = useState(0)
  const openLightbox = useUIStore((s) => s.openLightbox)

  const { data: expenses = [] } = useQuery({
    queryKey: queryKeys.travels.expenses(travelId),
    queryFn: () => travelsApi.expenses(travelId),
  })

  const { data: photos = [] } = useQuery<Photo[]>({
    queryKey: queryKeys.travels.photos(travelId),
    queryFn: () => travelsApi.photos(travelId),
  })

  const { data: transport } = useQuery({
    queryKey: queryKeys.travels.transport(travelId),
    queryFn: () => travelsApi.transport(travelId),
  })

  const { data: expenseItems = [] } = useQuery({
    queryKey: queryKeys.travels.expenseItems(travelId),
    queryFn: () => travelsApi.expenseItems(travelId),
  })

  const { data: accsWithPln = [] } = useQuery({
    queryKey: queryKeys.travels.accommodations(travelId),
    queryFn: () => travelsApi.accommodations(travelId),
  })

  const { data: mapData } = useQuery({
    queryKey: queryKeys.map.travel(travelId),
    queryFn: () => mapApi.travel(travelId),
    staleTime: 1000 * 60 * 10,
  })

  // ── derived data ──────────────────────────────────────────────────────────

  const startDate = new Date(travel.startDate)
  const endDate = new Date(travel.endDate)
  const durationDays = Math.ceil((endDate.getTime() - startDate.getTime()) / 86400000) + 1

  // Budget
  const totalPln = expenses.reduce((s: number, e: any) => s + (e.amountPln ?? 0), 0)
  const avgPerDay = durationDays > 0 ? Math.round(totalPln / durationDays) : 0

  const categoryTotals: Record<string, number> = {}
  for (const e of expenses as any[]) {
    const cat = e.category || 'inne'
    categoryTotals[cat] = (categoryTotals[cat] ?? 0) + (e.amountPln ?? 0)
  }
  const sortedCategories = Object.entries(categoryTotals).sort((a, b) => b[1] - a[1])
  const topExpenses = [...(expenses as any[])].sort((a, b) => (b.amountPln ?? 0) - (a.amountPln ?? 0)).slice(0, 8)

  let cumPercent = 0
  const chartSegments = sortedCategories.map(([cat, amount]) => {
    const percent = totalPln > 0 ? (amount / totalPln) * 100 : 0
    const startPercent = cumPercent
    cumPercent += percent
    return { category: cat, amount, percent, startPercent, color: catCfg(cat).color, label: catCfg(cat).label }
  })

  // Transport
  const flights  = (transport?.flights  ?? []) as any[]
  const carTrips = (transport?.carTrips ?? []) as any[]
  const other    = (transport?.other    ?? []) as any[]
  const allTransport: any[] = [
    ...flights.map(f => ({ ...f, _tp: 'flight' })),
    ...carTrips.map(c => ({ ...c, _tp: 'car' })),
    ...other.map(o => ({ ...o, _tp: o.type ?? 'other' })),
  ]

  const totalKm   = allTransport.reduce((s, entry) => s + (entry.distance ?? 0), 0)
  const totalMins = allTransport.reduce((s, entry) => s + parseDurationToMins(entry.duration), 0)
  const totalTransportCostFromItems = allTransport.reduce((s, entry) => s + storedPlnCost(entry), 0)
  const totalTransportCost = categoryTotals.transport ?? totalTransportCostFromItems

  const transportByType: Record<string, any[]> = {}
  for (const entry of allTransport) {
    const tp = entry._tp
    if (!transportByType[tp]) transportByType[tp] = []
    transportByType[tp].push(entry)
  }
  const topTransportTypes = Object.entries(transportByType)
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, 2)

  // Mini map routes — wszystkie transporty, GPS gdzie dostępne.
  // Sourced from the shared TRANSPORT_CONFIG so this mini-map, the full world
  // map, and transport detail popups all agree on one color per type.
  const TYPE_COLORS: Record<string, string> = Object.fromEntries(
    Object.entries(TRANSPORT_CONFIG).map(([type, cfg]) => [type, cfg.color])
  )
  const miniMapRoutes: MapRoute[] = [
    ...(mapData?.flights ?? [])
      .filter((f: any) => f.from?.coordinates && f.to?.coordinates)
      .map((f: any) => ({
        from: f.from.coordinates as [number, number],
        to: f.to.coordinates as [number, number],
        gpsPoints: f.hasGPS ? (f.gpsCoordinates as [number, number][]) : undefined,
        color: TYPE_COLORS.flight,
      })),
    ...(mapData?.carTrips ?? [])
      .filter((c: any) => c.fromCoordinates && c.toCoordinates)
      .map((c: any) => ({
        from: c.fromCoordinates as [number, number],
        to: c.toCoordinates as [number, number],
        gpsPoints: c.hasGPS ? (c.gpsCoordinates as [number, number][]) : undefined,
        color: TYPE_COLORS.car,
      })),
    ...(mapData?.otherTransports ?? [])
      .filter((entry: any) => entry.fromCoordinates && entry.toCoordinates)
      .map((entry: any) => ({
        from: entry.fromCoordinates as [number, number],
        to: entry.toCoordinates as [number, number],
        gpsPoints: entry.hasGPS ? (entry.gpsCoordinates as [number, number][]) : undefined,
        color: TYPE_COLORS[entry.type] ?? '#718096',
      })),
  ]

  // Souvenirs (expenseItems.kind === "purchase")
  const souvenirsArr = (expenseItems as any[]).filter(e => e.kind === 'purchase')
  const totalSouvenirPln = souvenirsArr.reduce((s, sv) => s + storedPlnCost(sv), 0)
  const avgSouvenirPln = souvenirsArr.length > 0 ? totalSouvenirPln / souvenirsArr.length : 0
  const souvenirByType: Record<string, { count: number; total: number }> = {}
  for (const sv of souvenirsArr) {
    const tp = sv.category || 'inne'
    if (!souvenirByType[tp]) souvenirByType[tp] = { count: 0, total: 0 }
    souvenirByType[tp].count++
    souvenirByType[tp].total += storedPlnCost(sv)
  }

  // Accommodations
  const accs: any[] = accsWithPln.length > 0 ? accsWithPln : (travel.accommodation ?? [])
  const totalAccs = accs.length
  const photoIds = photos.map((p: Photo) => p.id)

  return (
    <div className="overview-grid">

      {/* ── 0. Trip summary: route, calendar, figures, cost split (collapsible) ── */}
      <div className="overview-full-width"><JourneyHero travelId={travelId} /></div>

      {/* ── 1. Trip Calendar ── */}
      <TripCalendar travel={travel} photos={photos} travelId={travelId} onPick={onPickDay} pinned={false} />

      {/* ── 2. Gallery + Mini Map ── */}
      {(photos.length > 0 || miniMapRoutes.length > 0) && (
        <div className={`overview-full-width gallery-map-container${photos.length === 0 || miniMapRoutes.length === 0 ? ' gallery-map-single' : ''}`}>
          {/* Gallery */}
          {photos.length > 0 && (
            <div className="gallery-section">
              <div className="photo-gallery-preview">
                {(photos.length > 12 ? photos.slice(0, 11) : photos).map((p: Photo) => (
                  <button key={p.id} type="button" className="photo-preview-item" onClick={() => openLightbox(p.id, photoIds)}>
                    <QueuedImage
                      src={imgUrl(p.thumbnailPath ?? p.imagePath)}
                      alt={p.description ?? p.location ?? ''}
                    />
                    <div className="photo-preview-overlay">
                      <Camera size={16} />
                    </div>
                    {(p.location || p.description) && (
                      <div className="photo-preview-tag">
                        <MapPin size={10} /> {p.location || p.description}
                      </div>
                    )}
                  </button>
                ))}
                {photos.length > 12 && (
                  <button type="button" className="photo-preview-item photo-preview-more" onClick={onOpenPhotos}>
                    <div className="photo-preview-more-content">
                      <Camera size={22} />
                      <span>+{photos.length - 11}</span>
                      <div style={{ fontSize: '0.7rem', marginTop: 2, opacity: 0.8 }}>{t('więcej zdjęć')}</div>
                    </div>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Mini map */}
          {miniMapRoutes.length > 0 && (
            <div className="map-section">
              <TravelMiniMap routes={miniMapRoutes} />
            </div>
          )}
        </div>
      )}

      {/* ── 3. Budget (2/3) ── */}
      {expenses.length > 0 && (
        <div className={`info-section ${accs.length > 0 ? 'overview-two-cols' : 'overview-full-width'} budget-enhanced-section`}>
          <div className="info-section-title">
            <Wallet size={16} /> {t('Budżet')}
          </div>

          {/* 3 stat cards */}
          <div className="global-stats" style={{ marginBottom: '1rem' }}>
            <div className="stat-card gradient-secondary">
              <div className="stat-emoji"><Wallet /></div>
              <div className="stat-content">
                <div className="stat-value">{formatCurrency(totalPln)}</div>
                <div className="stat-label">{t('{currency} wydano', { currency: MAIN })}</div>
              </div>
            </div>
            <div className="stat-card gradient-primary">
              <div className="stat-emoji"><Calendar /></div>
              <div className="stat-content">
                <div className="stat-value">{formatCurrency(avgPerDay)} × {durationDays}</div>
                <div className="stat-label">{t('Średnia dzienna × Dni')}</div>
              </div>
            </div>
            <div className="stat-card gradient-tertiary">
              <div className="stat-emoji"><CreditCard /></div>
              <div className="stat-content">
                <div className="stat-value">{expenses.length}</div>
                <div className="stat-label">{t('Liczba wydatków')}</div>
              </div>
            </div>
          </div>

          {/* Two columns: top expenses | donut chart */}
          <div className="budget-two-columns">
            {/* Left: top expenses */}
            {topExpenses.length > 0 && (
              <div className="budget-column-left">
                <div className="budget-section-subtitle">
                  <Trophy size={13} /> {t('Największe wydatki')}
                </div>
                <div className="budget-expenses-list">
                  {topExpenses.map((exp: any, idx: number) => {
                    const cfg = catCfg(exp.category)
                    return (
                      <div key={exp.id ?? idx} className="budget-expense-item">
                        <div className="budget-expense-rank">#{idx + 1}</div>
                        <div className="budget-expense-icon" style={{ color: cfg.color }}><MetricIcon icon={cfg.icon} /></div>
                        <div className="budget-expense-details">
                          <div className="budget-expense-name">{exp.name}</div>
                          <div className="budget-expense-meta">
                            {exp.location && <span><MapPin size={10} /> {exp.location}</span>}
                            {exp.date && <span>{formatDate(exp.date)}</span>}
                          </div>
                        </div>
                        <div className="budget-expense-amount">
                          {exp.currency && exp.currency !== MAIN
                            ? `${formatCurrency(exp.amount, exp.currency)} (≈ ${formatCurrency(exp.amountPln)})`
                            : formatCurrency(exp.amountPln ?? exp.amount)
                          }
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {/* Right: donut chart + legend */}
            {sortedCategories.length > 0 && (
              <div className="budget-column-right">
                <div className="budget-section-subtitle">
                  {t('Wydatki według kategorii')}
                </div>
                <DonutChart total={totalPln} segments={chartSegments} />
                <div className="budget-category-legend">
                  {sortedCategories.map(([cat, amount]) => {
                    const cfg = catCfg(cat)
                    const pct = totalPln > 0 ? ((amount / totalPln) * 100).toFixed(1) : '0'
                    return (
                      <div key={cat} className="budget-legend-item">
                        <div className="budget-legend-color" style={{ background: cfg.color }} />
                        <div className="budget-legend-content">
                          <div className="budget-legend-label"><MetricIcon icon={cfg.icon} size={12} /> {cfg.label}</div>
                          <div className="budget-legend-value">
                            {formatCurrency(amount)}
                            <span className="budget-legend-percent"> ({pct}%)</span>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── 4. Accommodation Slider (1/3) ── */}
      {accs.length > 0 && (
        <div className={`accommodation-section ${expenses.length > 0 ? '' : 'overview-full-width'}`}>
          <div className="accommodations-slider-container">
            <div className="accommodations-slider">
              <AccommodationCard acc={accs[accSlide]} />
            </div>
          </div>

          {totalAccs > 1 && (
            <div className="accommodation-slider-controls">
              <button
                className="accommodation-slider-nav"
                onClick={() => setAccSlide(s => Math.max(0, s - 1))}
                disabled={accSlide === 0}
              >
                <ChevronLeft size={16} />
              </button>
              <div className="accommodation-counter">
                <span className="accommodation-current">{accSlide + 1}</span>
                <span className="accommodation-separator">/</span>
                <span className="accommodation-total">{totalAccs}</span>
              </div>
              <div className="accommodation-slider-dots">
                {accs.map((_: any, i: number) => (
                  <button
                    key={i}
                    className={`accommodation-dot${i === accSlide ? ' active' : ''}`}
                    onClick={() => setAccSlide(i)}
                  />
                ))}
              </div>
              <button
                className="accommodation-slider-nav"
                onClick={() => setAccSlide(s => Math.min(totalAccs - 1, s + 1))}
                disabled={accSlide === totalAccs - 1}
              >
                <ChevronRight size={16} />
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── 5. Transport Summary (2/3) ── */}
      {allTransport.length > 0 && (
        <div className={`info-section ${souvenirsArr.length > 0 ? 'overview-two-cols' : 'overview-full-width'} transport-summary-card-enhanced`}>
          <div className="info-section-title">
            <Route size={16} /> {t('Transport')}
          </div>

          <div className="global-stats" style={{ marginBottom: '1rem' }}>
            {totalKm > 0 && (
              <div className="stat-card gradient-primary">
                <div className="stat-emoji"><Ruler /></div>
                <div className="stat-content">
                  <div className="stat-value">{formatDistance(totalKm)}</div>
                  <div className="stat-label">{t('Kilometrów')}</div>
                </div>
              </div>
            )}
            {totalMins > 0 && (
              <div className="stat-card gradient-secondary">
                <div className="stat-emoji"><Clock /></div>
                <div className="stat-content">
                  <div className="stat-value">{formatDuration(totalMins)}</div>
                  <div className="stat-label">{t('W drodze')}</div>
                </div>
              </div>
            )}
            {totalTransportCost > 0 && (
              <div className="stat-card gradient-tertiary">
                <div className="stat-emoji"><CreditCard /></div>
                <div className="stat-content">
                  <div className="stat-value">{formatCurrency(totalTransportCost)}</div>
                  <div className="stat-label">{t('Koszt transportu')}</div>
                </div>
              </div>
            )}
            <div className="stat-card gradient-quaternary">
              <div className="stat-emoji"><Route /></div>
              <div className="stat-content">
                <div className="stat-value">{allTransport.length}</div>
                <div className="stat-label">{t('Przejazdów')}</div>
              </div>
            </div>
          </div>

          {topTransportTypes.length > 0 && (
            <div className="transport-types-section">
              <div className="transport-types-grid">
                {topTransportTypes.map(([type, items]) => {
                  const cfg = TRANSPORT_CFG[type] ?? { icon: Route, label: type, color: '#718096' }
                  const typeKm = items.reduce((s: number, entry: any) => s + (entry.distance ?? 0), 0)
                  const typeCost = items.reduce((s: number, entry: any) => s + storedPlnCost(entry), 0)
                  return (
                    <div key={type} className="transport-type-card">
                      <div className="transport-type-header">
                        <div className="transport-type-icon-wrapper" style={{ background: cfg.color }}>
                          <MetricIcon icon={cfg.icon} size={16} />
                        </div>
                        <div className="transport-type-info">
                          <div className="transport-type-name">{cfg.label}</div>
                          <div className="transport-type-count">{items.length} {tn(items.length, 'przejazd', 'przejazdy', 'przejazdów')}</div>
                        </div>
                      </div>
                      <div className="transport-type-stats">
                        {typeKm > 0 && (
                          <div className="transport-type-stat">
                            <Ruler size={11} /> <span>{formatDistance(typeKm)}</span>
                          </div>
                        )}
                        {typeCost > 0 && (
                          <div className="transport-type-stat">
                            <CreditCard size={11} /> <span>{formatCurrency(typeCost)}</span>
                          </div>
                        )}
                      </div>
                      <div className="transport-type-items">
                        {items
                          .sort((a: any, b: any) => (b.distance ?? 0) - (a.distance ?? 0))
                          .slice(0, 3)
                          .map((item: any, i: number) => {
                            const from = item.from?.city ?? item.from ?? '?'
                            const to   = item.to?.city   ?? item.to   ?? '?'
                            return (
                              <div key={i} className="transport-item-preview">
                                <div className="transport-item-route">{from} → {to}</div>
                                {item.distance > 0 && (
                                  <div className="transport-item-distance">{formatDistance(item.distance)}</div>
                                )}
                              </div>
                            )
                          })}
                        {items.length > 3 && (
                          <div className="transport-type-more">+{items.length - 3} {t('więcej')}</div>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── 6. Souvenirs ── */}
      {souvenirsArr.length > 0 && (
        <div className={`info-section ${allTransport.length > 0 ? '' : 'overview-full-width'} souvenirs-card-enhanced`}>
          <div className="info-section-title">
            <Gift size={16} /> {t('Zakupy')}
          </div>

          <div className="global-stats" style={{ marginBottom: '1rem' }}>
            <div className="stat-card gradient-secondary">
              <div className="stat-emoji"><Gift /></div>
              <div className="stat-content">
                <div className="stat-value">{formatCurrency(totalSouvenirPln)}</div>
                <div className="stat-label">{t('{currency} wydano', { currency: MAIN })}</div>
              </div>
            </div>
            <div className="stat-card gradient-tertiary">
              <div className="stat-emoji"><Calculator /></div>
              <div className="stat-content">
                <div className="stat-value">{formatCurrency(avgSouvenirPln)}</div>
                <div className="stat-label">{t('{currency} średnio', { currency: MAIN })}</div>
              </div>
            </div>
          </div>

          <div className="souvenirs-categories-grid">
            {Object.entries(souvenirByType).map(([type, { count, total }]) => {
              const CategoryIcon = purchaseCategoryIcon(type)
              return (
                <div key={type} className="souvenir-category-card">
                  <span className="souvenir-category-icon" aria-hidden="true"><CategoryIcon size={15} /></span>
                  <div className="souvenir-category-name">
                    {type.charAt(0).toUpperCase() + type.slice(1)}
                  </div>
                  <div className="souvenir-category-count">{count} {t('szt.')}</div>
                  <div className="souvenir-category-value">{formatCurrency(total)}</div>
                </div>
              )
            })}
          </div>
        </div>
      )}

    </div>
  )
}
