import client from './client'

export const authApi = {
  status: () => client.get('/auth/status').then(r => r.data),
  login: (username: string, password: string) =>
    client.post('/auth/login', { username, password }).then(r => r.data),
  register: (username: string, email: string, password: string) =>
    client.post('/auth/register', { username, email, password }).then(r => r.data),
  activate: (token: string) =>
    client.get('/auth/activate', { params: { token } }).then(r => r.data),
  forgotPassword: (email: string) =>
    client.post('/auth/forgot-password', { email }).then(r => r.data),
  checkResetToken: (token: string) =>
    client.get('/auth/reset-password', { params: { token } }).then(r => r.data),
  resetPassword: (token: string, password: string) =>
    client.post('/auth/reset-password', { token, password }).then(r => r.data),
  changePassword: (currentPassword: string, newPassword: string) =>
    client.post('/auth/change-password', { current_password: currentPassword, new_password: newPassword }).then(r => r.data),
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
  updateUser: (id: number, data: { username?: string; email?: string; is_admin?: boolean }) =>
    client.patch(`/admin/users/${id}`, data).then(r => r.data),
  activationLink: (id: number, sendEmail: boolean, regenerate = false) =>
    client.post(`/admin/users/${id}/activation`, { send_email: sendEmail, regenerate }).then(r => r.data),
  activateUser: (id: number) => client.post(`/admin/users/${id}/activate`).then(r => r.data),
  passwordReset: (id: number, sendEmail: boolean) =>
    client.post(`/admin/users/${id}/password-reset`, { send_email: sendEmail }).then(r => r.data),
  cancelPasswordReset: (id: number) => client.delete(`/admin/users/${id}/password-reset`).then(r => r.data),
  setPassword: (id: number, password: string) =>
    client.post(`/admin/users/${id}/password`, { password }).then(r => r.data),
  revokeSessions: (id: number) => client.post(`/admin/users/${id}/revoke-sessions`).then(r => r.data),
  getSmtp: () => client.get('/settings/smtp').then(r => r.data),
  saveSmtp: (data: Record<string, unknown>) => client.put('/settings/smtp', data).then(r => r.data),
  testSmtp: () => client.post('/settings/smtp/test').then(r => r.data),
  getAi: () => client.get('/settings/ai').then(r => r.data),
  saveAi: (data: Record<string, unknown>) => client.put('/settings/ai', data).then(r => r.data),
  aiModels: () => client.get('/settings/ai/openrouter/models').then(r => r.data),
  aiProviderModels: (provider: string) => client.get('/settings/ai/models', { params: { provider } }).then(r => r.data),
  analytics: () => client.get('/admin/analytics').then(r => r.data),
  usersStats: () => client.get('/admin/users/stats').then(r => r.data),
  aiUsage: () => client.get('/admin/ai-usage').then(r => r.data),
  activity: (limit = 60) => client.get('/admin/activity', { params: { limit } }).then(r => r.data),
  shares: () => client.get('/admin/shares').then(r => r.data),
  revokeShare: (id: number) => client.delete(`/admin/shares/${id}`).then(r => r.data),
  system: () => client.get('/admin/system').then(r => r.data),
  media: () => client.get('/admin/media').then(r => r.data),
  deleteMedia: (paths: string[]) => client.post('/admin/media/delete', { paths }).then(r => r.data),
  deleteAllUnusedMedia: () => client.post('/admin/media/delete-unused').then(r => r.data),
  deleteOrphanThumbnails: (paths: string[]) => client.post('/admin/media/orphan-thumbnails/delete', { paths }).then(r => r.data),
  danglingRefs: () => client.get('/admin/media/dangling-refs').then(r => r.data),
  clearDanglingRefs: (items: unknown[]) =>
    client.delete('/admin/media/dangling-refs', { data: { items } }).then(r => r.data),
  cropMedia: (path: string, x: number, y: number, width: number, height: number) =>
    client.post('/admin/media/crop', { path, x, y, width, height }).then(r => r.data),
  replaceMedia: (path: string, file: File) => {
    const form = new FormData()
    form.append('path', path)
    form.append('file', file)
    return client.post('/admin/media/replace', form, { headers: { 'Content-Type': 'multipart/form-data' } }).then(r => r.data)
  },
  galleryPhotoCount: () => client.get('/admin/photos/gallery/count').then(r => r.data),
  wipeGallery: () => client.delete('/admin/photos/gallery').then(r => r.data),
}
