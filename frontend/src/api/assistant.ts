import client from './client'

export type TaskKind = 'tripPlan' | 'planView' | 'summary' | 'analyzeRecording'

export interface AssistantTask {
  id: string
  kind: TaskKind
  status: 'queued' | 'running' | 'done' | 'error'
  travelId?: string | null
  planId?: string
  scope?: string
  recordingId?: string
  note?: string
  itemIds?: string[]
  pool?: string
  canUndo?: boolean
}

export interface AppChange {
  id: string
  section: string
  action: 'create' | 'update' | 'delete'
  title?: string
  reason?: string
  data: Record<string, unknown>
  before?: Record<string, unknown> | null
  status: 'pending' | 'applied' | 'rejected'
}

export interface AssistantMessage {
  id: string
  role: 'user' | 'assistant'
  at: string
  text: string
  files?: string[]
  travelId?: string | null
  /** Answer only: thinking while the model works. */
  status?: 'thinking' | 'done' | 'error'
  error?: string
  warnings?: string[]
  /** Web pages the answer is based on. */
  sources?: Array<{ url: string; title: string }>
  /** The provider refused the web search; the answer comes without it. */
  webFailed?: boolean
  /** The inbox pool the record proposals went to, and their ids. */
  pool?: string | null
  itemIds?: string[]
  proposals?: Array<{ title: string; section: string; action: string }>
  appChanges?: AppChange[]
  tasks?: AssistantTask[]
}

export interface AssistantThread {
  id: string
  title: string
  travelId: string | null
  createdAt: string
  updatedAt: string
  messages: AssistantMessage[]
  /** Proposal id → pending | applied | rejected | replaced. */
  itemStatus: Record<string, string>
}

export interface AssistantThreadSummary {
  id: string
  title: string
  travelId: string | null
  updatedAt: string
  messageCount: number
  busy: boolean
}

export const isBusy = (thread?: AssistantThread) =>
  !!thread?.messages.some(m => m.status === 'thinking' || m.tasks?.some(x => x.status === 'queued' || x.status === 'running'))

export const assistantApi = {
  threads: () => client.get('/assistant/threads').then(r => r.data as AssistantThreadSummary[]),
  thread: (id: string) => client.get(`/assistant/threads/${id}`).then(r => r.data as AssistantThread),
  remove: (id: string) => client.delete(`/assistant/threads/${id}`),
  send: (body: { text: string; threadId?: string | null; travelId?: string | null; files: File[] }) => {
    const form = new FormData()
    form.append('text', body.text)
    if (body.threadId) form.append('thread_id', body.threadId)
    if (body.travelId) form.append('travel_id', body.travelId)
    body.files.forEach(f => form.append('files', f))
    return client.post('/assistant/messages', form).then(r => r.data as AssistantThread)
  },
  decide: (threadId: string, messageId: string, ids: string[], accept: boolean) =>
    client.post(`/assistant/threads/${threadId}/messages/${messageId}/changes`, { ids, accept }).then(r => r.data as AssistantThread),
  undoTask: (threadId: string, messageId: string, taskId: string) =>
    client.post(`/assistant/threads/${threadId}/messages/${messageId}/tasks/${taskId}/undo`).then(r => r.data as AssistantThread),
  clear: () => client.post('/assistant/clear').then(r => r.data as { threads: number; recordings: number }),
}
