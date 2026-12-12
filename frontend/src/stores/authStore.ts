import { create } from 'zustand'

interface AuthStore {
  token: string | null
  username: string | null
  isAdmin: boolean
  userId: number | null
  setToken: (token: string) => void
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
  setUserInfo: ({ username, isAdmin, userId }) => {
    localStorage.setItem('auth_username', username)
    localStorage.setItem('auth_is_admin', String(isAdmin))
    localStorage.setItem('auth_user_id', String(userId))
    set({ username, isAdmin, userId })
  },
  logout: () => {
    for (const key of ['auth_token', 'auth_username', 'auth_is_admin', 'auth_user_id']) localStorage.removeItem(key)
    set({ token: null, username: null, isAdmin: false, userId: null })
  },
}))
