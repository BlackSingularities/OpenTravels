import { create } from 'zustand'

interface UIStore {
  sidebarOpen: boolean
  darkMode: boolean
  lightboxPhotoId: string | null
  lightboxPhotoIds: string[]
  setSidebarOpen: (open: boolean) => void
  toggleSidebar: () => void
  toggleDarkMode: () => void
  openLightbox: (photoId: string, photoIds?: string[]) => void
  showNextPhoto: () => void
  showPreviousPhoto: () => void
  closeLightbox: () => void
}

const savedDark = localStorage.getItem('dark_mode') === 'true'
if (savedDark) document.documentElement.classList.add('dark')

export const useUIStore = create<UIStore>((set) => ({
  sidebarOpen: window.innerWidth >= 1024,
  darkMode: savedDark,
  lightboxPhotoId: null,
  lightboxPhotoIds: [],
  setSidebarOpen: (open) => set({ sidebarOpen: open }),
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
  toggleDarkMode: () =>
    set((s) => {
      const next = !s.darkMode
      localStorage.setItem('dark_mode', String(next))
      document.documentElement.classList.toggle('dark', next)
      return { darkMode: next }
    }),
  openLightbox: (id, ids) => set({ lightboxPhotoId: id, lightboxPhotoIds: ids ?? [] }),
  showNextPhoto: () => set((s) => {
    if (!s.lightboxPhotoId || s.lightboxPhotoIds.length < 2) return s
    const index = s.lightboxPhotoIds.indexOf(s.lightboxPhotoId)
    const next = s.lightboxPhotoIds[(index + 1) % s.lightboxPhotoIds.length]
    return { lightboxPhotoId: next }
  }),
  showPreviousPhoto: () => set((s) => {
    if (!s.lightboxPhotoId || s.lightboxPhotoIds.length < 2) return s
    const index = s.lightboxPhotoIds.indexOf(s.lightboxPhotoId)
    const previous = s.lightboxPhotoIds[(index - 1 + s.lightboxPhotoIds.length) % s.lightboxPhotoIds.length]
    return { lightboxPhotoId: previous }
  }),
  closeLightbox: () => set({ lightboxPhotoId: null, lightboxPhotoIds: [] }),
}))
