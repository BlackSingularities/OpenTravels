import client from './client'
import type { Lang } from '../i18n'

export type ModuleId = 'ai' | 'mail' | 'inbox' | 'reminders' | 'documents' | 'library' | 'photo_upload' | 'recorder' | 'mobile'
export type Mode = 'solo' | 'household' | 'independent'
export type Access = 'lan' | 'vpn' | 'internet'

export interface Instance {
  setupRequired: boolean
  setupDone: boolean
  mode: Mode
  language: Lang
  currency: string
  registration: 'closed' | 'invite' | 'open'
  passwordReset: boolean
  minPassword: number
  /** Only for signed-in users: what exists in this installation. */
  modules?: Record<ModuleId, boolean>
}

export interface ModuleState { id: ModuleId; enabled: boolean; ready: boolean; active: boolean; requires: ModuleId[] }

export interface InstanceSettings {
  mode: Mode
  access: Access
  baseUrl: string
  language: Lang
  timezone: string
  currency: string
  backupDaily: boolean
  backupKeep: number
  updateCheck: boolean
  setupDone: boolean
}

export interface SetupBody {
  username: string
  email: string
  password: string
  mode: Mode
  access: Access
  baseUrl: string
  language: Lang
  timezone: string
  currency: string
}

export interface Backup { name: string; kind: 'daily' | 'migration'; sizeBytes: number; createdAt: string }
export interface Invite { id: number; createdAt?: string; expiresAt: string; link?: string }

export const instanceApi = {
  get: (): Promise<Instance> => client.get('/instance').then(r => r.data),
  setup: (body: SetupBody): Promise<{ access_token: string }> => client.post('/setup', body).then(r => r.data),
  complete: () => client.post('/setup/complete').then(r => r.data),
  settings: (): Promise<InstanceSettings> => client.get('/settings/instance').then(r => r.data),
  saveSettings: (body: Partial<InstanceSettings>): Promise<InstanceSettings> => client.put('/settings/instance', body).then(r => r.data),
  modules: (): Promise<ModuleState[]> => client.get('/settings/modules').then(r => r.data),
  saveModules: (body: Partial<Record<ModuleId, boolean>>): Promise<ModuleState[]> => client.put('/settings/modules', body).then(r => r.data),
  backups: (): Promise<Backup[]> => client.get('/admin/backups').then(r => r.data),
  createBackup: () => client.post('/admin/backups').then(r => r.data),
  invites: (): Promise<Invite[]> => client.get('/admin/invites').then(r => r.data),
  createInvite: (): Promise<Invite> => client.post('/admin/invites').then(r => r.data),
  revokeInvite: (id: number) => client.delete(`/admin/invites/${id}`).then(r => r.data),
}
