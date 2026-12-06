import client from './client'
import type { SummaryScope, TravelSummary } from '../types/summary'

export const editorApi = {
  // Travel summary ("Podsumowanie")
  updateSummary: (travelId: string, data: Partial<TravelSummary>) =>
    client.put(`/editor/travels/${travelId}/summary`, data).then(r => r.data),
  /** Returns a draft — the caller decides whether to save it. */
  generateSummary: (travelId: string, scope: SummaryScope = 'all', city?: string): Promise<TravelSummary> =>
    client.post(`/editor/travels/${travelId}/summary/generate`, { scope, city }).then(r => r.data),

  updatePlan: (id: string, data: import('../types').TravelPlan | { blocks: import('../types').PlanBlock[] }) =>
    client.put(`/editor/travels/${id}/plan`, data).then(r => r.data),
  /** AI-built "days" or "map" block, returned without saving. */
  generatePlanBlock: (id: string, kind: 'days' | 'map', text: string, blocks?: import('../types').PlanBlock[]): Promise<import('../types').PlanBlock> =>
    client.post(`/editor/travels/${id}/plan/ai/${kind}`, { text, blocks }, { timeout: 180000 }).then(r => r.data),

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

  // Expenses (activities + purchases — data.kind: "activity" | "purchase")
  createExpenseItem: (travelId: string, data: Record<string, unknown>) =>
    client.post(`/editor/travels/${travelId}/expenses`, data).then(r => r.data),
  updateExpenseItem: (id: string, data: Record<string, unknown>) =>
    client.put(`/editor/expenses/${id}`, data).then(r => r.data),
  deleteExpenseItem: (id: string) =>
    client.delete(`/editor/expenses/${id}`).then(r => r.data),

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

  // Videos (admin-only upload — share the same "photos" table/gallery)
  uploadVideo: (travelId: string, file: File, metadata?: Record<string, unknown>) => {
    const form = new FormData()
    form.append('file', file)
    form.append('travel_id', travelId)
    if (metadata) form.append('metadata', JSON.stringify(metadata))
    return client.post('/editor/photos/upload-video', form).then(r => r.data)
  },

  // 3D model for purchases (expenses.kind === "purchase")
  uploadModel3d: (itemId: string, file: File) => {
    const form = new FormData()
    form.append('file', file)
    return client.post(`/editor/expenses/${itemId}/model3d`, form).then(r => r.data as { url: string })
  },
  deleteModel3d: (itemId: string) =>
    client.delete(`/editor/expenses/${itemId}/model3d`).then(r => r.data),

  // FR24 CSV files (flights only)
  uploadFr24: (flightId: string, file: File) => {
    const form = new FormData()
    form.append('file', file)
    return client.post(`/transport/flights/${flightId}/fr24`, form).then(r => r.data as { csvFile: string })
  },
  deleteFr24: (flightId: string) =>
    client.delete(`/transport/flights/${flightId}/fr24`).then(r => r.data),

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
