import client from './client'

export type AiMode = 'create' | 'edit' | 'auto'
export type AiApplyPolicy = 'empty_only' | 'replace'

export interface AiChange {
  id: string
  enabled?: boolean
  section: string
  action: 'create' | 'update' | 'delete' | string
  targetId?: string | null
  title: string
  reason?: string
  attachmentIds?: string[]
  data: Record<string, unknown>
  before?: Record<string, unknown> | null
}

export interface AiDraft {
  travelId?: string | null
  summary: string
  confidence: number
  changes: AiChange[]
  warnings?: string[]
  attachments?: Array<{ id: string; filename: string; mimeType: string; size: number; purpose?: string }>
  validation?: AiValidation
  sessionId?: string
  mode?: AiMode
  applyPolicy?: AiApplyPolicy
}

export interface AiValidation {
  valid: boolean
  errors: string[]
  warnings: string[]
}

export const aiApi = {
  config: () => client.get('/ai/config').then(r => r.data),

  draft: (data: {
    mode: AiMode
    travelId?: string | null
    prompt: string
    applyPolicy: AiApplyPolicy
    files: File[]
    filePurposes?: string[]
  }) => {
    const form = new FormData()
    form.append('mode', data.mode)
    if (data.travelId) form.append('travel_id', data.travelId)
    form.append('prompt', data.prompt)
    form.append('apply_policy', data.applyPolicy)
    data.files.forEach(file => form.append('files', file))
    if (data.filePurposes?.length) form.append('file_purposes', JSON.stringify(data.filePurposes))
    return client.post('/ai/editor/draft', form).then(r => r.data as AiDraft)
  },

  apply: (draft: AiDraft, acceptedChangeIds: string[], applyPolicy: AiApplyPolicy) =>
    client.post('/ai/editor/apply', { draft, acceptedChangeIds, applyPolicy }).then(r => r.data as {
      ok: boolean
      travelId: string
      applied: Array<{ id: string; section: string; action: string }>
    }),

  validate: (draft: AiDraft, acceptedChangeIds: string[]) =>
    client.post('/ai/editor/validate', { draft, acceptedChangeIds }).then(r => r.data as AiValidation),
}
