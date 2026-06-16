import client from './client'

export const authApi = {
  status: () => client.get('/auth/status').then(r => r.data),
  login: (username: string, password: string) =>
    client.post('/auth/login', { username, password }).then(r => r.data),
  register: (username: string, password: string) =>
    client.post('/auth/register', { username, password }).then(r => r.data),
  me: () => client.get('/auth/me').then(r => r.data),
  deleteAccount: () => client.delete('/auth/account').then(r => r.data),
}
