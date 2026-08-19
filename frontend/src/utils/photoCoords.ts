import type { Photo } from '../types'

/**
 * `coordinates` is stored as either a "lat,lng" string or a [lat, lng] tuple
 * (see types/index.ts `Coordinates`) depending on which write path touched the
 * record last — both count as "has a location" here.
 */
export const hasCoordinates = (photo: Photo) =>
  Array.isArray(photo.coordinates) ? photo.coordinates.length === 2 : Boolean(photo.coordinates)

/** Normalize either stored format down to the "lat,lng" string LocationPicker expects. */
export const coordsToString = (coordinates: Photo['coordinates']): string =>
  Array.isArray(coordinates) ? coordinates.join(',') : (coordinates ?? '')

/** Normalize either stored format up to a [lat, lng] tuple for map markers. */
export function parseCoordinates(coordinates: Photo['coordinates']): [number, number] | null {
  if (Array.isArray(coordinates)) {
    return coordinates.length === 2 ? [Number(coordinates[0]), Number(coordinates[1])] : null
  }
  if (typeof coordinates === 'string' && coordinates) {
    const parts = coordinates.split(',').map(p => parseFloat(p.trim()))
    if (parts.length === 2 && parts.every(Number.isFinite)) return [parts[0], parts[1]]
  }
  return null
}
