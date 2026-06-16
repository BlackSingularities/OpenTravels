import { create } from 'zustand'

interface AuthStore {
  token: string | null
  username: string | null
  setToken: (token: string) => void
  setUsername: (username: string) => void
  logout: () => void
}

export const useAuthStore = create<AuthStore>((set) => ({
  token: localStorage.getItem('auth_token'),
  username: localStorage.getItem('auth_username'),
  setToken: (token) => {
    localStorage.setItem('auth_token', token)
    set({ token })
  },
  setUsername: (username) => {
    localStorage.setItem('auth_username', username)
    set({ username })
  },
  logout: () => {
    localStorage.removeItem('auth_token')
    localStorage.removeItem('auth_username')
    set({ token: null, username: null })
  },
}))
