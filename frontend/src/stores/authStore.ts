import { create } from 'zustand'

interface AuthStore {
  token: string | null
  username: string | null
  isAdmin: boolean
  isDemo: boolean
  userId: number | null
  initialized: boolean
  setToken: (token: string) => void
  setUsername: (username: string) => void
  setUserInfo: (info: { username: string; isAdmin: boolean; userId: number; isDemo?: boolean }) => void
  setDemo: (token: string, userId: number) => void
  logout: () => void
  markInitialized: () => void
}

export const useAuthStore = create<AuthStore>((set) => ({
  token: localStorage.getItem('auth_token'),
  username: localStorage.getItem('auth_username'),
  isAdmin: localStorage.getItem('auth_is_admin') === 'true',
  isDemo: localStorage.getItem('auth_is_demo') === 'true',
  userId: Number(localStorage.getItem('auth_user_id')) || null,
  initialized: !!localStorage.getItem('auth_token'),

  setToken: (token) => {
    localStorage.setItem('auth_token', token)
    set({ token })
  },
  setUsername: (username) => {
    localStorage.setItem('auth_username', username)
    set({ username })
  },
  setUserInfo: ({ username, isAdmin, userId, isDemo = false }) => {
    localStorage.setItem('auth_username', username)
    localStorage.setItem('auth_is_admin', String(isAdmin))
    localStorage.setItem('auth_user_id', String(userId))
    localStorage.setItem('auth_is_demo', String(isDemo))
    set({ username, isAdmin, userId, isDemo })
  },
  setDemo: (token, userId) => {
    localStorage.setItem('auth_token', token)
    localStorage.setItem('auth_username', 'demo')
    localStorage.setItem('auth_is_admin', 'false')
    localStorage.setItem('auth_user_id', String(userId))
    localStorage.setItem('auth_is_demo', 'true')
    set({ token, username: 'demo', isAdmin: false, userId, isDemo: true, initialized: true })
  },
  logout: () => {
    localStorage.removeItem('auth_token')
    localStorage.removeItem('auth_username')
    localStorage.removeItem('auth_is_admin')
    localStorage.removeItem('auth_user_id')
    localStorage.removeItem('auth_is_demo')
    set({ token: null, username: null, isAdmin: false, isDemo: false, userId: null, initialized: false })
  },
  markInitialized: () => set({ initialized: true }),
}))
