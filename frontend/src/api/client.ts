import axios from 'axios'
import { API_BASE, withBase } from '../config/env'
import { t } from '../i18n'

const client = axios.create({
  baseURL: API_BASE,
})

client.interceptors.request.use((config) => {
  const token = localStorage.getItem('auth_token')
  if (token) {
    config.headers.Authorization = t('Bearer {token}', { token })
  }
  return config
})

client.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('auth_token')
      if (!window.location.pathname.endsWith('/login')) {
        window.location.href = withBase('/login')
      }
    }
    return Promise.reject(error)
  }
)

export default client
