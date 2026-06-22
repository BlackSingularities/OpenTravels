import { create } from 'zustand'

interface UIStore {
  sidebarOpen: boolean
  darkMode: boolean
  lightboxPhotoId: string | null
  lightboxPhotoIds: string[]
  galleryLayout: 'thumbnails' | 'list'
  transportLayout: 'grid' | 'table'
  setSidebarOpen: (open: boolean) => void
  toggleSidebar: () => void
  toggleDarkMode: () => void
  setGalleryLayout: (l: 'thumbnails' | 'list') => void
  setTransportLayout: (l: 'grid' | 'table') => void
  openLightbox: (photoId: string, photoIds?: string[]) => void
  showNextPhoto: () => void
  showPreviousPhoto: () => void
  closeLightbox: () => void
}

const savedDark = localStorage.getItem('dark_mode') === 'true'
if (savedDark) document.documentElement.classList.add('dark')

const rawGalleryLayout = localStorage.getItem('gallery-layout')
const savedGalleryLayout: 'thumbnails' | 'list' =
  rawGalleryLayout === 'list' ? 'list' : 'thumbnails'
const savedTransportLayout = (localStorage.getItem('transport-layout') as 'grid' | 'table') || 'grid'

export const useUIStore = create<UIStore>((set) => ({
  sidebarOpen: window.innerWidth >= 1024,
  darkMode: savedDark,
  lightboxPhotoId: null,
  lightboxPhotoIds: [],
  galleryLayout: savedGalleryLayout,
  transportLayout: savedTransportLayout,
  setSidebarOpen: (open) => set({ sidebarOpen: open }),
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
  toggleDarkMode: () =>
    set((s) => {
      const next = !s.darkMode
      localStorage.setItem('dark_mode', String(next))
      document.documentElement.classList.toggle('dark', next)
      return { darkMode: next }
    }),
  setGalleryLayout: (l) => {
    localStorage.setItem('gallery-layout', l)
    set({ galleryLayout: l })
  },
  setTransportLayout: (l) => {
    localStorage.setItem('transport-layout', l)
    set({ transportLayout: l })
  },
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
