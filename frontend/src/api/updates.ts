import client from './client'

export interface Release { version: string; date: string; notes: { pl: string; en: string } }

export interface UpdateJob {
  version: string
  step: 'waiting' | 'download' | 'backup' | 'start' | 'done' | 'failed'
  finished: boolean
  error: '' | 'download' | 'backup' | 'rolled_back' | 'broken' | 'no_container'
}

export interface UpdateState {
  version: string
  enabled: boolean
  checkedAt?: string
  error: string
  newer: Release[]
  /** The optional container that can replace the app is running. */
  canInstall: boolean
  job: UpdateJob | null
}

export const updatesApi = {
  about: (): Promise<{ version: string }> => client.get('/about').then(r => r.data),
  state: (): Promise<UpdateState> => client.get('/admin/update').then(r => r.data),
  check: (): Promise<UpdateState> => client.post('/admin/update/check').then(r => r.data),
  install: (version: string): Promise<UpdateState> => client.post('/admin/update', { version }).then(r => r.data),
}
