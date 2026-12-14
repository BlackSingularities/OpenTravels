import { create } from 'zustand'
import { syncBrandFavicon } from '../components/brand/syncBrandFavicon'
import {
  DEFAULT_MAP_PROVIDER,
  isMapProviderKey,
  type MapProviderKey,
} from '../config/mapProviders'

interface UIStore {
  sidebarOpen: boolean
  darkMode: boolean
  iconMotion: boolean
  mapProvider: MapProviderKey
  lightboxPhotoId: string | null
  lightboxPhotoIds: string[]
  /** The metadata form is open over the viewer. Kept here, not in the viewer:
   *  the viewer remounts for every photo (its error boundary is keyed by id),
   *  and "save and next" must carry the open form over to the next photo. */
  lightboxEditing: boolean
  setLightboxEditing: (on: boolean) => void
  galleryLayout: 'thumbnails' | 'list'
  transportLayout: 'grid' | 'table'
  expensesLayout: 'grid' | 'table'
  accommodationsLayout: 'grid' | 'table'
  attractionsLayout: 'grid' | 'table'
  travelShareOpen: boolean
  dashboardStatsCollapsed: boolean
  setSidebarOpen: (open: boolean) => void
  toggleSidebar: () => void
  toggleDarkMode: () => void
  setIconMotion: (enabled: boolean) => void
  setMapProvider: (provider: MapProviderKey) => void
  setGalleryLayout: (l: 'thumbnails' | 'list') => void
  setTransportLayout: (l: 'grid' | 'table') => void
  setExpensesLayout: (l: 'grid' | 'table') => void
  setAccommodationsLayout: (l: 'grid' | 'table') => void
  setAttractionsLayout: (l: 'grid' | 'table') => void
  toggleDashboardStatsCollapsed: () => void
  openLightbox: (photoId: string, photoIds?: string[]) => void
  showNextPhoto: () => void
  showPreviousPhoto: () => void
  closeLightbox: () => void
  setTravelShareOpen: (v: boolean) => void
}

const savedDark = localStorage.getItem('dark_mode') === 'true'
if (savedDark) document.documentElement.classList.add('dark')
syncBrandFavicon(savedDark)
const savedIconMotion = localStorage.getItem('icon-motion') !== 'false'
document.documentElement.classList.toggle('icon-motion-off', !savedIconMotion)


const rawGalleryLayout = localStorage.getItem('gallery-layout')
const savedGalleryLayout: 'thumbnails' | 'list' =
  rawGalleryLayout === 'list' ? 'list' : 'thumbnails'
const savedTransportLayout = (localStorage.getItem('transport-layout') as 'grid' | 'table') || 'grid'
const savedExpensesLayout = (localStorage.getItem('expenses-layout') as 'grid' | 'table') || 'grid'
const savedAccommodationsLayout = (localStorage.getItem('accommodations-layout') as 'grid' | 'table') || 'grid'
const savedAttractionsLayout = (localStorage.getItem('attractions-layout') as 'grid' | 'table') || 'grid'
const savedDashboardStatsCollapsed = localStorage.getItem('dashboard-stats-collapsed') === 'true'
const rawMapProvider = localStorage.getItem('map-provider')
const savedMapProvider = isMapProviderKey(rawMapProvider) ? rawMapProvider : DEFAULT_MAP_PROVIDER

export const useUIStore = create<UIStore>((set) => ({
  // Desktop: false = compact icon rail (remembered). Mobile: false = hidden drawer.
  sidebarOpen: window.innerWidth >= 1024 && localStorage.getItem('sidebar-compact') !== 'true',
  darkMode: savedDark,
  iconMotion: savedIconMotion,
  mapProvider: savedMapProvider,
  lightboxPhotoId: null,
  lightboxPhotoIds: [],
  lightboxEditing: false,
  galleryLayout: savedGalleryLayout,
  transportLayout: savedTransportLayout,
  expensesLayout: savedExpensesLayout,
  accommodationsLayout: savedAccommodationsLayout,
  attractionsLayout: savedAttractionsLayout,
  travelShareOpen: false,
  dashboardStatsCollapsed: savedDashboardStatsCollapsed,
  setSidebarOpen: (open) => set({ sidebarOpen: open }),
  toggleSidebar: () => set((s) => {
    const next = !s.sidebarOpen
    if (window.innerWidth >= 1024) localStorage.setItem('sidebar-compact', String(!next))
    return { sidebarOpen: next }
  }),
  toggleDarkMode: () =>
    set((s) => {
      const next = !s.darkMode
      localStorage.setItem('dark_mode', String(next))
      document.documentElement.classList.toggle('dark', next)
      syncBrandFavicon(next)
      return { darkMode: next }
    }),
  setIconMotion: (enabled) => {
    localStorage.setItem('icon-motion', String(enabled))
    document.documentElement.classList.toggle('icon-motion-off', !enabled)
    set({ iconMotion: enabled })
  },
  setMapProvider: (provider) => {
    localStorage.setItem('map-provider', provider)
    set({ mapProvider: provider })
  },
  setGalleryLayout: (l) => {
    localStorage.setItem('gallery-layout', l)
    set({ galleryLayout: l })
  },
  setTransportLayout: (l) => {
    localStorage.setItem('transport-layout', l)
    set({ transportLayout: l })
  },
  setExpensesLayout: (l) => {
    localStorage.setItem('expenses-layout', l)
    set({ expensesLayout: l })
  },
  setAccommodationsLayout: (l) => {
    localStorage.setItem('accommodations-layout', l)
    set({ accommodationsLayout: l })
  },
  setAttractionsLayout: (l) => {
    localStorage.setItem('attractions-layout', l)
    set({ attractionsLayout: l })
  },
  setTravelShareOpen: (v) => set({ travelShareOpen: v }),
  toggleDashboardStatsCollapsed: () =>
    set((s) => {
      const next = !s.dashboardStatsCollapsed
      localStorage.setItem('dashboard-stats-collapsed', String(next))
      return { dashboardStatsCollapsed: next }
    }),
  openLightbox: (id, ids) => set({ lightboxPhotoId: id, lightboxPhotoIds: ids ?? [], lightboxEditing: false }),
  setLightboxEditing: on => set({ lightboxEditing: on }),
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
  closeLightbox: () => set({ lightboxPhotoId: null, lightboxPhotoIds: [], lightboxEditing: false }),
}))
