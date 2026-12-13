
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const chrome = process.env.ICON_CHROMIUM
if (!chrome) throw new Error('Set ICON_CHROMIUM to a Chromium executable.')

const out = process.argv[2] ? resolve(process.argv[2]) : null
const dir = mkdtempSync(join(tmpdir(), 'opentravel-svg-'))
const vite = await createServer({ server: { middlewareMode: true, watch: null, ws: false }, appType: 'custom' })
const source = '/src/components/icons/'
try {
  const { createInterfaceIcon } = await vite.ssrLoadModule(source + 'InterfaceIcon.tsx')
  const { transportGlyphs } = await vite.ssrLoadModule(source + 'transportGlyphs.ts')
  const { weatherGlyphs } = await vite.ssrLoadModule(source + 'weatherGlyphs.ts')
  const { glyphs, dayColors } = JSON.parse(readFileSync('src/components/icons/interfaceArtwork.json', 'utf8'))
  const styles = ['icon-motion.css','icon-artwork.css'].map(name => readFileSync('src/styles/' + name, 'utf8')).join('\n')
  const markup = (Icon, size) => renderToStaticMarkup(createElement(Icon, { size }))
  const all = { interface: Object.keys(glyphs), transport: Object.keys(transportGlyphs), weather: Object.keys(weatherGlyphs) }
  const elements = Object.entries(all).flatMap(([category, names]) => names.flatMap(name => {
    const Icon = createInterfaceIcon(name)
    return (category === 'transport' ? [false, true] : [false]).flatMap(dark =>
      (category === 'transport' ? [16, 24] : [24]).map(size => {
        const svg = markup(Icon, size).replace('<svg ', '<svg data-measure="' + category + ':' + name + '" ')
          // Measure in an oversize coordinate space before fitting the output SVG.
          .replace(/viewBox="[^"]+"/, 'viewBox="-8 -8 48 48"')
        return '<span class="' + (dark ? 'dark' : '') + '">' + svg + '</span>'
      })
    )
  })).join('')
  const measure = function () {
    const icons = Array.from(document.querySelectorAll('svg[data-measure]'))
    const bounds = {}
    function sample() {
      for (const svg of icons) {
        const key = svg.dataset.measure
        const rect = bounds[key] ??= [Infinity, Infinity, -Infinity, -Infinity]
        const toUser = svg.getScreenCTM().inverse()
        for (const shape of svg.querySelectorAll('path,circle')) {
          const style = getComputedStyle(shape)
          if (shape.closest('g') && getComputedStyle(shape.closest('g')).display === 'none') continue
          if (style.fill === 'none' && style.stroke === 'none') continue
          const box = shape.getBBox()
          const transform = toUser.multiply(shape.getScreenCTM())
          const half = style.stroke === 'none' ? 0 : parseFloat(style.strokeWidth) / 2
          const paddingX = Math.hypot(transform.a, transform.c) * half
          const paddingY = Math.hypot(transform.b, transform.d) * half
          for (const [x, y] of [[box.x,box.y],[box.x + box.width,box.y],[box.x,box.y + box.height],[box.x + box.width,box.y + box.height]]) {
            const point = new DOMPoint(x, y).matrixTransform(transform)
            rect[0] = Math.min(rect[0], point.x - paddingX)
            rect[1] = Math.min(rect[1], point.y - paddingY)
            rect[2] = Math.max(rect[2], point.x + paddingX)
            rect[3] = Math.max(rect[3], point.y + paddingY)
          }
        }
      }
    }
    document.documentElement.classList.add('icon-motion-off')
    sample()
    document.documentElement.classList.remove('icon-motion-off')
    const animations = document.getAnimations()
    if (!animations.length) throw new Error('No animated elements were measured.')
    for (const animation of animations) animation.pause()
    for (let step = 0; step <= 24; step++) {
      for (const animation of animations) {
        const phase = step === 24 ? .9999 : step / 24
        animation.currentTime = animation.effect.getComputedTiming().duration * phase - animation.effect.getTiming().delay
      }
      sample()
    }
    document.body.innerHTML = '<pre id="result">' + JSON.stringify(bounds) + '</pre>'
  }

  const page = join(dir, 'measure.html')
  writeFileSync(page, '<!doctype html><meta charset="utf-8"><style>' + styles + '</style><body>' + elements + '<script>(' + measure + ')()</script>')
  const proc = spawnSync(chrome, ['--headless', '--disable-gpu', '--enable-logging=stderr', '--dump-dom', pathToFileURL(page).href], { encoding: 'utf8', maxBuffer: 8 * 1024 ** 2, timeout: 90000 })
  const raw = proc.stdout?.match(/<pre id="result">([^<]+)<\/pre>/)?.[1]
  if (!raw) throw new Error('Measuring rendered icons failed: ' + (proc.stderr || proc.error || proc.status))
  const measured = JSON.parse(raw)
  const boxes = Object.fromEntries(Object.entries(all).map(([category, names]) => [category, Object.fromEntries(names.map(name => {
    const [left, top, right, bottom] = measured[category + ':' + name]
    if (!(right > left && bottom > top)) throw new Error('Invalid box for ' + name)
    // Round outwards to keep anti-aliased strokes inside the SVG viewport.
    const x = Math.floor(left * 100) / 100
    const y = Math.floor(top * 100) / 100
    const width = Number((Math.ceil(right * 100) / 100 - x).toFixed(2))
    const height = Number((Math.ceil(bottom * 100) / 100 - y).toFixed(2))
    return [name, [x, y, width, height]]
  }))]))
  const json = (value, indent = '') => Object.entries(value).map(([key, box]) => indent + JSON.stringify(key) + ': ' + JSON.stringify(box)).join(',\n')
  const formatted = '{\n' + Object.entries(boxes).map(([category, names]) => '  "' + category + '": {\n' + json(names, '    ') + '\n  }').join(',\n') + '\n}\n'
  writeFileSync('src/components/icons/iconViewBoxes.json', formatted)

  if (out) {
    const svgStyles = styles
      .replaceAll(':is(.dark, .preview-dark) svg[data-vehicle]', '.dark[data-vehicle]')
      .replaceAll('.dark [data-vehicle]', '.dark[data-vehicle]')
      .replaceAll('.dark [data-has-night]', '.dark[data-has-night]')
      .replaceAll('.dark [data-interface-icon]', '.dark[data-interface-icon]')
    for (const [category, names] of Object.entries(all)) {
      for (const theme of category === 'weather' ? [''] : ['light', 'dark']) {
        const folder = join(out, category, theme)
        mkdirSync(folder, { recursive: true })
        for (const name of names) {
          const [x,y,width,height] = boxes[category][name]
          let svg
          if (category === 'interface') {
            const paint = color => color ? theme === 'dark' ? color : (dayColors[color] ?? color) : 'none'
            const body = glyphs[name].map(([d, fill, stroke, weight, opacity]) => '<path d="' + d + '" fill="' + paint(fill) + '" stroke="' + paint(stroke) + '" stroke-width="' + weight + '" opacity="' + opacity + '"/>').join('')
            svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + [x,y,width,height].join(' ') + '" width="' + width + '" height="' + height + '" stroke-linecap="round" stroke-linejoin="round"><title>' + name + '</title>' + body + '</svg>'
          } else {
            const rendered = markup(createInterfaceIcon(name), 24)
            svg = rendered.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')
              .replace(/viewBox="[^"]+"/, 'viewBox="' + [x,y,width,height].join(' ') + '"')
              .replace(/width="24" height="24"/, 'width="' + width + '" height="' + height + '"')
              .replace(/class="/, 'class="' + (theme === 'dark' ? 'dark ' : ''))
              .replace(/aria-hidden="true"/, '')
              .replace(/(<svg[^>]*>)/, '$1<title>' + name + '</title><style><![CDATA[' + svgStyles + ']]></style>')
              .replace(/\sdata-has-night=""/, ' data-has-night="true"')
          }
          writeFileSync(join(folder, name + '.svg'), svg + '\n')
        }
      }
    }
    const license = readFileSync('node_modules/lucide-react/LICENSE')
    writeFileSync(join(out, 'LICENSE-LUCIDE.txt'), license)
  }
  console.log(Object.fromEntries(Object.entries(all).map(([key, names]) => [key, names.length])))
} finally {
  await vite.close()
  rmSync(dir, { recursive: true, force: true })
}

