import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import BrandLogo from './components/brand/BrandLogo'
import { syncBrandFavicon } from './components/brand/syncBrandFavicon'
import { createInterfaceIcon } from './components/icons/InterfaceIcon'
import interfaceArtwork from './components/icons/interfaceArtwork.json'
import { transportGlyphs } from './components/icons/transportGlyphs'
import { weatherGlyphs } from './components/icons/weatherGlyphs'
// The whole manifest, never single sheets: CSS shared with the app goes into a chunk the app
// loads first, and a sheet without layers.css there would reorder the cascade layers.
import './styles'
import './styles/icon-preview.css'

const sections = [
  { id: 'interfejs', label: 'Interfejs', names: Object.keys(interfaceArtwork.glyphs) },
  { id: 'transport', label: 'Transport', names: Object.keys(transportGlyphs) },
  { id: 'pogoda', label: 'Pogoda', names: Object.keys(weatherGlyphs) },
].map(({ names, ...section }) => ({ ...section, items: names.map(name => ({ name, Icon: createInterfaceIcon(name) })) }))

function IconPreview() {
  const [query, setQuery] = useState('')
  const [size, setSize] = useState(24)
  const [dark, setDark] = useState(true)
  const [motion, setMotion] = useState(true)

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    syncBrandFavicon(dark)
    document.documentElement.classList.toggle('icon-motion-off', !motion)
  }, [dark, motion])

  const match = query.trim().toLowerCase()
  const visible = sections.map(section => ({ ...section, items: section.items.filter(({ name }) => name.includes(match)) }))

  return (
    <main className="icon-preview">
      <header className="icon-preview__header">
        <BrandLogo />
        <h1>Katalog ikon</h1>
        <div className="icon-preview__controls">
          <input type="search" value={query} onChange={event => setQuery(event.target.value)} aria-label="Szukaj ikony" placeholder="Szukaj ikony" />
          <label>Rozmiar <select value={size} onChange={event => setSize(Number(event.target.value))}>
            {[16, 24, 40].map(value => <option key={value} value={value}>{value} px</option>)}
          </select></label>
          <label><input type="checkbox" checked={dark} onChange={event => setDark(event.target.checked)} /> Ciemny motyw</label>
          <label><input type="checkbox" checked={motion} onChange={event => setMotion(event.target.checked)} /> Animacje</label>
        </div>
      </header>
      {visible.every(section => !section.items.length) && <p role="status">Brak pasujących ikon.</p>}
      {visible.map(({ id, label, items }) => items.length > 0 && (
        <section key={id} id={id} aria-labelledby={id + '-heading'}>
          <h2 id={id + '-heading'}>{label} · {items.length}</h2>
          <ul className="icon-preview__grid">
            {items.map(({ name, Icon }) => (
              <li key={name}>
                <span className="icon-preview__sample"><Icon size={size} /></span>
                <span>{name}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  )
}

const root = createRoot(document.getElementById('root')!)
root.render(<IconPreview />)
import.meta.hot?.dispose(() => root.unmount())

