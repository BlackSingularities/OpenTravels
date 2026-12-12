import client from './client'

export interface Device { id: number; name: string; appVersion: string; createdAt: string; lastSeenAt: string | null }
export interface PairingCode { code: string; url: string; expiresAt: string }

export const devicesApi = {
  list: (): Promise<Device[]> => client.get('/devices').then(r => r.data),
  newCode: (): Promise<PairingCode> => client.post('/devices/code').then(r => r.data),
  disconnect: (id: number) => client.delete(`/devices/${id}`).then(r => r.data),
}
