import client from './client'

export const bulkApi = {
  // List all items across all travels
  accommodations: () => client.get('/bulk/accommodations').then(r => r.data),
  flights: () => client.get('/bulk/flights').then(r => r.data),
  carTrips: () => client.get('/bulk/car-trips').then(r => r.data),
  otherTransports: () => client.get('/bulk/other-transports').then(r => r.data),
  souvenirs: () => client.get('/bulk/souvenirs').then(r => r.data),
  timeline: () => client.get('/bulk/timeline').then(r => r.data),

  // Bulk delete (flat: ids[], embedded: items[])
  deleteFlights: (ids: string[]) => client.delete('/bulk/flights', { data: { ids } }).then(r => r.data),
  deleteCarTrips: (ids: string[]) => client.delete('/bulk/car-trips', { data: { ids } }).then(r => r.data),
  deleteOtherTransports: (ids: string[]) => client.delete('/bulk/other-transports', { data: { ids } }).then(r => r.data),
  deleteSouvenirs: (ids: string[]) => client.delete('/bulk/souvenirs', { data: { ids } }).then(r => r.data),
  deleteAccommodations: (items: { travel_id: string; acc_id: string }[]) =>
    client.delete('/bulk/accommodations', { data: { items } }).then(r => r.data),
  deleteTimeline: (items: { travel_id: string; event_id: string }[]) =>
    client.delete('/bulk/timeline', { data: { items } }).then(r => r.data),

  // Reassign to different travel
  reassignFlights: (ids: string[], travel_id: string) =>
    client.put('/bulk/flights/reassign', { ids, travel_id }).then(r => r.data),
  reassignCarTrips: (ids: string[], travel_id: string) =>
    client.put('/bulk/car-trips/reassign', { ids, travel_id }).then(r => r.data),
  reassignOtherTransports: (ids: string[], travel_id: string) =>
    client.put('/bulk/other-transports/reassign', { ids, travel_id }).then(r => r.data),
  reassignSouvenirs: (ids: string[], travel_id: string) =>
    client.put('/bulk/souvenirs/reassign', { ids, travel_id }).then(r => r.data),
  reassignAccommodations: (items: { travel_id: string; acc_id: string }[], travel_id: string) =>
    client.put('/bulk/accommodations/reassign', { items, travel_id }).then(r => r.data),
  reassignTimeline: (items: { travel_id: string; event_id: string }[], travel_id: string) =>
    client.put('/bulk/timeline/reassign', { items, travel_id }).then(r => r.data),
}
