import { create } from 'zustand'

interface UIStore {
  sidebarOpen: boolean
  darkMode: boolean
  lightboxPhotoId: string | null
  setSidebarOpen: (open: boolean) => void
  toggleSidebar: () => void
  toggleDarkMode: () => void
  openLightbox: (photoId: string) => void
  closeLightbox: () => void
}

const savedDark = localStorage.getItem('dark_mode') === 'true'
if (savedDark) document.documentElement.classList.add('dark')

export const useUIStore = create<UIStore>((set) => ({
  sidebarOpen: window.innerWidth >= 1024,
  darkMode: savedDark,
  lightboxPhotoId: null,
  setSidebarOpen: (open) => set({ sidebarOpen: open }),
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
  toggleDarkMode: () =>
    set((s) => {
      const next = !s.darkMode
      localStorage.setItem('dark_mode', String(next))
      document.documentElement.classList.toggle('dark', next)
      return { darkMode: next }
    }),
  openLightbox: (id) => set({ lightboxPhotoId: id }),
  closeLightbox: () => set({ lightboxPhotoId: null }),
}))
