import client from './client'

export interface DocumentFields {
  name: string
  kind: string
  status: 'have' | 'needed'
  holder: string
  number: string
  country: string
  issued: string
  expires: string
  due: string
  notes: string
  shared: boolean
}

export interface TravelDocument extends DocumentFields {
  id: string
  mine: boolean
  owner: string
  unreadable?: boolean
  files: { id: string; name: string; size: number }[]
}

export const documentsApi = {
  list: () => client.get('/documents').then(r => r.data as TravelDocument[]),
  save: (body: DocumentFields, id?: string) =>
    (id ? client.put(`/documents/${id}`, body) : client.post('/documents', body)).then(r => r.data as { id: string }),
  remove: (id: string) => client.delete(`/documents/${id}`),
  upload: (id: string, file: File) => {
    const form = new FormData()
    form.append('file', file)
    return client.post(`/documents/${id}/files`, form)
  },
  file: (id: string, fileId: string) => client.get(`/documents/${id}/files/${fileId}`, { responseType: 'blob' }).then(r => r.data as Blob),
  removeFile: (id: string, fileId: string) => client.delete(`/documents/${id}/files/${fileId}`),
}
