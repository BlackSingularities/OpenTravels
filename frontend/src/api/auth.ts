import client from './client'

export const authApi = {
  status: () => client.get('/auth/status').then(r => r.data),
  login: (username: string, password: string) =>
    client.post('/auth/login', { username, password }).then(r => r.data),
  register: (username: string, email: string, password: string) =>
    client.post('/auth/register', { username, email, password }).then(r => r.data),
  activate: (token: string) =>
    client.get(`/auth/activate?token=${token}`).then(r => r.data),
  me: () => client.get('/auth/me').then(r => r.data),
  demo: () => client.get('/auth/demo').then(r => r.data),
}

export const adminApi = {
  users: () => client.get('/admin/users').then(r => r.data),
  pending: () => client.get('/admin/users/pending').then(r => r.data),
  approve: (id: number) => client.post(`/admin/users/${id}/approve`).then(r => r.data),
  reject: (id: number) => client.post(`/admin/users/${id}/reject`).then(r => r.data),
  block: (id: number) => client.post(`/admin/users/${id}/block`).then(r => r.data),
  unblock: (id: number) => client.post(`/admin/users/${id}/unblock`).then(r => r.data),
  linkAccount: (id: number, ownerUserId: number) =>
    client.post(`/admin/users/${id}/link`, { owner_user_id: ownerUserId }).then(r => r.data),
  unlinkAccount: (id: number) => client.post(`/admin/users/${id}/unlink`).then(r => r.data),
  deleteUser: (id: number) => client.delete(`/admin/users/${id}`).then(r => r.data),
  getSmtp: () => client.get('/settings/smtp').then(r => r.data),
  saveSmtp: (data: Record<string, unknown>) => client.put('/settings/smtp', data).then(r => r.data),
  testSmtp: () => client.post('/settings/smtp/test').then(r => r.data),
  getAi: () => client.get('/settings/ai').then(r => r.data),
  saveAi: (data: Record<string, unknown>) => client.put('/settings/ai', data).then(r => r.data),
  aiModels: () => client.get('/settings/ai/openrouter/models').then(r => r.data),
  analytics: () => client.get('/admin/analytics').then(r => r.data),
}
