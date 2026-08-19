export interface ExifData {
  date?: string
  time?: string
  camera?: string
  lens?: string
  focalLength?: string
  aperture?: string
  shutterSpeed?: string
  iso?: string
  coordinates?: string
}

// EXIF extraction via exifr (lazy import to avoid blocking the initial bundle).
export async function extractExif(file: File): Promise<ExifData> {
  try {
    const exifr = await import('exifr')
    const exif = await exifr.parse(file, {
      tiff: true, exif: true, gps: true,
      pick: ['DateTimeOriginal', 'Make', 'Model', 'LensModel', 'FocalLength',
             'FNumber', 'ExposureTime', 'ISO', 'latitude', 'longitude'],
    })
    if (!exif) return {}

    const result: ExifData = {}

    if (exif.DateTimeOriginal) {
      const d = new Date(exif.DateTimeOriginal)
      if (!isNaN(d.getTime())) {
        result.date = d.toISOString().slice(0, 10)
        result.time = d.toTimeString().slice(0, 5)
      }
    }
    if (exif.Make || exif.Model) {
      result.camera = [exif.Make, exif.Model].filter(Boolean).join(' ')
    }
    if (exif.LensModel) result.lens = String(exif.LensModel)
    if (exif.FocalLength) result.focalLength = `${Math.round(exif.FocalLength)}mm`
    if (exif.FNumber) result.aperture = `f/${exif.FNumber}`
    if (exif.ExposureTime) {
      const t = exif.ExposureTime as number
      result.shutterSpeed = t < 1 ? `1/${Math.round(1 / t)}` : `${t}s`
    }
    if (exif.ISO) result.iso = String(exif.ISO)
    const latitude = Number(exif.latitude)
    const longitude = Number(exif.longitude)
    if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
      result.coordinates = `${latitude.toFixed(6)},${longitude.toFixed(6)}`
    }

    return result
  } catch {
    return {}
  }
}
