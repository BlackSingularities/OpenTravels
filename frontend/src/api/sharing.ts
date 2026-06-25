import client from './client'
import axios from 'axios'
import { API_BASE } from '../config/env'

export interface ShareToken {
  token: string
  expires_at: string | null
  created_at: string
}

export const sharingApi = {
  listTokens: (travelId: string): Promise<ShareToken[]> =>
    client.get(`/travels/${travelId}/shares`).then(r => r.data),

  createToken: (travelId: string, expiresInDays: number | null): Promise<{ token: string; expires_at: string | null }> =>
    client.post(`/travels/${travelId}/share`, { expires_in_days: expiresInDays }).then(r => r.data),

  deleteToken: (token: string): Promise<void> =>
    client.delete(`/shares/${token}`).then(r => r.data),
}

// Klient publiczny — bez nagłówka Authorization
const publicClient = axios.create({ baseURL: API_BASE })

export const publicApi = {
  getTravel: (token: string) =>
    publicClient.get(`/public/travel/${token}`).then(r => r.data),
  getPhotos: (token: string) =>
    publicClient.get(`/public/travel/${token}/photos`).then(r => r.data),
  getTimeline: (token: string) =>
    publicClient.get(`/public/travel/${token}/timeline`).then(r => r.data),
  getTransport: (token: string) =>
    publicClient.get(`/public/travel/${token}/transport`).then(r => r.data),
}
