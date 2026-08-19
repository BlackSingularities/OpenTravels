import client from './client'

export const bulkApi = {
  // List all items across all travels
  accommodations: () => client.get('/bulk/accommodations').then(r => r.data),
  flights: () => client.get('/bulk/flights').then(r => r.data),
  carTrips: () => client.get('/bulk/car-trips').then(r => r.data),
  otherTransports: () => client.get('/bulk/other-transports').then(r => r.data),
  expenses: () => client.get('/bulk/expenses').then(r => r.data),
  saveGrid: (entity: string, rows: Record<string, unknown>[]) =>
    client.put(`/bulk/${entity}/save`, { rows }).then(r => r.data),

  // Bulk delete (flat: ids[], embedded: items[])
  deleteFlights: (ids: string[]) => client.delete('/bulk/flights', { data: { ids } }).then(r => r.data),
  deleteCarTrips: (ids: string[]) => client.delete('/bulk/car-trips', { data: { ids } }).then(r => r.data),
  deleteOtherTransports: (ids: string[]) => client.delete('/bulk/other-transports', { data: { ids } }).then(r => r.data),
  deleteExpenses: (ids: string[]) => client.delete('/bulk/expenses', { data: { ids } }).then(r => r.data),
  deleteAccommodations: (items: { travel_id: string; acc_id: string }[]) =>
    client.delete('/bulk/accommodations', { data: { items } }).then(r => r.data),
  deletePhotos: (ids: string[]) => client.delete('/bulk/photos', { data: { ids } }).then(r => r.data),

  // Photo location tagging
  setPhotoCoordinates: (ids: string[], coordinates: [number, number] | null) =>
    client.put('/bulk/photos/coordinates', { ids, coordinates }).then(r => r.data),

  // Reassign to different travel
  reassignFlights: (ids: string[], travel_id: string) =>
    client.put('/bulk/flights/reassign', { ids, travel_id }).then(r => r.data),
  reassignCarTrips: (ids: string[], travel_id: string) =>
    client.put('/bulk/car-trips/reassign', { ids, travel_id }).then(r => r.data),
  reassignOtherTransports: (ids: string[], travel_id: string) =>
    client.put('/bulk/other-transports/reassign', { ids, travel_id }).then(r => r.data),
  reassignExpenses: (ids: string[], travel_id: string) =>
    client.put('/bulk/expenses/reassign', { ids, travel_id }).then(r => r.data),
  reassignAccommodations: (items: { travel_id: string; acc_id: string }[], travel_id: string) =>
    client.put('/bulk/accommodations/reassign', { items, travel_id }).then(r => r.data),
  reassignPhotos: (ids: string[], travel_id: string) =>
    client.put('/bulk/photos/reassign', { ids, travel_id }).then(r => r.data),
}
