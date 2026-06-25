import { useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { publicApi } from '../api/sharing'
import { imgUrl } from '../utils/imageUrl'
import { formatDateRange, pluralize, formatDistance } from '../utils/formatters'
import { Calendar, MapPin, Globe, Camera, Plane, Car, TrendingUp } from 'lucide-react'
import { withBase } from '../config/env'

function StatChip({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 5,
      padding: '5px 10px', borderRadius: 99,
      background: 'rgba(255,255,255,0.12)', color: 'rgba(255,255,255,0.9)',
      fontSize: '0.8rem', fontWeight: 600, backdropFilter: 'blur(4px)',
    }}>
      {icon}
      {label}
    </span>
  )
}

export default function PublicTravelPage() {
  const { token } = useParams<{ token: string }>()

  const { data: travel, isLoading, error } = useQuery({
    queryKey: ['public', 'travel', token],
    queryFn: () => publicApi.getTravel(token!),
    enabled: !!token,
    retry: false,
  })

  const { data: photos = [] } = useQuery<any[]>({
    queryKey: ['public', 'photos', token],
    queryFn: () => publicApi.getPhotos(token!),
    enabled: !!token && !!travel,
    retry: false,
  })

  const { data: transport } = useQuery<any>({
    queryKey: ['public', 'transport', token],
    queryFn: () => publicApi.getTransport(token!),
    enabled: !!token && !!travel,
    retry: false,
  })

  if (isLoading) {
    return (
      <div style={{ minHeight: '100vh', background: '#0f172a', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ width: 40, height: 40, border: '4px solid rgba(99,102,241,0.3)', borderTopColor: '#6366f1', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
      </div>
    )
  }

  if (error || !travel) {
    const status = (error as any)?.response?.status
    return (
      <div style={{ minHeight: '100vh', background: '#0f172a', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 16, padding: 24 }}>
        <div style={{ fontSize: 48 }}>{status === 410 ? '⏰' : '🔗'}</div>
        <div style={{ color: '#f1f5f9', fontSize: '1.25rem', fontWeight: 700, textAlign: 'center' }}>
          {status === 410 ? 'Link wygasł' : 'Link nie istnieje'}
        </div>
        <div style={{ color: '#94a3b8', fontSize: '0.9rem', textAlign: 'center' }}>
          {status === 410
            ? 'Ten link udostępnienia wygasł. Poproś właściciela o nowy.'
            : 'Ten link nie istnieje lub został usunięty.'}
        </div>
        <a
          href={withBase('/')}
          style={{ marginTop: 8, color: '#6366f1', fontSize: '0.875rem', textDecoration: 'none', fontWeight: 600 }}
        >
          ← Podróżownik
        </a>
      </div>
    )
  }

  const durationDays = (travel.endDate && travel.startDate)
    ? Math.max(0, Math.floor((new Date(travel.endDate).getTime() - new Date(travel.startDate).getTime()) / 86400000) + 1)
    : 0

  const flightsCount = transport?.flights?.length ?? 0
  const carTripsCount = transport?.carTrips?.length ?? 0
  const totalKm = [
    ...(transport?.flights ?? []),
    ...(transport?.carTrips ?? []),
    ...(transport?.other ?? []),
  ].reduce((s: number, item: any) => s + (item.distance ?? 0), 0)

  const coverSrc = imgUrl(travel.coverImage) ?? imgUrl(travel['cover-thumbnail'])

  return (
    <div style={{ minHeight: '100vh', background: '#0f172a', color: '#f1f5f9', fontFamily: 'system-ui, -apple-system, sans-serif' }}>

      {/* Hero */}
      <div style={{ position: 'relative', height: '56vh', minHeight: 300, overflow: 'hidden' }}>
        {coverSrc ? (
          <img
            src={coverSrc}
            alt={travel.name}
            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
          />
        ) : (
          <div style={{ width: '100%', height: '100%', background: 'linear-gradient(135deg, #1e3a5f, #4f46e5)' }} />
        )}

        {/* Gradient overlay */}
        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(15,23,42,0.95) 0%, rgba(15,23,42,0.3) 60%, rgba(15,23,42,0.1) 100%)' }} />

        {/* Branding top-left */}
        <div style={{
          position: 'absolute', top: 16, left: 16, display: 'flex', alignItems: 'center', gap: 8,
          background: 'rgba(15,23,42,0.6)', backdropFilter: 'blur(8px)',
          borderRadius: 10, padding: '6px 12px', border: '1px solid rgba(255,255,255,0.1)',
        }}>
          <img src={withBase('/favicon.svg')} alt="Podróżownik" style={{ width: 20, height: 20, borderRadius: 4 }} />
          <span style={{ color: 'rgba(255,255,255,0.8)', fontSize: '0.8rem', fontWeight: 600 }}>Podróżownik</span>
        </div>

        {/* Content bottom */}
        <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, padding: '0 24px 24px' }}>
          {travel.countries?.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
              {(travel.countries as string[]).map((c: string) => (
                <span key={c} style={{ padding: '3px 10px', borderRadius: 99, background: 'rgba(99,102,241,0.35)', color: '#c7d2fe', fontSize: '0.75rem', fontWeight: 600, backdropFilter: 'blur(4px)' }}>
                  {c}
                </span>
              ))}
            </div>
          )}

          <h1 style={{ margin: '0 0 8px', fontSize: 'clamp(1.5rem, 4vw, 2.5rem)', fontWeight: 800, lineHeight: 1.1, color: '#fff', textShadow: '0 2px 8px rgba(0,0,0,0.3)' }}>
            {travel.name}
          </h1>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
            {travel.startDate && (
              <StatChip icon={<Calendar size={13} />} label={formatDateRange(travel.startDate, travel.endDate)} />
            )}
            {durationDays > 0 && (
              <StatChip icon={<MapPin size={13} />} label={pluralize(durationDays, 'dzień', 'dni', 'dni')} />
            )}
            {travel.countries?.length > 0 && (
              <StatChip icon={<Globe size={13} />} label={`${travel.countries.length} ${travel.countries.length === 1 ? 'kraj' : 'krajów'}`} />
            )}
            {photos.length > 0 && (
              <StatChip icon={<Camera size={13} />} label={`${photos.length} zdjęć`} />
            )}
            {flightsCount > 0 && (
              <StatChip icon={<Plane size={13} />} label={`${flightsCount} ${flightsCount === 1 ? 'lot' : 'lotów'}`} />
            )}
            {carTripsCount > 0 && (
              <StatChip icon={<Car size={13} />} label={`${carTripsCount} przejazdów`} />
            )}
            {totalKm > 0 && (
              <StatChip icon={<TrendingUp size={13} />} label={formatDistance(totalKm)} />
            )}
          </div>
        </div>
      </div>

      {/* Body */}
      <div style={{ maxWidth: 960, margin: '0 auto', padding: '32px 24px' }}>

        {/* Description */}
        {travel.description && (
          <p style={{ color: '#cbd5e1', fontSize: '0.95rem', lineHeight: 1.75, marginBottom: 32, borderLeft: '3px solid #6366f1', paddingLeft: 16 }}>
            {travel.description}
          </p>
        )}

        {/* Participants */}
        {travel.participants?.length > 0 && (
          <div style={{ marginBottom: 32, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ color: '#94a3b8', fontSize: '0.85rem' }}>👥 Uczestnicy:</span>
            {(travel.participants as string[]).map((p: string) => (
              <span key={p} style={{ padding: '4px 12px', borderRadius: 99, background: '#1e293b', border: '1px solid #334155', color: '#cbd5e1', fontSize: '0.8rem', fontWeight: 500 }}>
                {p}
              </span>
            ))}
          </div>
        )}

        {/* Photo grid */}
        {photos.length > 0 && (
          <div style={{ marginBottom: 40 }}>
            <h2 style={{ color: '#f1f5f9', fontSize: '1.1rem', fontWeight: 700, marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Camera size={18} style={{ color: '#6366f1' }} />
              Zdjęcia <span style={{ color: '#64748b', fontWeight: 400, fontSize: '0.875rem' }}>({photos.length})</span>
            </h2>
            <div style={{ columns: 'auto 200px', gap: 8 }}>
              {photos.map((photo: any) => {
                const src = imgUrl(photo.thumbnailPath ?? photo.imagePath)
                if (!src) return null
                return (
                  <div key={photo.id} style={{ breakInside: 'avoid', marginBottom: 8, borderRadius: 10, overflow: 'hidden', background: '#1e293b' }}>
                    <img
                      src={src}
                      alt={photo.description ?? ''}
                      loading="lazy"
                      style={{ width: '100%', display: 'block', borderRadius: 10 }}
                    />
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* Cities */}
        {travel.odwiedzone_miasta?.length > 0 && (
          <div style={{ marginBottom: 32 }}>
            <h2 style={{ color: '#f1f5f9', fontSize: '1.1rem', fontWeight: 700, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
              <MapPin size={18} style={{ color: '#6366f1' }} />
              Odwiedzone miasta
            </h2>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {(travel.odwiedzone_miasta as string[]).map((city: string) => (
                <span key={city} style={{ padding: '5px 14px', borderRadius: 99, background: '#1e293b', border: '1px solid #334155', color: '#94a3b8', fontSize: '0.8rem' }}>
                  {city}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <div style={{ textAlign: 'center', padding: '24px', borderTop: '1px solid #1e293b', color: '#475569', fontSize: '0.8rem' }}>
        Udostępnione przez{' '}
        <a href={withBase('/')} style={{ color: '#6366f1', textDecoration: 'none', fontWeight: 600 }}>
          Podróżownik
        </a>
      </div>

      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
      `}</style>
    </div>
  )
}
