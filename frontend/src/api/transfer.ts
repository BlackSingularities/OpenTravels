import { withBase } from '../config/env'
import client from './client'

export interface ImportTravel {
  id: string
  name: string
  startDate: string
  endDate: string
  /** A trip with this id, or this name and start, is already here. */
  exists: boolean
  transport: number
  stays: number
  expenses: number
  photos: number
}

export interface ImportPreview {
  exportedAt: string | null
  photos: boolean
  travels: ImportTravel[]
  /** Proposals of the plan generator not present here yet. */
  plans: number
}

export interface ImportJob {
  running: boolean
  done: number
  total: number
  error: string | null
  result: { travels: number; photos: number; plans: number; skippedFiles: number } | null
}

export const transferApi = {
  /** Address of a one-off download, valid for two minutes. */
  exportUrl: (travelId: string | null, photos: boolean): Promise<string> =>
    client.post('/transfer/export', { travelId, photos }).then(r => withBase(r.data.url)),
  /** Sends the archive in pieces, below the size limits of proxies. */
  upload: async (file: File, onProgress: (share: number) => void): Promise<string> => {
    const { id, chunk } = (await client.post('/transfer/import')).data as { id: string; chunk: number }
    for (let at = 0; at < file.size; at += chunk) {
      await client.put(`/transfer/import/${id}`, file.slice(at, at + chunk), {
        params: { offset: at }, headers: { 'Content-Type': 'application/octet-stream' }, timeout: 0,
        onUploadProgress: e => onProgress(Math.min(1, (at + e.loaded) / file.size)),
      })
    }
    return id
  },
  preview: (id: string): Promise<ImportPreview> => client.get(`/transfer/import/${id}`, { timeout: 0 }).then(r => r.data),
  cancel: (id: string) => client.delete(`/transfer/import/${id}`),
  start: (id: string, travelIds: string[], plans: boolean): Promise<ImportJob> =>
    client.post(`/transfer/import/${id}`, { travelIds, plans }).then(r => r.data),
  progress: (id: string): Promise<ImportJob> => client.get(`/transfer/import/${id}/progress`).then(r => r.data),
}
