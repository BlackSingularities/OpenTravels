import client from './client'

/**
 * Photo library linked from the NAS. Nothing here uploads or copies a file —
 * the server only indexes what is on the share and hands back signed URLs; both
 * the preview and the original are read from the share when displayed.
 */

export interface LibraryRoot {
  path: string
  exists: boolean
  entries: number
}

export interface LibraryFolder {
  id: string
  /** An Immich server is kept as a folder whose path is its address. */
  kind: 'folder' | 'immich'
  path: string
  label: string
  enabled: boolean
  createdAt: string
  lastScanAt: string | null
  available: boolean
  items: number
}

export interface LibraryMeta {
  total: number
  cameras: string[]
  years: string[]
  withGps: number
  withoutGps: number
  linkedToTravels: number
  unlinked: number
  videos: number
}

export interface LibraryScan {
  running: boolean
  startedAt?: string
  finishedAt?: string | null
  total?: number
  done?: number
  added?: number
  updated?: number
  removed?: number
  skippedRaw?: number
  matched?: number
  folder?: string | null
  error?: string | null
  /** 'listing' while files are being found, 'reading' while they are indexed. */
  phase?: 'listing' | 'reading' | null
  cancelRequested?: boolean
  cancelled?: boolean
}

export type LibrarySchedule = 'manual' | 'daily' | 'weekly'

export interface LibraryStatus {
  roots: LibraryRoot[]
  folders: LibraryFolder[]
  meta: LibraryMeta
  scan: LibraryScan
  schedule: LibrarySchedule
  storage: { thumbnails: number; bytes: number; cachedInMemory?: number }
}

export interface LibraryBrowse {
  path: string | null
  parent: string | null
  entries: { name: string; path: string; isRoot: boolean }[]
  roots: string[]
}

export const libraryApi = {
  status: (): Promise<LibraryStatus> => client.get('/library/status').then(r => r.data),
  browse: (path?: string): Promise<LibraryBrowse> =>
    client.get('/library/browse', { params: path ? { path } : undefined }).then(r => r.data),
  addFolder: (path: string, label = ''): Promise<LibraryFolder> =>
    client.post('/library/folders', { path, label }).then(r => r.data),
  connectImmich: (body: { url: string; key: string; label: string }) => client.post('/library/immich', body).then(r => r.data),
  setSchedule: (value: LibrarySchedule) => client.put('/library/schedule', { value }).then(r => r.data),
  patchFolder: (id: string, body: { label?: string; enabled?: boolean }) =>
    client.patch(`/library/folders/${id}`, body).then(r => r.data),
  removeFolder: (id: string) => client.delete(`/library/folders/${id}`).then(r => r.data),
  scan: (folderIds?: string[], full = false): Promise<LibraryScan> =>
    client.post('/library/scan', { folderIds: folderIds ?? null, full }).then(r => r.data),
  scanState: (): Promise<LibraryScan> => client.get('/library/scan').then(r => r.data),
  cancelScan: (): Promise<LibraryScan> => client.post('/library/scan/cancel').then(r => r.data),
  rematch: (): Promise<{ changed: number }> => client.post('/library/match').then(r => r.data),
  list: (params?: object) => client.get('/library', { params }).then(r => r.data),
  meta: (): Promise<LibraryMeta> => client.get('/library/meta').then(r => r.data),
  patchItem: (id: string, patch: Record<string, unknown>) =>
    client.patch(`/library/items/${encodeURIComponent(id)}`, patch).then(r => r.data),
  /** One change (travel, favourite, hidden, place) for many frames. */
  patchItems: (ids: string[], patch: { travelId?: string | null; favorite?: boolean; hidden?: boolean; location?: string | null }): Promise<{ updated: number }> =>
    client.patch('/library/items', { ids, patch }).then(r => r.data),
  setCoordinates: (ids: string[], coordinates: [number, number] | null) =>
    client.put('/library/coordinates', { ids, coordinates }).then(r => r.data),
}
