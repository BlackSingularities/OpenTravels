import { useUIStore } from '../stores/uiStore'
import { getMapProvider, type MapProviderKey } from '../config/mapProviders'

/** Tile provider for the user's chosen basemap. The neutral "Jasna" basemap
 *  follows the app theme, so dark mode never shows a glaring white map. */
export function useMapTiles() {
  const key = useUIStore(s => s.mapProvider)
  const dark = useUIStore(s => s.darkMode)
  const resolved: MapProviderKey = dark && key === 'light' ? 'dark' : key
  return { key: resolved, ...getMapProvider(resolved) }
}
