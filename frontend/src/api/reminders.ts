import client from './client'

export type ReminderKind = 'checkin' | 'departure' | 'stay' | 'lodging' | 'ticket' | 'payment' | 'cancellation' | 'document'
export type ReminderStatus = 'open' | 'done' | 'dismissed' | 'snoozed'

export interface Reminder {
  id: string
  kind: ReminderKind
  title: string
  text: string
  /** The moment it concerns. */
  at: string
  fireAt: string
  notifyAt: string
  status: ReminderStatus
  snoozedUntil: string | null
  due: boolean
  travelId: string | null
  travel: string
  link: string
}

export interface PushTarget { id: string; type: 'ntfy' | 'gotify' | 'webhook'; url: string; on: boolean; token?: string; hasToken?: boolean; error?: string }

export interface ReminderPrefs {
  kinds: Record<ReminderKind, { on: boolean; lead: number }>
  checkin: Record<string, number>
  quiet: { on: boolean; from: string; to: string }
  timezone: string
  email: boolean
  phone: boolean
  push: PushTarget[]
}

export interface ReminderSettings extends ReminderPrefs {
  address: string
  emailError: string
  mailReady: boolean
  phoneReady: boolean
  homeTimezone: string
  airlines: Record<string, number>
  defaultCheckin: number
}

export interface ReminderList { items: Reminder[]; due: number }

export const remindersApi = {
  list: () => client.get('/reminders').then(r => r.data as ReminderList),
  setState: (id: string, status: ReminderStatus, until?: string) =>
    client.put(`/reminders/items/${encodeURIComponent(id)}`, { status, until }).then(r => r.data as ReminderList),
  settings: () => client.get('/reminders/settings').then(r => r.data as ReminderSettings),
  saveSettings: (body: ReminderPrefs) => client.put('/reminders/settings', body).then(r => r.data as ReminderSettings),
  test: (channel: string) => client.post(`/reminders/test/${channel}`),
}
