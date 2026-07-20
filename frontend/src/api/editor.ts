import client from './client'

export const editorApi = {
  // Travels
  createTravel: (data: Record<string, unknown>) =>
    client.post('/editor/travels', data).then(r => r.data),
  updateTravel: (id: string, data: Record<string, unknown>) =>
    client.put(`/editor/travels/${id}`, data).then(r => r.data),
  deleteTravel: (id: string) =>
    client.delete(`/editor/travels/${id}`).then(r => r.data),

  // Flights
  createFlight: (travelId: string, data: Record<string, unknown>) =>
    client.post(`/editor/travels/${travelId}/flights`, data).then(r => r.data),
  updateFlight: (id: string, data: Record<string, unknown>) =>
    client.put(`/editor/flights/${id}`, data).then(r => r.data),
  deleteFlight: (id: string) =>
    client.delete(`/editor/flights/${id}`).then(r => r.data),

  // Car trips
  createCarTrip: (travelId: string, data: Record<string, unknown>) =>
    client.post(`/editor/travels/${travelId}/car-trips`, data).then(r => r.data),
  updateCarTrip: (id: string, data: Record<string, unknown>) =>
    client.put(`/editor/car-trips/${id}`, data).then(r => r.data),
  deleteCarTrip: (id: string) =>
    client.delete(`/editor/car-trips/${id}`).then(r => r.data),

  // Other transports
  createOtherTransport: (travelId: string, data: Record<string, unknown>) =>
    client.post(`/editor/travels/${travelId}/other-transports`, data).then(r => r.data),
  updateOtherTransport: (id: string, data: Record<string, unknown>) =>
    client.put(`/editor/other-transports/${id}`, data).then(r => r.data),
  deleteOtherTransport: (id: string) =>
    client.delete(`/editor/other-transports/${id}`).then(r => r.data),

  // Accommodations (embedded in travel)
  createAccommodation: (travelId: string, data: Record<string, unknown>) =>
    client.post(`/editor/travels/${travelId}/accommodations`, data).then(r => r.data),
  updateAccommodation: (travelId: string, accId: string, data: Record<string, unknown>) =>
    client.put(`/editor/travels/${travelId}/accommodations/${accId}`, data).then(r => r.data),
  deleteAccommodation: (travelId: string, accId: string) =>
    client.delete(`/editor/travels/${travelId}/accommodations/${accId}`).then(r => r.data),

  // Timeline (embedded in travel)
  createTimelineEvent: (travelId: string, data: Record<string, unknown>) =>
    client.post(`/editor/travels/${travelId}/timeline`, data).then(r => r.data),
  updateTimelineEvent: (travelId: string, eventId: string, data: Record<string, unknown>) =>
    client.put(`/editor/travels/${travelId}/timeline/${eventId}`, data).then(r => r.data),
  deleteTimelineEvent: (travelId: string, eventId: string) =>
    client.delete(`/editor/travels/${travelId}/timeline/${eventId}`).then(r => r.data),
  deleteTimelineEventByMatch: (travelId: string, name: string, date: string) =>
    client.delete(`/editor/travels/${travelId}/timeline-by-match`, { params: { name, date } }).then(r => r.data),

  // Souvenirs
  createSouvenir: (travelId: string, data: Record<string, unknown>) =>
    client.post(`/editor/travels/${travelId}/souvenirs`, data).then(r => r.data),
  updateSouvenir: (id: string, data: Record<string, unknown>) =>
    client.put(`/editor/souvenirs/${id}`, data).then(r => r.data),
  deleteSouvenir: (id: string) =>
    client.delete(`/editor/souvenirs/${id}`).then(r => r.data),

  // Photos
  uploadPhoto: (travelId: string, file: File, metadata?: Record<string, unknown>) => {
    const form = new FormData()
    form.append('file', file)
    form.append('travel_id', travelId)
    if (metadata) form.append('metadata', JSON.stringify(metadata))
    return client.post('/editor/photos/upload', form).then(r => r.data)
  },
  updatePhoto: (id: string, data: Record<string, unknown>) =>
    client.put(`/editor/photos/${id}`, data).then(r => r.data),
  deletePhoto: (id: string) =>
    client.delete(`/editor/photos/${id}`).then(r => r.data),

  // 3D model for souvenirs
  uploadModel3d: (souvenirId: string, file: File) => {
    const form = new FormData()
    form.append('file', file)
    return client.post(`/editor/souvenirs/${souvenirId}/model3d`, form).then(r => r.data as { url: string })
  },
  deleteModel3d: (souvenirId: string) =>
    client.delete(`/editor/souvenirs/${souvenirId}/model3d`).then(r => r.data),

  // FR24 CSV files (flights only)
  uploadFr24: (flightId: string, file: File) => {
    const form = new FormData()
    form.append('file', file)
    return client.post(`/transport/flights/${flightId}/fr24`, form).then(r => r.data as { csvFile: string })
  },
  deleteFr24: (flightId: string) =>
    client.delete(`/transport/flights/${flightId}/fr24`).then(r => r.data),

  // Route finder (BRouter): compute a route geometry from waypoints [[lat,lon],...]
  routePreview: (mode: string, points: [number, number][]) =>
    client.post('/routing/preview', { mode, points }).then(r => r.data as {
      geometry: [number, number][]; distanceKm: number | null; durationMin: number | null
    }),
  // Compute a route and save it as the transport record's GPX track
  routeSaveGpx: (transportType: 'flight' | 'car_trip' | 'other_transport', itemId: string, mode: string, points: [number, number][]) =>
    client.post(`/routing/gpx/${transportType}/${itemId}`, { mode, points }).then(r => r.data as {
      url: string; stats?: Record<string, unknown>; distanceKm: number | null
    }),

  // GPX files (per transport record)
  uploadGpx: (transportType: 'flight' | 'car_trip' | 'other_transport', itemId: string, file: File) => {
    const form = new FormData()
    form.append('file', file)
    return client.post(`/editor/gpx/${transportType}/${itemId}`, form).then(r => r.data as { url: string; stats?: Record<string, unknown> })
  },
  deleteGpx: (transportType: 'flight' | 'car_trip' | 'other_transport', itemId: string) =>
    client.delete(`/editor/gpx/${transportType}/${itemId}`).then(r => r.data),

  // General image upload (cover, souvenir image, etc.)
  uploadImage: (travelId: string, file: File, subfolder = 'misc') => {
    const form = new FormData()
    form.append('file', file)
    form.append('travel_id', travelId)
    form.append('subfolder', subfolder)
    return client.post('/editor/images/upload', form).then(r => r.data as { url: string })
  },

  // Document/attachment upload (PDF, receipts, tickets — accepts images too)
  uploadDocument: (travelId: string, file: File, subfolder = 'attachments') => {
    const form = new FormData()
    form.append('file', file)
    form.append('travel_id', travelId)
    form.append('subfolder', subfolder)
    return client.post('/editor/documents/upload', form).then(r => r.data as {
      url: string; filename: string; mimeType: string; size: number
    })
  },
  deleteImage: (url: string) =>
    client.delete('/editor/images', { data: { url } }).then(r => r.data),
}
