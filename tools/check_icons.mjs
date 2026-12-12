// Colourful icons keep their own colours and every SVG animation can be switched off.
//  1. No CSS rule paints the inside of a colourful icon (vehicle glyphs, weather symbols,
//     the badge on a ticket's route line): no fill/stroke/color/filter/opacity there.
//     State is shown by the background, a ring or a label, never by recolouring.
//  2. No SMIL animation (<animate…>): CSS animations are stopped by the motion switch,
//     SMIL would not be.
//  3. The motion switch rule that stops all SVG animation is present.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const src = new URL('../frontend/src/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const files = []
const walk = dir => readdirSync(dir).forEach(name => {
  const p = join(dir, name)
  if (statSync(p).isDirectory()) walk(p)
  else files.push(p)
})
walk(src)

const problems = []
const ICON = /\[data-vehicle\]|svg\[data-vehicle|\.weather-symbol|\.jr-pass-plane\s+svg|\.vehicle-(?!cues)|\.weather-(?!symbol)/
const PAINT = /(^|;|\{)\s*(fill|stroke|color|filter|opacity)\s*:/
// Theme tones of the vehicle glyphs themselves (dark mode) are part of the icon, not a recolour.
const ALLOWED = /icon-motion\.css$/

for (const file of files) {
  const text = readFileSync(file, 'utf8')
  if (/\.(tsx?|jsx?)$/.test(file) && /<animate(Transform|Motion)?\b/.test(text)) problems.push(`${file}: SMIL animation`)
  if (!file.endsWith('.css') || ALLOWED.test(file)) continue
  const plain = text.replace(/\/\*[\s\S]*?\*\//g, '')
  for (const m of plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const [, selector, body] = m
    if (ICON.test(selector) && PAINT.test('{' + body)) problems.push(`${file}: "${selector.trim()}" recolours an icon`)
  }
}

const motion = readFileSync(join(src, 'styles/icon-motion.css'), 'utf8')
if (!/:root\.icon-motion-off svg \*[\s\S]*animation: none !important/.test(motion)) problems.push('icon-motion.css: the switch no longer stops every SVG animation')

for (const p of problems) console.error(p)
console.log(`ikony: ${problems.length ? problems.length + ' problemów' : 'w porządku'}`)
process.exit(problems.length ? 1 : 0)
