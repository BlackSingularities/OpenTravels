import { useState } from 'react'
import { Link } from 'react-router-dom'
import { MapContainer, TileLayer, CircleMarker } from 'react-leaflet'
import {
  Camera, Aperture, MapPin, Calendar, Tag, Users, Copy, Check, ExternalLink,
  HardDrive, Luggage, Info, BarChart3, Compass,
} from 'lucide-react'
import type { Photo } from '../../types'
import { useMapTiles } from '../../hooks/useMapTiles'
import { parseCoordinates } from '../../utils/photoCoords'
import { useUIStore } from '../../stores/uiStore'
import Histogram from './Histogram'

/** Shape returned by GET /api/photos/{id}/exif — every key optional. */
export interface PhotoExif {
  available: boolean
  source?: 'upload' | 'library'
  mediaType?: 'photo' | 'video'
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

const nf = (v: number, digits = 1) => v.toLocaleString('pl-PL', { maximumFractionDigits: digits })

export function formatBytes(n?: number): string | undefined {
  if (n == null) return undefined
  if (n < 1024) return `${n} B`
  if (n < 1024 ** 2) return `${nf(n / 1024, 0)} KB`
  if (n < 1024 ** 3) return `${nf(n / 1024 ** 2, 1)} MB`
  return `${nf(n / 1024 ** 3, 2)} GB`
}

const MONTHS = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia']
const WEEKDAYS = ['niedziela', 'poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota']

/** "2025-07-14T18:22:05" → { day: "14 lipca 2025", weekday: "poniedziałek", time: "18:22:05" } */
export function splitStamp(stamp?: string, time?: string) {
  if (!stamp) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}:\d{2}(?::\d{2})?))?/.exec(stamp)
  if (!m) return null
  const [, y, mo, d, t] = m
  const date = new Date(Number(y), Number(mo) - 1, Number(d))
  return {
    day: `${Number(d)} ${MONTHS[Number(mo) - 1]} ${y}`,
    weekday: WEEKDAYS[date.getDay()],
    time: t || time || undefined,
  }
}

const compassPoint = (deg: number) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(deg / 45) % 8]

const DATE_SOURCE: Record<string, string> = {
  folder: 'z nazwy folderu dnia', month: 'z folderu miesiąca', filename: 'z nazwy pliku', exif: 'z EXIF', mtime: 'z daty modyfikacji pliku',
}

// ── small pieces ──────────────────────────────────────────────────────────────

function Field({ label, value, hint, wide, mono }: { label: string; value?: React.ReactNode; hint?: React.ReactNode; wide?: boolean; mono?: boolean }) {
  if (value == null || value === '' || value === false) return null
  return (
    <div className={`pv-field${wide ? ' pv-field-wide' : ''}`}>
      <div className="pv-field-label">{label}</div>
      <div className={`pv-field-value${mono ? ' pv-mono' : ''}`}>{value}</div>
      {hint && <div className="pv-field-hint">{hint}</div>}
    </div>
  )
}

function Section({ icon, title, aside, children }: { icon: React.ReactNode; title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="pv-section">
      <header className="pv-section-head">
        <span className="pv-section-icon">{icon}</span>
        <h4>{title}</h4>
        {aside && <span className="pv-section-aside">{aside}</span>}
      </header>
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
  const t = exif?.time ?? {}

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

  const taken = splitStamp(t.original || (photo.date && photo.date.length > 10 ? photo.date : photo.date ? `${photo.date}${photo.time ? `T${photo.time}` : ''}` : undefined), photo.time)
  const dateFromFolderOnly = isLibrary && (photo.dateSource === 'folder' || photo.dateSource === 'month') && !t.original

  const triangle = [
    aperture && { k: 'Przysłona', v: aperture },
    shutter && { k: 'Czas', v: shutter },
    iso && { k: 'ISO', v: String(iso) },
    focal && { k: 'Ogniskowa', v: focal },
  ].filter(Boolean) as Array<{ k: string; v: string }>

  const people = Array.isArray(photo.people) ? photo.people : []
  const tags = Array.isArray(photo.tags) ? photo.tags : []
  const title = photo.description || photo.location || photo.filename

  return (
    <aside className="pv-panel" aria-label="Informacje o zdjęciu" onClick={e => e.stopPropagation()}>
      <header className="pv-panel-head">
        <div className="pv-kicker">
          {isVideo ? 'Wideo' : 'Zdjęcie'}
          {taken && <> · {taken.weekday}</>}
        </div>
        <h3 className="pv-title">{title}</h3>
        {taken && (
          <div className="pv-when">
            <Calendar size={13} />
            <span>{taken.day}</span>
            {taken.time && !dateFromFolderOnly && <span className="pv-when-time">{taken.time.slice(0, 5)}</span>}
            {t.offset && <span className="pv-chip pv-chip-quiet">UTC{t.offset}</span>}
          </div>
        )}
        {(photo.travelId || photo.location) && (
          <div className="pv-head-links">
            {photo.travelId && (
              <Link to={`/travel/${photo.travelId}/photos`} className="pv-chip pv-chip-link" onClick={() => useUIStore.getState().closeLightbox()}>
                <Luggage size={12} />{travelName || 'Podróż'}
              </Link>
            )}
            {photo.location && photo.location !== title && (
              <span className="pv-chip"><MapPin size={12} />{photo.location}</span>
            )}
          </div>
        )}
      </header>

      {!isVideo && triangle.length > 0 && (
        <div className="pv-exposure" role="group" aria-label="Parametry ekspozycji">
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
        <Section icon={<Camera size={14} />} title="Aparat i ekspozycja">
          <div className="pv-grid">
            <Field label="Aparat" value={camera} wide hint={cam.make && cam.model && !camera?.includes(cam.make) ? cam.make : undefined} />
            <Field label="Obiektyw" value={lens} wide hint={[cam.lensMake, cam.lensRange].filter(Boolean).join(' · ') || undefined} />
            <Field label="Ekw. ogniskowej 35 mm" value={ex.focalLength35 ? `${ex.focalLength35} mm` : undefined} hint={ex.cropFactor && ex.cropFactor !== 1 ? `crop ×${nf(ex.cropFactor, 2)}` : undefined} />
            <Field label="Korekta ekspozycji" value={ex.exposureBias != null ? `${ex.exposureBias > 0 ? '+' : ex.exposureBias < 0 ? '−' : '±'}${nf(Math.abs(ex.exposureBias), 2)} EV` : undefined} />
            <Field label="Wartość ekspozycji" value={ex.ev100 != null ? `EV ${nf(ex.ev100)}` : undefined} hint="przeliczona na ISO 100" />
            <Field label="Program" value={ex.program} />
            <Field label="Tryb ekspozycji" value={ex.exposureMode} />
            <Field label="Pomiar światła" value={ex.metering} />
            <Field label="Lampa" value={ex.flash?.label} />
            <Field label="Balans bieli" value={ex.whiteBalance} hint={ex.lightSource} />
            <Field label="Scena" value={ex.scene && ex.scene !== 'Standardowa' ? ex.scene : undefined} />
            <Field label="Odległość ostrzenia" value={ex.subjectDistance ? `${nf(ex.subjectDistance, 2)} m` : undefined} />
            <Field label="Zoom cyfrowy" value={ex.digitalZoom ? `×${nf(ex.digitalZoom, 2)}` : undefined} />
            <Field label="Kontrast" value={ex.contrast && ex.contrast !== 'Normalny' ? ex.contrast : undefined} />
            <Field label="Nasycenie" value={ex.saturation && ex.saturation !== 'Normalny' ? ex.saturation : undefined} />
            <Field label="Wyostrzenie" value={ex.sharpness && ex.sharpness !== 'Normalna' ? ex.sharpness : undefined} />
            <Field label="Oprogramowanie" value={cam.software} wide />
            <Field label="Nr seryjny korpusu" value={cam.bodySerial} mono />
            <Field label="Nr seryjny obiektywu" value={cam.lensSerial} mono />
          </div>
        </Section>
      )}

      {!isVideo && histogramSrc && (
        <Section icon={<BarChart3 size={14} />} title="Histogram">
          <Histogram src={histogramSrc} />
        </Section>
      )}

      <Section
        icon={<MapPin size={14} />}
        title="Miejsce"
        aside={coords ? <CopyButton text={coordText} label="Kopiuj współrzędne" /> : undefined}
      >
        {coords ? (
          <>
            <div className="pv-map"><MiniMap coordinates={coords} /></div>
            <div className="pv-grid">
              <Field label="Współrzędne" value={coordText} wide mono
                hint={isLibrary ? (photo.gpsSource === 'manual' ? 'wskazane ręcznie' : 'z GPS w pliku') : recordCoords ? undefined : 'z GPS w pliku'} />
              <Field label="Wysokość" value={gps.altitude != null ? `${nf(gps.altitude, 0)} m n.p.m.` : undefined} />
              <Field label="Kierunek zdjęcia" value={gps.direction != null ? <><Compass size={12} className="pv-inline-icon" style={{ transform: `rotate(${gps.direction - 45}deg)` }} />{nf(gps.direction, 0)}° {compassPoint(gps.direction)}</> : undefined} hint={gps.directionRef} />
              <Field label="Prędkość" value={gps.speedKmh ? `${nf(gps.speedKmh)} km/h` : undefined} />
              <Field label="Dokładność GPS" value={gps.accuracy ? `± ${nf(gps.accuracy)} m` : undefined} />
            </div>
            <div className="pv-links">
              <a href={`https://www.openstreetmap.org/?mlat=${coords[0]}&mlon=${coords[1]}#map=17/${coords[0]}/${coords[1]}`} target="_blank" rel="noreferrer">OpenStreetMap<ExternalLink size={11} /></a>
              <a href={`https://www.google.com/maps/search/?api=1&query=${coords[0]},${coords[1]}`} target="_blank" rel="noreferrer">Google Maps<ExternalLink size={11} /></a>
            </div>
          </>
        ) : (
          <p className="pv-empty">{photo.location ? `${photo.location} — brak współrzędnych.` : 'Brak informacji o miejscu.'}</p>
        )}
      </Section>

      <Section icon={<Calendar size={14} />} title="Czas">
        <div className="pv-grid">
          <Field label="Wykonano" value={taken ? `${taken.day}${taken.time && !dateFromFolderOnly ? `, ${taken.time}` : ''}` : undefined} wide
            hint={isLibrary && photo.dateSource ? DATE_SOURCE[photo.dateSource] : t.original ? 'z EXIF' : undefined} />
          <Field label="Strefa czasowa" value={t.offset ? `UTC${t.offset}` : photo.timezone} />
          <Field label="Zdigitalizowano" value={t.digitized && t.digitized !== t.original ? t.digitized.replace('T', ' ') : undefined} />
          <Field label="Zmodyfikowano" value={t.modified && t.modified !== t.original ? t.modified.replace('T', ' ') : undefined} />
          <Field label="Czas GPS (UTC)" value={gps.timestamp ? gps.timestamp.replace('T', ' ').replace('Z', '') : undefined} />
        </div>
      </Section>

      <Section icon={<HardDrive size={14} />} title="Plik" aside={exifLoading ? <span className="pv-loading-dot" aria-label="Wczytywanie" /> : undefined}>
        <div className="pv-grid">
          <Field label="Nazwa" value={photo.filename || file.name} wide mono hint={isLibrary ? photo.relPath : undefined} />
          <Field label="Wymiary" value={width && height ? `${width} × ${height} px` : undefined}
            hint={[file.megapixels ? `${nf(file.megapixels)} MP` : null, file.aspect].filter(Boolean).join(' · ') || undefined} />
          <Field label="Rozmiar" value={formatBytes(file.sizeBytes ?? photo.fileSize)} />
          <Field label="Format" value={file.format || file.extension} hint={file.formatDescription && file.formatDescription !== file.format ? file.formatDescription : undefined} />
          <Field label="Kolor" value={[file.colorMode, file.bitDepth ? `${file.bitDepth} bit/kanał` : null].filter(Boolean).join(' · ') || undefined} />
          <Field label="Przestrzeń barw" value={img.colorSpace} />
          <Field label="Profil ICC" value={file.iccProfile} wide />
          <Field label="Jakość JPEG" value={file.jpegQuality ? `~${file.jpegQuality}` : undefined} hint={file.progressive ? 'progresywny' : undefined} />
          <Field label="Rozdzielczość" value={file.dpi ? `${file.dpi} DPI` : undefined} />
          <Field label="Orientacja w pliku" value={img.orientation} />
          <Field label="Klatki" value={file.frames} />
          <Field label="Wyświetlany podgląd" value={displayed ? `${displayed.w} × ${displayed.h} px` : undefined} hint="oryginał nie jest obsługiwany przez przeglądarkę" wide />
        </div>
        {exif && !exif.available && !exifLoading && (
          <p className="pv-empty">Plik jest teraz niedostępny{isLibrary ? ' — sprawdź, czy udział NAS jest podmontowany' : ''}. Pokazuję dane zapisane w aplikacji.</p>
        )}
      </Section>

      {(img.artist || img.copyright || img.description || img.userComment || cam.owner) && (
        <Section icon={<Info size={14} />} title="Autor i opis w pliku">
          <div className="pv-grid">
            <Field label="Autor" value={img.artist || cam.owner} />
            <Field label="Prawa autorskie" value={img.copyright} />
            <Field label="Opis w pliku" value={img.description} wide />
            <Field label="Komentarz" value={img.userComment} wide />
          </div>
        </Section>
      )}

      {!isVideo && !exifLoading && exif?.available && !exif.camera && !exif.exposure && !photo.camera && (
        <p className="pv-empty pv-empty-boxed"><Aperture size={14} />Plik nie zawiera danych EXIF z aparatu.</p>
      )}
    </aside>
  )
}
