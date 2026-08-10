import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { withBase } from '../../config/env'
import type { MapData } from '../map/WorldMap2D'
import rawManifestData from './losAngelesManifestData.json'

const WorldMap2D = lazy(() => import('../map/WorldMap2D'))

type MapTransport = NonNullable<MapData['otherTransports']>[number]
type TransportSource = MapTransport & { gpxFile: string }
type ManifestSource = Omit<MapData, 'otherTransports'> & { otherTransports: TransportSource[] }

const manifestSource = rawManifestData as unknown as ManifestSource
const focusBounds: [[number, number], [number, number]] = [[33.82, -118.62], [34.20, -118.16]]
const MAX_TRACK_POINTS = 500

function parseGpx(xml: string): [number, number][] {
  const document = new DOMParser().parseFromString(xml, 'application/xml')
  if (document.querySelector('parsererror')) return []

  const points = Array.from(document.querySelectorAll('trkpt')).flatMap(node => {
    const latitude = Number(node.getAttribute('lat'))
    const longitude = Number(node.getAttribute('lon'))
    return Number.isFinite(latitude) && Number.isFinite(longitude)
      ? [[latitude, longitude] as [number, number]]
      : []
  })

  if (points.length <= MAX_TRACK_POINTS) return points
  const step = Math.ceil(points.length / MAX_TRACK_POINTS)
  return points.filter((_, index) => index % step === 0 || index === points.length - 1)
}

async function loadTransportTrack(source: TransportSource): Promise<MapTransport> {
  const { gpxFile, ...transport } = source
  try {
    const response = await fetch(withBase(`/landing/gpx/los-angeles/${gpxFile}`))
    if (!response.ok) throw new Error(`GPX ${response.status}`)
    const gpsCoordinates = parseGpx(await response.text())
    return { ...transport, hasGPS: gpsCoordinates.length > 1, gpsCoordinates }
  } catch {
    return { ...transport, hasGPS: false, gpsCoordinates: [] }
  }
}

export default function LandingLosAngelesMap() {
  const rootRef = useRef<HTMLDivElement>(null)
  const [shouldLoad, setShouldLoad] = useState(false)
  const [data, setData] = useState<MapData | null>(null)

  useEffect(() => {
    const node = rootRef.current
    if (!node) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setShouldLoad(true)
        observer.disconnect()
      }
    }, { rootMargin: '500px 0px' })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!shouldLoad) return
    let active = true
    Promise.all(manifestSource.otherTransports.map(loadTransportTrack)).then(otherTransports => {
      if (!active) return
      setData({ ...manifestSource, otherTransports })
    })
    return () => { active = false }
  }, [shouldLoad])

  if (!data) {
    return <div ref={rootRef} className="landing-manifest-map-loading"><span /><p>{shouldLoad ? 'Ładowanie 36 prawdziwych śladów GPX…' : 'Mapa załaduje się, gdy do niej dotrzesz'}</p></div>
  }

  return (
    <div ref={rootRef}>
      <Suspense fallback={<div className="landing-manifest-map-loading"><span /><p>Ładowanie interaktywnej mapy podróży…</p></div>}>
        <WorldMap2D data={data} height="560px" focusBounds={focusBounds} />
      </Suspense>
    </div>
  )
}
