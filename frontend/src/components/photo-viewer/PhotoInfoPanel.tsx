import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { MapContainer, TileLayer, CircleMarker } from '../../lib/leaflet-react'
import {
  Aperture, MapPin, Tag, Users, Copy, Check, ExternalLink,
  Luggage, Compass,
} from '../icons/symbols'
import type { Photo } from '../../types'
import { useMapTiles } from '../../hooks/useMapTiles'
import { parseCoordinates } from '../../utils/photoCoords'
import { useUIStore } from '../../stores/uiStore'
import Histogram from './Histogram'
import AppIcon, { type AppIconName } from '../icons/AppIcon'
import { photosApi } from '../../api'
import type { PhotoLinkKind, PhotoLinkedRecord, PhotoLinks } from '../../types/photoLinks'
import { openEntityInNewTab, useEntityModal, type EntityKind } from '../../stores/entityModalStore'
import { formatDate } from '../../utils/formatters'
import { locale, t } from '../../i18n'

/** Shape returned by GET /api/photos/{id}/exif — every key optional. */
export interface PhotoExif {
  available: boolean
  source?: 'upload' | 'library'
  mediaType?: 'photo' | 'video'
  /** an upload whose file lost its EXIF: the parameters come from this NAS original */
  borrowedFrom?: string
  file?: {
    name?: string; sizeBytes?: number; extension?: string; format?: string; formatDescription?: string
    width?: number; height?: number; megapixels?: number; aspect?: string; colorMode?: string
    bitDepth?: number; frames?: number; progressive?: boolean; dpi?: number; iccProfile?: string; jpegQuality?: number
  }
  camera?: {
    make?: string; model?: string; camera?: string; lens?: string; lensMake?: string; lensRange?: string
    bodySerial?: string; lensSerial?: string; software?: string; owner?: string; sensing?: string
  }
  exposure?: {
    exposureTime?: number; shutter?: string; fNumber?: number; iso?: number; focalLength?: number
    focalLength35?: number; cropFactor?: number; exposureBias?: number; ev100?: number; program?: string
    metering?: string; flash?: { fired: boolean; label: string }; whiteBalance?: string; lightSource?: string
    exposureMode?: string; scene?: string; subjectDistance?: number; digitalZoom?: number; brightness?: number
    contrast?: string; saturation?: string; sharpness?: string
  }
  time?: { original?: string; digitized?: string; modified?: string; offset?: string; subsec?: string }
  image?: { orientation?: string; colorSpace?: string; description?: string; artist?: string; copyright?: string; userComment?: string; uniqueId?: string }
  gps?: {
    lat?: number; lon?: number; altitude?: number; direction?: number; directionRef?: string
    speedKmh?: number; timestamp?: string; accuracy?: number; satellites?: string
  }
}

// ── formatting ────────────────────────────────────────────────────────────────

const nf = (v: number, digits = 1) => v.toLocaleString(locale, { maximumFractionDigits: digits })

export function formatBytes(n?: number): string | undefined {
  if (n == null) return undefined
  if (n < 1024) return `${n} B`
  if (n < 1024 ** 2) return `${nf(n / 1024, 0)} KB`
  if (n < 1024 ** 3) return `${nf(n / 1024 ** 2, 1)} MB`
  return `${nf(n / 1024 ** 3, 2)} GB`
}

const MONTHS = [t('stycznia'), t('lutego'), t('marca'), t('kwietnia'), t('maja'), t('czerwca'), t('lipca'), t('sierpnia'), t('września'), t('października'), t('listopada'), t('grudnia')]
const WEEKDAYS = [t('niedziela'), t('poniedziałek'), t('wtorek'), t('środa'), t('czwartek'), t('piątek'), t('sobota')]

/** "2025-07-14T18:22:05" → { day: "14 lipca 2025", weekday: "poniedziałek", time: "18:22:05" } */
export function splitStamp(stamp?: string, time?: string) {
  if (!stamp) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}:\d{2}(?::\d{2})?))?/.exec(stamp)
  if (!m) return null
  const [, y, mo, d, entry] = m
  const date = new Date(Number(y), Number(mo) - 1, Number(d))
  return {
    day: `${Number(d)} ${MONTHS[Number(mo) - 1]} ${y}`,
    weekday: WEEKDAYS[date.getDay()],
    dayNum: Number(d),
    monthShort: date.toLocaleDateString(locale, { month: 'short' }).replace('.', ''),
    year: y,
    time: entry || time || undefined,
  }
}

/** "+02:00" for a zone at a wall time (taken as UTC: off only across a clock change). */
function zoneOffset(zone?: string | null, wall?: string): string | undefined {
  if (!zone || !wall || wall.length < 16) return undefined
  try {
    const part = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' })
      .formatToParts(new Date(`${wall.slice(0, 19).replace(' ', 'T')}Z`)).find(x => x.type === 'timeZoneName')?.value
    return !part ? undefined : part === 'GMT' ? '+00:00' : part.replace('GMT', '')
  } catch { return undefined }
}

const compassPoint = (deg: number) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(deg / 45) % 8]

const DATE_SOURCE: Record<string, string> = {
  folder: 'z nazwy folderu dnia', month: t('z folderu miesiąca'), filename: 'z nazwy pliku', exif: 'z EXIF', mtime: 'z daty modyfikacji pliku',
}

// ── small pieces ──────────────────────────────────────────────────────────────

/** One fact, drawn like the fields of the record modals (transport, stay,
 *  activity): an icon and a small label over the value. */
function Field({ label, value, hint, wide, mono, icon = 'info' }: {
  label: string; value?: React.ReactNode; hint?: React.ReactNode; wide?: boolean; mono?: boolean; icon?: AppIconName
}) {
  if (value == null || value === '' || value === false) return null
  return (
    <div className={`expense-modal-field pv-field${wide ? ' pv-field-wide' : ''}`}>
      <div className="expense-modal-field-label"><AppIcon name={icon} size={12} />{label}</div>
      <div className={`expense-modal-field-value${mono ? ' pv-mono' : ''}`}>{value}</div>
      {hint && <div className="pv-field-hint">{hint}</div>}
    </div>
  )
}

// ── the record the photo is pinned to ─────────────────────────────────────────
const LINK_ICON: Record<PhotoLinkKind, AppIconName> = { flight: 'plane', transport: 'train', carTrip: 'car', activity: 'attraction', purchase: 'store', stay: 'bed' }
const LINK_LABEL: Record<PhotoLinkKind, string> = {
  flight: t('Lot'), transport: t('Przejazd'), carTrip: t('Samochód'), activity: t('Aktywność'), purchase: t('Zakup'), stay: t('Nocleg'),
}
const ENTITY_KIND: Record<PhotoLinkKind, EntityKind> = {
  flight: 'transport', transport: 'transport', carTrip: 'transport', activity: 'activity', purchase: 'purchase', stay: 'accommodation',
}

function LinkedRecord({ rec }: { rec: PhotoLinkedRecord }) {
  const day = rec.kind === 'stay' && rec.at && rec.until
    ? `${formatDate(rec.at.slice(0, 10), 'd MMM')} – ${formatDate(rec.until.slice(0, 10), 'd MMM')}`
    : rec.at ? formatDate(rec.at.slice(0, 10), 'd MMM') : ''
  const time = rec.kind !== 'stay' && rec.at.length > 10 ? `${rec.at.slice(11, 16)}${rec.until ? `–${rec.until}` : ''}` : ''
  const open = () => {
    // in a new tab, on the trip's timeline, so the viewer stays where it is
    const entity = {
      kind: ENTITY_KIND[rec.kind], record: rec.record,
      travelId: rec.travelId ?? undefined, travelName: rec.travelName ?? undefined,
    }
    if (openEntityInNewTab(entity, rec.travelId ? `/travel/${rec.travelId}/journey` : '/transport')) return
    // no localStorage: the record modals sit under the viewer, close it first
    useUIStore.getState().closeLightbox()
    useEntityModal.getState().openEntity(entity)
  }
  return (
    <button type="button" className="pv-trip pv-linked" onClick={open} title={t('Otwórz szczegóły wpisu w nowej karcie')}>
      <span className="pv-trip-icon"><AppIcon name={LINK_ICON[rec.kind]} size={20} /></span>
      <span className="pv-trip-text">
        <small>{t('Przypięte do: {kind}', { kind: LINK_LABEL[rec.kind].toLocaleLowerCase(locale) })}</small>
        <strong>{rec.title || LINK_LABEL[rec.kind]}</strong>
        {(rec.detail || day || time) && <em>{[rec.detail, [day, time].filter(Boolean).join(' · ')].filter(Boolean).join(' · ')}</em>}
      </span>
      <ExternalLink size={14} className="pv-trip-go" />
    </button>
  )
}

/** One block of the panel: no heading (the fields carry their own labels), a
 *  thin rule above; `title` names it for screen readers, `aside` (copy, loading)
 *  sits in its top-right corner. */
function Section({ title, aside, children }: { title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="pv-section" aria-label={title}>
      {aside && <span className="pv-section-aside">{aside}</span>}
      {children}
    </section>
  )
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false)
  return (
    <button
      type="button"
      className="pv-mini-btn"
      title={label}
      aria-label={label}
      onClick={() => {
        navigator.clipboard?.writeText(text).then(() => {
          setDone(true)
          window.setTimeout(() => setDone(false), 1400)
        }).catch(() => {})
      }}
    >
      {done ? <Check size={13} /> : <Copy size={13} />}
    </button>
  )
}

function MiniMap({ coordinates }: { coordinates: [number, number] }) {
  const provider = useMapTiles()
  return (
    <MapContainer center={coordinates} zoom={14} className="pv-map-leaflet" zoomControl={false} attributionControl={false} scrollWheelZoom={false}>
      <TileLayer key={provider.key} url={provider.url} attribution={provider.attribution} />
      <CircleMarker center={coordinates} radius={8} pathOptions={{ color: '#fff', weight: 3, fillColor: '#cf6a2e', fillOpacity: 1 }} />
    </MapContainer>
  )
}

// ── panel ─────────────────────────────────────────────────────────────────────

export default function PhotoInfoPanel({
  photo, exif, exifLoading, travelName, histogramSrc, displayed,
}: {
  photo: Photo
  exif?: PhotoExif
  exifLoading: boolean
  travelName?: string
  /** Small same-origin copy of the frame for the histogram. */
  histogramSrc?: string
  /** Size of the bitmap actually shown, when it differs from the file (preview fallback). */
  displayed?: { w: number; h: number } | null
}) {
  const isVideo = photo.mediaType === 'video'
  const isLibrary = photo.source === 'library'
  const ex = exif?.exposure ?? {}
  const cam = exif?.camera ?? {}
  const file = exif?.file ?? {}
  const gps = exif?.gps ?? {}
  const img = exif?.image ?? {}
  const entry = exif?.time ?? {}

  // The file is the primary source; the record fills in what the file lost
  // (older uploads were recompressed without EXIF) or what a person typed.
  const camera = cam.camera || photo.camera
  const lens = cam.lens || photo.lens
  const aperture = ex.fNumber ? `f/${nf(ex.fNumber)}` : photo.aperture
  const shutter = ex.shutter || (photo.shutterSpeed ? `${photo.shutterSpeed}${/s$/.test(photo.shutterSpeed) ? '' : ' s'}` : undefined)
  const iso = ex.iso ?? photo.iso
  const focal = ex.focalLength ? `${nf(ex.focalLength)} mm` : photo.focalLength?.replace(/(\d)mm$/, '$1 mm')
  const width = file.width ?? photo.width ?? undefined
  const height = file.height ?? photo.height ?? undefined

  const parsed = parseCoordinates(photo.coordinates)
  const recordCoords = parsed && parsed.every(Number.isFinite) ? parsed : null
  const coords: [number, number] | null = recordCoords ?? (gps.lat != null && gps.lon != null ? [gps.lat, gps.lon] : null)
  const coordText = coords ? `${coords[0].toFixed(6)}, ${coords[1].toFixed(6)}` : ''

  // the time at the place (the server turns the camera's Polish clock into it);
  // the camera's own clock is shown apart when it says something else
  const placeStamp = photo.date && photo.date.length > 10 ? photo.date : photo.date && photo.time ? `${photo.date}T${photo.time}` : undefined
  const shownStamp = placeStamp || entry.original || photo.date || undefined
  const taken = splitStamp(shownStamp, photo.time)
  const offset = placeStamp ? zoneOffset(photo.timezone, placeStamp) : entry.offset
  const cameraClock = entry.original && placeStamp && entry.original.slice(0, 16) !== placeStamp.replace(' ', 'T').slice(0, 16)
    ? `${entry.original.replace('T', ' ').slice(0, 16)}${entry.offset ? ` (UTC${entry.offset})` : ''}` : undefined
  const dateFromFolderOnly = isLibrary && (photo.dateSource === 'folder' || photo.dateSource === 'month') && !entry.original

  const triangle = [
    aperture && { k: t('Przysłona'), v: aperture },
    shutter && { k: t('Czas'), v: shutter },
    iso && { k: 'ISO', v: String(iso) },
    focal && { k: t('Ogniskowa'), v: focal },
  ].filter(Boolean) as Array<{ k: string; v: string }>

  // the same query (and key) as the metadata editor, so a new link shows at once
  const linksQ = useQuery<PhotoLinks>({
    queryKey: ['photos', photo.id, 'links'],
    queryFn: () => photosApi.links(photo.id),
    staleTime: 60 * 1000,
    retry: false,
  })
  const linkedRecords = linksQ.data?.records ?? []

  const people = Array.isArray(photo.people) ? photo.people : []
  const tags = Array.isArray(photo.tags) ? photo.tags : []
  const title = photo.description || photo.location || photo.filename

  return (
    <aside className="pv-panel" aria-label={t('Informacje o zdjęciu')} onClick={e => e.stopPropagation()}>
      <header className="pv-panel-head">
        <h3 className="pv-title">{title}</h3>
        {photo.location && photo.location !== title && <p className="pv-place"><MapPin size={13} />{photo.location}</p>}
      </header>

      {taken && (
        <div className="pv-date" aria-label={t('Kiedy zrobiono')}>
          <div className="pv-date-leaf" aria-hidden="true">
            <span>{taken.monthShort}</span>
            <strong>{taken.dayNum}</strong>
          </div>
          <div className="pv-date-text">
            <span className="pv-date-day">{taken.weekday}, {taken.day}</span>
            {taken.time && !dateFromFolderOnly
              ? <span className="pv-date-time"><b>{taken.time.slice(0, 5)}</b>{offset && <small title={photo.timezone || undefined}>{t('UTC')}{offset}{photo.timezone ? ` · ${photo.timezone.split('/').pop()?.replace(/_/g, ' ')}` : ''}</small>}</span>
              : <span className="pv-date-note">{t('znany tylko dzień')}</span>}
            {cameraClock && <span className="pv-date-note">{t('zegar aparatu: {time}', { time: cameraClock })}</span>}
          </div>
        </div>
      )}

      {photo.travelId && (
        <Link to={`/travel/${photo.travelId}/photos`} className="pv-trip" target="_blank" rel="noopener">
          <span className="pv-trip-icon"><Luggage size={18} /></span>
          <span className="pv-trip-text">
            <small>{t('Podróż')}</small>
            <strong>{travelName || t('Podróż')}</strong>
          </span>
          <ExternalLink size={14} className="pv-trip-go" />
        </Link>
      )}

      {linkedRecords.map(rec => <LinkedRecord key={`${rec.kind}:${rec.id}`} rec={rec} />)}

      {!isVideo && triangle.length > 0 && (
        <div className="pv-exposure" role="group" aria-label={t('Parametry ekspozycji')}>
          {triangle.map(item => (
            <div key={item.k} className="pv-exposure-cell">
              <strong>{item.v}</strong>
              <span>{item.k}</span>
            </div>
          ))}
        </div>
      )}

      {(tags.length > 0 || people.length > 0) && (
        <div className="pv-tags">
          {tags.map(tag => <span key={`t-${tag}`} className="pv-chip pv-chip-accent"><Tag size={11} />{tag}</span>)}
          {people.map(p => <span key={`p-${p}`} className="pv-chip"><Users size={11} />{p}</span>)}
        </div>
      )}

      {!isVideo && (camera || lens || Object.keys(ex).length > 0) && (
        <Section title={t('Aparat i ekspozycja')}>
          <div className="expense-modal-grid pv-grid">
            <Field icon="camera" label={t('Aparat')} value={camera} wide hint={cam.make && cam.model && !camera?.includes(cam.make) ? cam.make : undefined} />
            <Field icon="camera" label={t('Obiektyw')} value={lens} wide hint={[cam.lensMake, cam.lensRange].filter(Boolean).join(' · ') || undefined} />
            <Field icon="camera" label={t('Ekw. ogniskowej 35 mm')} value={ex.focalLength35 ? `${ex.focalLength35} mm` : undefined} hint={ex.cropFactor && ex.cropFactor !== 1 ? `crop ×${nf(ex.cropFactor, 2)}` : undefined} />
            <Field icon="sun" label={t('Korekta ekspozycji')} value={ex.exposureBias != null ? `${ex.exposureBias > 0 ? '+' : ex.exposureBias < 0 ? '−' : '±'}${nf(Math.abs(ex.exposureBias), 2)} EV` : undefined} />
            <Field icon="sun" label={t('Wartość ekspozycji')} value={ex.ev100 != null ? `EV ${nf(ex.ev100)}` : undefined} hint={t('przeliczona na ISO 100')} />
            <Field icon="settings" label={t('Program')} value={ex.program} />
            <Field icon="settings" label={t('Tryb ekspozycji')} value={ex.exposureMode} />
            <Field icon="eye" label={t('Pomiar światła')} value={ex.metering} />
            <Field icon="wand" label={t('Lampa')} value={ex.flash?.label} />
            <Field icon="thermometer" label={t('Balans bieli')} value={ex.whiteBalance} hint={ex.lightSource} />
            <Field icon="photo" label={t('Scena')} value={ex.scene && ex.scene !== 'Standardowa' ? ex.scene : undefined} />
            <Field icon="distance" label={t('Odległość ostrzenia')} value={ex.subjectDistance ? `${nf(ex.subjectDistance, 2)} m` : undefined} />
            <Field icon="search" label={t('Zoom cyfrowy')} value={ex.digitalZoom ? `×${nf(ex.digitalZoom, 2)}` : undefined} />
            <Field icon="sun" label={t('Kontrast')} value={ex.contrast && ex.contrast !== 'Normalny' ? ex.contrast : undefined} />
            <Field icon="sun" label={t('Nasycenie')} value={ex.saturation && ex.saturation !== 'Normalny' ? ex.saturation : undefined} />
            <Field icon="eye" label={t('Wyostrzenie')} value={ex.sharpness && ex.sharpness !== 'Normalna' ? ex.sharpness : undefined} />
            <Field icon="settings" label={t('Oprogramowanie')} value={cam.software} wide />
            <Field icon="key" label={t('Nr seryjny korpusu')} value={cam.bodySerial} mono />
            <Field icon="key" label={t('Nr seryjny obiektywu')} value={cam.lensSerial} mono />
          </div>
        </Section>
      )}

      {!isVideo && histogramSrc && (
        <Section title={t('Histogram')}>
          <Histogram src={histogramSrc} />
        </Section>
      )}

      <Section
        title={t('Miejsce')}
        aside={coords ? <CopyButton text={coordText} label={t('Kopiuj współrzędne')} /> : undefined}
      >
        {coords ? (
          <>
            <div className="pv-map"><MiniMap coordinates={coords} /></div>
            <div className="expense-modal-grid pv-grid">
              <Field icon="pin" label={t('Współrzędne')} value={coordText} wide mono
                hint={isLibrary ? (photo.gpsSource === 'manual' ? t('wskazane ręcznie') : t('z GPS w pliku')) : recordCoords ? undefined : t('z GPS w pliku')} />
              <Field icon="move-vertical" label={t('Wysokość')} value={gps.altitude != null ? `${nf(gps.altitude, 0)} m n.p.m.` : undefined} />
              <Field icon="compass" label={t('Kierunek zdjęcia')} value={gps.direction != null ? <><Compass size={12} className="pv-inline-icon" style={{ transform: `rotate(${gps.direction - 45}deg)` }} />{nf(gps.direction, 0)}° {compassPoint(gps.direction)}</> : undefined} hint={gps.directionRef} />
              <Field icon="navigation" label={t('Prędkość')} value={gps.speedKmh ? `${nf(gps.speedKmh)} km/h` : undefined} />
              <Field icon="locate" label={t('Dokładność GPS')} value={gps.accuracy ? `± ${nf(gps.accuracy)} m` : undefined} />
            </div>
          </>
        ) : (
          <p className="pv-empty">{photo.location ? t('{location} — brak współrzędnych.', { location: photo.location }) : t('Brak informacji o miejscu.')}</p>
        )}
      </Section>

      <Section title={t('Czas')}>
        <div className="expense-modal-grid pv-grid">
          <Field icon="calendar" label={t('Wykonano')} value={taken ? `${taken.day}${taken.time && !dateFromFolderOnly ? `, ${taken.time}` : ''}` : undefined} wide
            hint={isLibrary && photo.dateSource ? DATE_SOURCE[photo.dateSource] : !placeStamp && entry.original ? t('z EXIF') : undefined} />
          <Field icon="clock" label={t('Strefa czasowa')} value={photo.timezone ? `${photo.timezone}${offset ? ` (UTC${offset})` : ''}` : offset ? `UTC${offset}` : undefined} />
          <Field icon="clock" label={t('Zegar aparatu')} value={cameraClock} hint={cameraClock ? t('przeliczono na czas miejscowy') : undefined} />
          <Field icon="clock" label={t('Zdigitalizowano')} value={entry.digitized && entry.digitized !== entry.original ? entry.digitized.replace('T', ' ') : undefined} />
          <Field icon="edit" label={t('Zmodyfikowano')} value={entry.modified && entry.modified !== entry.original ? entry.modified.replace('T', ' ') : undefined} />
          <Field icon="clock" label={t('Czas GPS (UTC)')} value={gps.timestamp ? gps.timestamp.replace('T', ' ').replace('Z', '') : undefined} />
        </div>
      </Section>

      <Section title={t('Plik')} aside={exifLoading ? <span className="pv-loading-dot" aria-label={t('Wczytywanie')} /> : undefined}>
        <div className="expense-modal-grid pv-grid">
          <Field icon="file" label={t('Nazwa')} value={photo.filename || file.name} wide mono hint={isLibrary ? photo.relPath : undefined} />
          {exif?.borrowedFrom && <Field icon="info" label={t('Parametry zdjęcia')} value={t('z oryginału na NAS')} wide hint={exif.borrowedFrom} />}
          <Field icon="maximize" label={t('Wymiary')} value={width && height ? `${width} × ${height} px` : undefined}
            hint={[file.megapixels ? `${nf(file.megapixels)} MP` : null, file.aspect].filter(Boolean).join(' · ') || undefined} />
          <Field icon="file" label={t('Rozmiar')} value={formatBytes(file.sizeBytes ?? photo.fileSize)} />
          <Field icon="file" label={t('Format')} value={file.format || file.extension} hint={file.formatDescription && file.formatDescription !== file.format ? file.formatDescription : undefined} />
          <Field icon="layers" label={t('Kolor')} value={[file.colorMode, file.bitDepth ? t('{bitDepth} bit/kanał', { bitDepth: file.bitDepth }) : null].filter(Boolean).join(' · ') || undefined} />
          <Field icon="layers" label={t('Przestrzeń barw')} value={img.colorSpace} />
          <Field icon="layers" label={t('Profil ICC')} value={file.iccProfile} wide />
          <Field icon="photo" label={t('Jakość JPEG')} value={file.jpegQuality ? `~${file.jpegQuality}` : undefined} hint={file.progressive ? 'progresywny' : undefined} />
          <Field icon="grid" label={t('Rozdzielczość')} value={file.dpi ? `${file.dpi} DPI` : undefined} />
          <Field icon="refresh" label={t('Orientacja w pliku')} value={img.orientation} />
          <Field icon="video" label={t('Klatki')} value={file.frames} />
          <Field icon="eye" label={t('Wyświetlany podgląd')} value={displayed ? `${displayed.w} × ${displayed.h} px` : undefined} hint={t('oryginał nie jest obsługiwany przez przeglądarkę')} wide />
        </div>
        {exif && !exif.available && !exifLoading && (
          <p className="pv-empty">{t('Plik jest teraz niedostępny')}{isLibrary ? ` ${t('— sprawdź, czy udział NAS jest podmontowany')}` : ''}. {t('Pokazuję dane zapisane w aplikacji.')}</p>
        )}
      </Section>

      {(img.artist || img.copyright || img.description || img.userComment || cam.owner) && (
        <Section title={t('Autor i opis w pliku')}>
          <div className="expense-modal-grid pv-grid">
            <Field icon="user-plus" label={t('Autor')} value={img.artist || cam.owner} />
            <Field icon="shield" label={t('Prawa autorskie')} value={img.copyright} />
            <Field icon="list" label={t('Opis w pliku')} value={img.description} wide />
            <Field icon="list" label={t('Komentarz')} value={img.userComment} wide />
          </div>
        </Section>
      )}

      {!isVideo && !exifLoading && exif?.available && !exif.camera && !exif.exposure && !photo.camera && (
        <p className="pv-empty pv-empty-boxed"><Aperture size={14} />{t('Plik nie zawiera danych EXIF z aparatu.')}</p>
      )}
    </aside>
  )
}
