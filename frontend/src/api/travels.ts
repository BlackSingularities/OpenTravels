import client from './client'
import type { SummaryMetrics } from '../types/summary'

export const travelsApi = {
  summaryMetrics: (id: string): Promise<SummaryMetrics> =>
    client.get(`/travels/${id}/summary-metrics`).then(r => r.data),
  list: (params?: object) => client.get('/travels', { params }).then(r => r.data),
  meta: () => client.get('/travels/meta').then(r => r.data),
  get: (id: string) => client.get(`/travels/${id}`).then(r => r.data),
  timeline: (id: string) => client.get(`/travels/${id}/timeline`).then(r => r.data),
  photos: (id: string) => client.get(`/travels/${id}/photos`).then(r => r.data),
  expenses: (id: string) => client.get(`/travels/${id}/expenses`).then(r => r.data),
  transport: (id: string) => client.get(`/travels/${id}/transport`).then(r => r.data),
  expenseItems: (id: string) => client.get(`/travels/${id}/expense-items`).then(r => r.data),
  accommodations: (id: string) => client.get(`/travels/${id}/accommodations`).then(r => r.data),
}
