import { useState } from 'react'
import AppIcon, { type AppIconName } from '../icons/AppIcon'
import { FilterPill, FilterToggle, type FilterOption } from '../ui/FilterBar'
import { t } from '../../i18n'

export interface DockLayer {
  key: string
  label: string
  icon: AppIconName
  count: number
  tone: string
  on: boolean
}

export interface DockGroup {
  label: string
  layers: DockLayer[]
}

interface Props {
  years: FilterOption[]
  travels: FilterOption[]
  year?: string
  travelId?: string
  onYear: (v: string) => void
  onTravel: (v: string) => void

  groups: DockGroup[]
  onToggleLayer: (key: string) => void
  onSetGroup: (keys: string[], on: boolean) => void
  onOnly: (key: string) => void

  routesOnly: boolean
  onRoutesOnly: () => void
  gpsOnly: boolean
  onGpsOnly: () => void

  basemaps: FilterOption[]
  basemap: string
  onBasemap: (v: string) => void
}

/**
 * The map's single control surface: scope (year / travel), view switches and
 * the layer legend, docked at the bottom of the canvas.
 *
 * It replaces three floating panels that each had their own look and could run
 * off the edge of the screen. The layer row scrolls horizontally instead of
 * growing, so a map with every transport type still fits on a phone.
 */
export default function MapDock(p: Props) {
  const [open, setOpen] = useState(true)

  const allLayers = p.groups.flatMap(g => g.layers)
  const anyOff = allLayers.some(l => !l.on)
  const scopeActive = (p.year ? 1 : 0) + (p.travelId ? 1 : 0)
  const hasScope = p.years.length > 0 || p.travels.length > 0

  return (
    <div className={`map-dock${open ? '' : ' is-collapsed'}`}>
      <div className="map-dock__bar">
        {p.years.length > 0 && (
          <FilterPill label={t('Rok')} icon="calendar" value={p.year} options={p.years}
            allLabel={t('Wszystkie lata')} onChange={p.onYear} />
        )}
        {p.travels.length > 0 && (
          <FilterPill label={t('Podróż')} icon="trips" value={p.travelId} options={p.travels}
            allLabel={t('Wszystkie podróże')} onChange={p.onTravel} searchable />
        )}

        {hasScope && <span className="map-dock__sep" />}

        <FilterToggle label={t('Tylko trasy')} icon="route" active={p.routesOnly} onToggle={p.onRoutesOnly}
          title={t('Ukryj wszystkie znaczniki — zostają same ślady')} />
        <FilterToggle label={t('Tylko ślady GPS')} icon="locate" active={p.gpsOnly} onToggle={p.onGpsOnly}
          title={t('Ukryj trasy przybliżone (rysowane prosto z punktu do punktu)')} />
        <FilterPill label={t('Podkład')} icon="layers" value={p.basemap} options={p.basemaps} neutral
          allLabel={t('Domyślny')} onChange={v => p.onBasemap(v || 'light')} />

        {scopeActive > 0 && (
          <button type="button" className="fb-reset" onClick={() => { p.onYear(''); p.onTravel('') }}>
            <AppIcon name="close" size={12} /><span>{t('Wyczyść')}</span>
          </button>
        )}

        <button type="button" className="map-dock__fold" onClick={() => setOpen(o => !o)}
          aria-expanded={open} title={open ? t('Zwiń panel warstw') : t('Rozwiń panel warstw')}>
          <AppIcon name={open ? 'chevron-down' : 'chevron-up'} size={14} />
        </button>
      </div>

      {open && allLayers.length > 0 && (
        <div className="map-dock__layers">
          <div className="map-dock__scroll">
            {p.groups.map(group => group.layers.length > 0 && (
              <div key={group.label} className="map-dock__group">
                <button type="button" className="map-dock__group-label"
                  onClick={() => p.onSetGroup(group.layers.map(l => l.key), group.layers.some(l => !l.on))}
                  title={t('Włącz lub wyłącz całą grupę')}>
                  {group.label}
                </button>
                {group.layers.map(l => (
                  <button
                    key={l.key}
                    type="button"
                    className={`map-layer${l.on ? ' is-on' : ''}`}
                    style={{ '--tone': l.tone } as React.CSSProperties}
                    onClick={() => p.onToggleLayer(l.key)}
                    onDoubleClick={e => { e.preventDefault(); p.onOnly(l.key) }}
                    aria-pressed={l.on}
                    title={t('{label} — kliknij, aby przełączyć; dwuklik pokazuje tylko tę warstwę', { label: l.label })}
                  >
                    <AppIcon name={l.icon} size={13} />
                    <span className="map-layer__label">{l.label}</span>
                    <span className="map-layer__count">{l.count}</span>
                  </button>
                ))}
              </div>
            ))}
          </div>
          <button type="button" className="map-dock__all"
            onClick={() => p.onSetGroup(allLayers.map(l => l.key), anyOff)}>
            {anyOff ? t('Pokaż wszystko') : t('Ukryj wszystko')}
          </button>
        </div>
      )}
    </div>
  )
}
