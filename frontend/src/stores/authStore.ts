import { create } from 'zustand'

interface AuthStore {
  token: string | null
  username: string | null
  isAdmin: boolean
  userId: number | null
  setToken: (token: string) => void
  setUsername: (username: string) => void
  setUserInfo: (info: { username: string; isAdmin: boolean; userId: number }) => void
  logout: () => void
}

export const useAuthStore = create<AuthStore>((set) => ({
  token: localStorage.getItem('auth_token'),
  username: localStorage.getItem('auth_username'),
  isAdmin: localStorage.getItem('auth_is_admin') === 'true',
  userId: Number(localStorage.getItem('auth_user_id')) || null,
  setToken: (token) => {
    localStorage.setItem('auth_token', token)
    set({ token })
  },
  setUsername: (username) => {
    localStorage.setItem('auth_username', username)
    set({ username })
  },
  setUserInfo: ({ username, isAdmin, userId }) => {
    localStorage.setItem('auth_username', username)
    localStorage.setItem('auth_is_admin', String(isAdmin))
    localStorage.setItem('auth_user_id', String(userId))
    set({ username, isAdmin, userId })
  },
  logout: () => {
    localStorage.removeItem('auth_token')
    localStorage.removeItem('auth_username')
    localStorage.removeItem('auth_is_admin')
    localStorage.removeItem('auth_user_id')
    set({ token: null, username: null, isAdmin: false, userId: null })
  },
}))
