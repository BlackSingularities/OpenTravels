import { t } from '../i18n'
export const MAP_PROVIDERS = {
  osm: {
    name: 'OSM',
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: t('© OpenStreetMap contributors'),
  },
  satellite: {
    name: t('Satelita'),
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: '© Esri',
  },
  topo: {
    name: t('Topografia'),
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution: '© OpenTopoMap',
  },
  // CARTO basemaps now answer every keyless request with an "API KEY REQUIRED"
  // tile, so the light/dark/voyager slots point at keyless Esri equivalents.
  // Keys stay the same so a provider saved in localStorage keeps working.
  dark: {
    name: t('Ciemna'),
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    attribution: '© Esri',
  },
  light: {
    name: t('Jasna'),
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    attribution: '© Esri',
  },
  voyager: {
    name: t('Kolorowa'),
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
    attribution: '© Esri',
  },
  cyclosm: {
    name: t('Rowerowa'),
    url: 'https://{s}.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png',
    attribution: '© CyclOSM',
  },
  railway: {
    name: t('Kolejowa'),
    url: 'https://{s}.tiles.openrailwaymap.org/standard/{z}/{x}/{y}.png',
    attribution: '© OpenRailwayMap',
  },
  esriStreets: {
    name: 'Esri Streets',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
    attribution: '© Esri',
  },
  esriTerrain: {
    name: 'Esri Teren',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Terrain_Base/MapServer/tile/{z}/{y}/{x}',
    attribution: '© Esri',
  },
  esriOcean: {
    name: 'Esri Ocean',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Ocean_Basemap/MapServer/tile/{z}/{y}/{x}',
    attribution: '© Esri',
  },
  esriGray: {
    name: 'Esri Szara',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    attribution: '© Esri',
  },
  humanitarian: {
    name: t('Humanitarna'),
    url: 'https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png',
    attribution: '© HOT',
  },
} as const

export type MapProviderKey = keyof typeof MAP_PROVIDERS

export const DEFAULT_MAP_PROVIDER: MapProviderKey = 'light'

export function isMapProviderKey(value: string | null): value is MapProviderKey {
  return !!value && value in MAP_PROVIDERS
}

export function getMapProvider(key: MapProviderKey) {
  return MAP_PROVIDERS[key]
}
