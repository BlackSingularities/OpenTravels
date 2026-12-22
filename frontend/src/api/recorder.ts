import client from './client'
import type { ApplyResult, Recording, RecordingDraft, TrackPoint } from '../types/recorder'

export interface ApplyBody {
  travelId?: string
  /** Make a new trip even when one with these dates exists. */
  newTravel?: boolean
  newTravelName?: string
  items: Record<string, { accepted: boolean; data?: Record<string, unknown>; entity?: string }>
  extras: Record<string, { accepted: boolean; data?: Record<string, unknown> }>
  geotags: string[]
}

export const recorderApi = {
  list: (): Promise<Recording[]> => client.get('/recorder/recordings').then(r => r.data),
  get: (id: string): Promise<Recording> => client.get(`/recorder/recordings/${id}`).then(r => r.data),
  create: (body: Partial<Recording>): Promise<Recording> => client.post('/recorder/recordings', body).then(r => r.data),
  update: (id: string, patch: Partial<Recording>): Promise<Recording> =>
    client.put(`/recorder/recordings/${id}`, patch).then(r => r.data),
  remove: (id: string) => client.delete(`/recorder/recordings/${id}`).then(r => r.data),
  track: (id: string): Promise<TrackPoint[]> => client.get(`/recorder/recordings/${id}/track`).then(r => r.data),
  analyze: (id: string, ai: boolean): Promise<RecordingDraft> =>
    client.post(`/recorder/recordings/${id}/analyze`, { ai }, { timeout: 300_000 }).then(r => r.data),
  /** Join legs from..to through the stops between them into one; split puts a joined leg back. */
  merge: (id: string, body: { from: string; to: string } | { split: string }): Promise<RecordingDraft> =>
    client.post(`/recorder/recordings/${id}/merge`, body).then(r => r.data),
  apply: (id: string, body: ApplyBody): Promise<ApplyResult> =>
    client.post(`/recorder/recordings/${id}/apply`, body).then(r => r.data),
  importTrack: (id: string, file: File, opts: { start?: string; end?: string; replace: boolean }) => {
    const form = new FormData()
    form.append('file', file)
    form.append('replace', String(opts.replace))
    if (opts.start) form.append('start', opts.start)
    if (opts.end) form.append('end', opts.end)
    return client.post(`/recorder/recordings/${id}/import`, form).then(r => r.data)
  },
  updateNote: (id: string, noteId: string, text: string) =>
    client.put(`/recorder/recordings/${id}/notes/${noteId}`, { text }).then(r => r.data),
  deleteNote: (id: string, noteId: string) =>
    client.delete(`/recorder/recordings/${id}/notes/${noteId}`).then(r => r.data),
}
