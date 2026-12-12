import client from './client'

export interface MailboxSettings {
  provider: string
  host: string
  port: number
  username: string
  folder: string
  tag: string
  days: number
  interval: number
  senders: string[]
  enabled: boolean
}

export interface MailMessage {
  id: number
  subject: string
  sender: string
  receivedAt: string
  status: 'reading' | 'done' | 'ignored' | 'failed'
  note: string
  items: number
}

export interface MailboxState {
  mailbox: (MailboxSettings & { connected: boolean; clientId: string }) | null
  email: string
  defaultTag: string
  checkedAt: string | null
  checking: boolean
  error: string
  messages: MailMessage[]
}

export const mailboxApi = {
  get: () => client.get('/mailbox').then(r => r.data as MailboxState),
  save: (body: MailboxSettings & { password: string }) => client.put('/mailbox', body).then(r => r.data as MailboxState),
  remove: () => client.delete('/mailbox'),
  check: () => client.post('/mailbox/check'),
  retry: (id: number) => client.post(`/mailbox/messages/${id}/retry`),
  outlookStart: (clientId: string) =>
    client.post('/mailbox/outlook/start', { clientId }).then(r => r.data as { code: string; url: string; interval: number }),
  outlookFinish: () => client.post('/mailbox/outlook/finish').then(r => r.data as { connected: boolean }),
}
