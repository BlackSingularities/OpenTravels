import client from './client'

export interface PendingChange {
  id: string
  sourceId: string
  section: string
  action: 'create' | 'update' | 'delete'
  title: string
  reason: string
  data: Record<string, unknown>
  /** The record as it is now. */
  before: Record<string, unknown> | null
  attachmentIds: string[]
  /** Ids of proposals that say something different about the same thing. */
  conflictsWith: string[]
  conflictNote: string
  /** Fields somebody edited since the proposal was made. */
  stale: string[]
  missing: boolean
  revision: string
}

export interface ChangeSource {
  id: string
  kind: 'mail' | 'editor' | 'assistant'
  title: string
  sender: string
  receivedAt: string
  summary: string
  warnings: string[]
  attachments: { id: string; filename: string; mimeType: string; size: number }[]
}

export interface ChangePool {
  id: string
  /** Null for a trip that does not exist yet. */
  travel: { id: string; name: string; startDate?: string; endDate?: string } | null
  sources: ChangeSource[]
  items: PendingChange[]
}

/** A GPS recording that waits in the inbox: not analysed yet, or analysed and not saved. */
export interface RecordingReview {
  id: string
  name: string | null
  travelId: string | null
  status: 'stopped' | 'analyzed'
  firstAt: number | null
  lastAt: number | null
  pointCount: number
  /** Ticked proposals that saving would write. */
  waiting: number
  byEntity: Record<string, number>
  updates: number
  distanceKm: number | null
  noteCount: number
  usedAi: boolean
  generatedAt: string | null
}

export interface ChangeBatch {
  id: string
  travelId: string
  title: string
  createdAt: string
  count: number
  undoneAt: string | null
  canUndo: boolean
}

export const changesApi = {
  list: () => client.get('/pool').then(r => r.data as { pools: ChangePool[]; recordings?: RecordingReview[]; history: ChangeBatch[] }),
  count: () => client.get('/pool/count').then(r => r.data as { total: number; pools: Record<string, number> }),
  edit: (id: string, data: Record<string, unknown>) => client.patch(`/pool/items/${id}`, { data }),
  apply: (pool: string, items: PendingChange[]) =>
    client.post(`/pool/${pool}/apply`, { items: Object.fromEntries(items.map(i => [i.id, i.revision])) })
      .then(r => r.data as { batchId: string; travelId: string; applied: number }),
  reject: (ids: string[]) => client.post('/pool/reject', { ids }),
  assign: (pool: string, travelId: string) => client.post(`/pool/${pool}/assign`, { travelId }),
  undo: (batchId: string) => client.post(`/pool/history/${batchId}/undo`),
  file: (sourceId: string, id: string) =>
    client.get(`/pool/sources/${sourceId}/files/${id}`, { responseType: 'blob' }).then(r => r.data as Blob),
}
