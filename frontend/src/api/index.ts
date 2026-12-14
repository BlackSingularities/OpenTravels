import client from './client'
export { authApi } from './auth'
export { travelsApi } from './travels'

export const photosApi = {
  list: (params?: object) => client.get('/photos', { params }).then(r => r.data),
  meta: () => client.get('/photos/meta').then(r => r.data),
  get: (id: string) => client.get(`/photos/${id}`).then(r => r.data),
  /** Everything the file knows about itself (EXIF, format, GPS) — uploads and NAS alike. */
  exif: (id: string) => client.get(`/photos/${encodeURIComponent(id)}/exif`).then(r => r.data),
  /** The record the photo is tied to and the trip's records close to its moment. */
  links: (id: string, all = false) =>
    client.get<import('../types/photoLinks').PhotoLinks>(`/photos/${encodeURIComponent(id)}/links`, { params: all ? { all: 1 } : undefined }).then(r => r.data),
  /** Photos with a place taken up to `minutes` before/after this one (times computed by the server). */
  nearbyGps: (id: string, minutes = 30) =>
    client.get<import('../types/nearbyGps').NearbyGpsResponse>(`/photos/${encodeURIComponent(id)}/nearby-gps`, { params: { minutes } }).then(r => r.data),
  /** Unlinked photos of a trip with the records they were likely taken at. */
  linkSuggestions: (travelId: string) =>
    client.get<{ items: import('../types/photoLinks').PhotoLinkSuggestion[] }>('/photos/link-suggestions', { params: { travel_id: travelId } }).then(r => r.data),
  /** The photos a record points at (ids of any trip, uploads and NAS); missing ids are left out. */
  byIds: (ids: string[]) =>
    client.post<import('../types').Photo[]>('/photos/by-ids', { ids }).then(r => r.data),
  /** What happened around the moment the photos were taken (NAS camera time = Polish time). */
  locationHints: (ids: string[]) =>
    client.post<import('../types/locationHints').LocationHintsResponse>('/photos/location-hints', { ids }).then(r => r.data),
}

export const transportApi = {
  flights: (params?: object) => client.get('/transport/flights', { params }).then(r => r.data),
  carTrips: (params?: object) => client.get('/transport/car-trips', { params }).then(r => r.data),
  other: (params?: object) => client.get('/transport/other', { params }).then(r => r.data),
  all: (params?: object) => client.get('/transport/all', { params }).then(r => r.data),
  flightRoute: (id: string) => client.get(`/transport/flights/${id}/route`).then(r => r.data),
  carTripRoute: (id: string) => client.get(`/transport/car-trips/${id}/route`).then(r => r.data),
  otherRoute: (id: string) => client.get(`/transport/other/${id}/route`).then(r => r.data),
}

export const expenseItemsApi = {
  list: (params?: object) => client.get('/expense-items', { params }).then(r => r.data),
  meta: () => client.get('/expense-items/meta').then(r => r.data),
  get: (id: string) => client.get(`/expense-items/${id}`).then(r => r.data),
}

export const expensesApi = {
  list: (params?: object) => client.get('/expenses', { params }).then(r => r.data),
  summary: () => client.get('/expenses/summary').then(r => r.data),
}

export const accommodationsApi = {
  list: (params?: object) => client.get('/accommodations', { params }).then(r => r.data),
  meta: () => client.get('/accommodations/meta').then(r => r.data),
}

export interface StatsScope { year?: number; travel?: string }

export const statisticsApi = {
  /** `scope`: one year or one trip; nothing counts everything */
  general: (scope?: StatsScope) => client.get('/statistics', { params: scope }).then(r => r.data),
  airports: () => client.get('/statistics/airports').then(r => r.data),
  transport: (scope?: StatsScope) => client.get('/statistics/transport', { params: scope }).then(r => r.data),
}

export const mapApi = {
  world: (params?: { year?: number; travel_id?: string }) =>
    client.get('/map/world', { params }).then(r => r.data),
  travel: (id: string) => client.get(`/map/travel/${id}`).then(r => r.data),
}

export const weatherApi = {
  travel: (id: string) => client.get(`/weather/travel/${id}`).then(r => r.data),
}
