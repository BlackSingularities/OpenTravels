import type { PlanCell, PlanSheet, TravelPlan } from '../../../types'

/** Local row/sheet keys. HTTP LAN hosts do not expose randomUUID. */
export const planId = (prefix = 'plan') =>
  globalThis.crypto?.randomUUID?.() ?? `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`

export type PasteSource = 'html' | 'tsv' | 'csv' | 'text'

export interface PasteAnalysis {
  source: PasteSource
  kind: 'table' | 'text'
  cells: PlanCell[][]
  text: string
  stats: { rows: number; cols: number; filled: number; colored: number; links: number; images: number; dateCells: number; dateLines: number; refs: number }
  suggestedTitle: string
}

const MAX_IMAGE_DATA_URI = 350_000
const NBSP = / /g

const clean = (value: string) => value.replace(NBSP, ' ').replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').trim()

const safeHref = (href: string | null | undefined) => {
  if (!href) return undefined
  try {
    const url = new URL(href, 'https://x.invalid')
    return url.protocol === 'http:' || url.protocol === 'https:' ? (url.host === 'x.invalid' ? undefined : url.href) : undefined
  } catch { return undefined }
}

const safeImage = (src: string | null | undefined) => {
  if (!src) return undefined
  if (src.startsWith('data:image/')) return src.length <= MAX_IMAGE_DATA_URI ? src : undefined
  return safeHref(src)
}

/** Normalises any CSS colour to #rrggbb, dropping transparent/white-on-default noise. */
function normColor(value: string | null | undefined): string | undefined {
  if (!value) return undefined
  const v = value.trim().toLowerCase()
  if (!v || v === 'transparent' || v === 'inherit' || v === 'initial' || v === 'none' || v === 'auto' || v.startsWith('var(')) return undefined
  let m = v.match(/^#([0-9a-f]{3})$/)
  if (m) return `#${m[1].split('').map(c => c + c).join('')}`
  m = v.match(/^#([0-9a-f]{6})/)
  if (m) return `#${m[1]}`
  m = v.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+%?))?\s*\)$/)
  if (m) {
    if (m[4] !== undefined && parseFloat(m[4]) === 0) return undefined
    return `#${[m[1], m[2], m[3]].map(n => Math.min(255, +n).toString(16).padStart(2, '0')).join('')}`
  }
  const named: Record<string, string> = { white: '#ffffff', black: '#000000', red: '#ff0000', green: '#008000', blue: '#0000ff', yellow: '#ffff00', gray: '#808080', grey: '#808080' }
  return named[v]
}

export function luminance(hex: string) {
  const n = parseInt(hex.slice(1), 16)
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(c => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2]
}

/** Text colour for a pasted background when the sheet did not set one (or set an unreadable one). */
export function readableInk(bg: string, fg?: string) {
  const lb = luminance(bg)
  if (fg) {
    const lf = luminance(fg)
    const ratio = (Math.max(lb, lf) + 0.05) / (Math.min(lb, lf) + 0.05)
    if (ratio >= 3) return fg
  }
  return lb > 0.36 ? '#0e2235' : '#f4f7fa'
}

/* ------------------------------------------------------------------ HTML */

function cellText(el: Element): string {
  // innerText is unavailable on detached DOMParser nodes — walk manually and honour <br>/<p>/<div>.
  let out = ''
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) { out += (node.textContent ?? '').replace(/[ \t\n\r]+/g, ' '); return }
    if (!(node instanceof Element)) return
    const tag = node.tagName
    if (tag === 'STYLE' || tag === 'SCRIPT') return
    if (tag === 'BR') { out += '\n'; return }
    const block = tag === 'P' || tag === 'DIV' || tag === 'LI'
    if (block && out && !out.endsWith('\n')) out += '\n'
    node.childNodes.forEach(walk)
    if (block && !out.endsWith('\n')) out += '\n'
  }
  el.childNodes.forEach(walk)
  return clean(out.split('\n').map(line => line.trim()).join('\n').replace(/\n{3,}/g, '\n\n'))
}

/** Excel puts colours in a <style> block keyed by class (xl65 …); Sheets inlines them. */
function classStyles(doc: Document) {
  const map = new Map<string, Record<string, string>>()
  doc.querySelectorAll('style').forEach(style => {
    const css = (style.textContent ?? '').replace(/<!--|-->/g, '')
    for (const m of css.matchAll(/\.([\w-]+)\s*\{([^}]*)\}/g)) {
      const decl: Record<string, string> = {}
      m[2].split(';').forEach(part => { const [k, ...v] = part.split(':'); if (k && v.length) decl[k.trim().toLowerCase()] = v.join(':').trim() })
      map.set(m[1], decl)
    }
  })
  return map
}

function styleOf(el: Element, classes: Map<string, Record<string, string>>) {
  const decl: Record<string, string> = {}
  el.classList.forEach(c => Object.assign(decl, classes.get(c)))
  ;(el.getAttribute('style') ?? '').split(';').forEach(part => { const [k, ...v] = part.split(':'); if (k && v.length) decl[k.trim().toLowerCase()] = v.join(':').trim() })
  return decl
}

export function parseHtmlTable(html: string): PlanCell[][] | null {
  if (typeof DOMParser === 'undefined' || !/<table/i.test(html)) return null
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const table = doc.querySelector('table')
  if (!table) return null
  const classes = classStyles(doc)
  const grid: PlanCell[][] = []
  const trs = Array.from(table.querySelectorAll('tr')).filter(tr => tr.closest('table') === table)
  trs.forEach((tr, r) => {
    grid[r] ??= []
    let c = 0
    const rowStyle = styleOf(tr, classes)
    Array.from(tr.children).filter(el => el.tagName === 'TD' || el.tagName === 'TH').forEach(td => {
      while (grid[r][c]) c++
      const cs = Math.max(1, Math.min(200, parseInt(td.getAttribute('colspan') ?? '1') || 1))
      const rs = Math.max(1, Math.min(500, parseInt(td.getAttribute('rowspan') ?? '1') || 1))
      const st = { ...rowStyle, ...styleOf(td, classes) }
      const inner = td.querySelector('[style*="background"]')
      const innerSt = inner ? styleOf(inner, classes) : {}
      const cell: PlanCell = { v: cellText(td) }
      const bg = normColor(td.getAttribute('bgcolor') ?? st['background-color'] ?? st.background?.split(/\s+/)[0] ?? innerSt['background-color'])
      const fg = normColor(st.color ?? td.querySelector('font[color]')?.getAttribute('color'))
      if (bg && bg !== '#ffffff') cell.bg = bg
      if (fg && fg !== '#000000') cell.fg = fg
      else if (fg === '#000000' && bg) cell.fg = fg
      const weight = st['font-weight']
      if (td.tagName === 'TH' || weight === 'bold' || (weight && +weight >= 600) || td.querySelector('b, strong')) cell.b = true
      if (st['font-style'] === 'italic') cell.i = true
      const align = (st['text-align'] || td.getAttribute('align') || '').toLowerCase()
      if (align === 'center' || align === 'right') cell.a = align === 'center' ? 'c' : 'r'
      const href = safeHref(td.querySelector('a[href]')?.getAttribute('href'))
      if (href) cell.href = href
      const img = safeImage(td.querySelector('img')?.getAttribute('src'))
      if (img) cell.img = img
      if (cs > 1) cell.cs = cs
      if (rs > 1) cell.rs = rs
      for (let dr = 0; dr < rs; dr++) {
        grid[r + dr] ??= []
        for (let dc = 0; dc < cs; dc++) if (dr || dc) grid[r + dr][c + dc] = { v: '', x: 1 }
      }
      grid[r][c] = cell
      c += cs
    })
  })
  return squareUp(grid)
}

/* ------------------------------------------------------------- TSV / CSV */

/** RFC-4180-ish splitter: Excel/Sheets quote cells that contain tabs, newlines or quotes. */
export function parseDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  let i = 0
  const src = text.replace(/\r\n?/g, '\n')
  while (i < src.length) {
    const ch = src[i]
    if (quoted) {
      if (ch === '"') { if (src[i + 1] === '"') { field += '"'; i += 2; continue } quoted = false; i++; continue }
      field += ch; i++; continue
    }
    if (ch === '"' && field.trim() === '') { quoted = true; field = ''; i++; continue }
    if (ch === delimiter) { row.push(field); field = ''; i++; continue }
    if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; continue }
    field += ch; i++
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row) }
  while (rows.length && rows[rows.length - 1].every(v => !v.trim())) rows.pop()
  return rows
}

function looksDelimited(text: string, delimiter: string) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n').filter(l => l.trim())
  if (lines.length < 1) return false
  const withDelim = lines.filter(l => l.includes(delimiter)).length
  return delimiter === '\t' ? withDelim >= Math.max(1, Math.ceil(lines.length * 0.4)) : withDelim >= Math.max(2, Math.ceil(lines.length * 0.8))
}

function squareUp(grid: PlanCell[][]): PlanCell[][] {
  const width = Math.max(0, ...grid.map(r => r?.length ?? 0))
  return grid.map(r => Array.from({ length: width }, (_, c) => r?.[c] ?? { v: '' }))
}

/* ----------------------------------------------------------- utilities */

export const DATE_RE = /^\s*(\d{1,2})[./-](\d{1,2})(?:[./-](\d{2,4}))?\b/
export const ISO_DATE_RE = /^\s*(\d{4})-(\d{2})-(\d{2})\b/
export const REF_RE = /(\d{1,3})¦/g

/** dd.mm[.yyyy] or yyyy-mm-dd → yyyy-mm-dd; year defaults to the trip's start year. */
export function toIsoDate(text: string, fallbackYear?: number): string | undefined {
  const iso = text.match(ISO_DATE_RE)
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`
  const m = text.match(DATE_RE)
  if (!m) return undefined
  const d = +m[1], mo = +m[2]
  if (d < 1 || d > 31 || mo < 1 || mo > 12) return undefined
  let y = m[3] ? +m[3] : fallbackYear ?? new Date().getFullYear()
  if (y < 100) y += 2000
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

/** Removes completely empty trailing rows/columns (and optionally inner ones). */
export function trimGrid(cells: PlanCell[][], inner = false): PlanCell[][] {
  const empty = (c: PlanCell) => !c.x && !c.v.trim() && !c.img && !c.cs && !c.rs
  let rows = cells
  if (inner) rows = rows.filter(r => !r.every(empty))
  else { let end = rows.length; while (end > 0 && rows[end - 1].every(empty)) end--; rows = rows.slice(0, end) }
  if (!rows.length) return []
  const width = rows[0].length
  const keep = Array.from({ length: width }, (_, c) => rows.some(r => !empty(r[c] ?? { v: '' })))
  if (!inner) { let last = width - 1; while (last >= 0 && !keep[last]) last--; for (let c = 0; c < width; c++) keep[c] = c <= last }
  // Never drop a column that a span covers — it would break the merge geometry.
  rows.forEach(r => r.forEach((cell, c) => { if (cell.cs && cell.cs > 1) for (let k = c; k < c + cell.cs; k++) keep[k] = true }))
  return rows.map(r => r.filter((_, c) => keep[c]))
}

export function transposeGrid(cells: PlanCell[][]): PlanCell[][] {
  if (!cells.length) return []
  return cells[0].map((_, c) => cells.map(row => {
    const cell = row[c]
    if (!cell.cs && !cell.rs) return cell
    const { cs, rs, ...rest } = cell
    const out: PlanCell = { ...rest }
    if (rs) out.cs = rs
    if (cs) out.rs = cs
    return out
  }))
}

export function gridToTsv(cells: PlanCell[][]) {
  const q = (v: string) => /[\t\n"]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
  return cells.map(r => r.map(c => q(c.x ? '' : c.v)).join('\t')).join('\n')
}

export function gridToCsv(cells: PlanCell[][]) {
  const q = (v: string) => /[;\n",]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
  return '﻿' + cells.map(r => r.map(c => q(c.x ? '' : c.v)).join(';')).join('\r\n')
}

/* ------------------------------------------------------------- analysis */

export function analyzePaste(html: string, text: string, force?: 'table' | 'text'): PasteAnalysis {
  let source: PasteSource = 'text'
  let cells: PlanCell[][] = []
  const plain = (text ?? '').replace(/\r\n?/g, '\n')
  if (force !== 'text') {
    const fromHtml = html ? parseHtmlTable(html) : null
    if (fromHtml && fromHtml.length && fromHtml[0].length > 1) { cells = fromHtml; source = 'html' }
    else if (looksDelimited(plain, '\t')) { cells = parseDelimited(plain, '\t').map(r => r.map(v => ({ v: clean(v) }))); source = 'tsv' }
    else if (looksDelimited(plain, ';')) { cells = parseDelimited(plain, ';').map(r => r.map(v => ({ v: clean(v) }))); source = 'csv' }
    else if (force === 'table' && plain.trim()) { cells = parseDelimited(plain, ',').map(r => r.map(v => ({ v: clean(v) }))); source = 'csv' }
    cells = trimGrid(squareUp(cells))
  }
  const kind: 'table' | 'text' = cells.length && cells[0].length > 1 ? 'table' : 'text'
  const textValue = kind === 'text' ? plain.replace(NBSP, ' ').replace(/[ \t]+$/gm, '').replace(/^\n+|\n+$/g, '') : ''
  const flat = cells.flat()
  const lines = textValue.split('\n')
  const stats = {
    rows: kind === 'table' ? cells.length : lines.filter(l => l.trim()).length,
    cols: kind === 'table' ? cells[0].length : 0,
    filled: flat.filter(c => !c.x && c.v.trim()).length,
    colored: flat.filter(c => c.bg).length,
    links: flat.filter(c => c.href).length,
    images: flat.filter(c => c.img).length,
    dateCells: flat.filter(c => c.v.length < 24 && (DATE_RE.test(c.v) || ISO_DATE_RE.test(c.v))).length,
    dateLines: lines.filter(l => DATE_RE.test(l)).length,
    refs: (textValue.match(REF_RE) ?? []).length,
  }
  const dates = (kind === 'table' ? flat.map(c => c.v) : lines).map(v => toIsoDate(v)).filter((d): d is string => !!d).sort()
  const short = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`
  const heading = kind === 'text' ? lines.find(l => l.trim())?.trim() ?? '' : ''
  const suggestedTitle = heading && heading.length <= 40 && !DATE_RE.test(heading)
    ? (dates.length > 1 ? `${heading} ${short(dates[0])}–${short(dates[dates.length - 1])}` : heading)
    : dates.length > 1 ? `${kind === 'table' ? 'Rozpiska' : 'Terminarz'} ${short(dates[0])}–${short(dates[dates.length - 1])}`
      : kind === 'table' ? 'Tabela planu' : 'Notatka planu'
  return { source, kind, cells, text: textValue, stats, suggestedTitle }
}

export function sheetFromAnalysis(a: PasteAnalysis, opts: { title: string; headerRow: boolean; headerCol: boolean; colors: boolean; dropEmpty: boolean }): PlanSheet {
  const cells = opts.dropEmpty ? trimGrid(a.cells, true) : a.cells
  return {
    id: planId('sheet'),
    title: opts.title.trim() || (a.kind === 'table' ? 'Tabela planu' : 'Notatka planu'),
    kind: a.kind,
    ...(a.kind === 'table' ? { cells } : { text: a.text }),
    view: { headerRow: opts.headerRow, headerCol: opts.headerCol, colors: opts.colors && a.stats.colored > 0, merge: false, transpose: false, density: 'normal', wrap: true },
    source: a.source,
    createdAt: new Date().toISOString(),
  }
}

/* ---------------------------------------------- conversion into day plan */

type Day = TravelPlan['days'][number]

/** Columns (or rows) whose header is a date become day entries; every other labelled cell becomes "label: value". */
export function daysFromTable(cells: PlanCell[][], fallbackYear?: number): Day[] {
  if (!cells.length) return []
  const headerRowDates = cells[0].filter(c => toIsoDate(c.v, fallbackYear)).length
  const headerColDates = cells.filter(r => toIsoDate(r[0]?.v ?? '', fallbackYear)).length
  const grid = headerColDates > headerRowDates ? transposeGrid(cells) : cells
  const labels = grid.map(r => r[0]?.v.split('\n')[0].trim() ?? '')
  const out: Day[] = []
  grid[0].forEach((head, c) => {
    const date = toIsoDate(head.v, fallbackYear)
    if (!date) return
    const parts: string[] = []
    let place = ''
    for (let r = 1; r < grid.length; r++) {
      const v = grid[r][c]?.x ? '' : grid[r][c]?.v.trim()
      if (!v) continue
      const label = labels[r]
      if (!place && /miejsce|miasto|trasa|place|city|route/i.test(label)) place = v
      parts.push(label ? `${label}: ${v.replace(/\n/g, ' ')}` : v)
    }
    if (parts.length) out.push({ id: planId(), date, time: '', place, description: parts.join('\n') })
  })
  return out
}

/** "17.07 Łódź −1¦🚆→ Kraków" lines → one day entry each; references are expanded into the description. */
export function daysFromText(text: string, fallbackYear?: number): Day[] {
  const defs = refDefinitions(text)
  const out: Day[] = []
  text.split('\n').forEach(line => {
    const m = line.match(DATE_RE)
    if (!m) return
    const date = toIsoDate(line, fallbackYear)
    if (!date) return
    const rest = line.slice(m[0].length).trim()
    const used = Array.from(rest.matchAll(REF_TOKEN_RE))
    const place = rest.replace(/[−-]?\s*\d{1,3}¦[^\s→]*/g, ' ').replace(/[□()]/g, ' ').replace(/\s+/g, ' ').replace(/\s*→\s*/g, ' → ').replace(/(→\s*)+/g, '→ ').replace(/^→\s*|\s*→$/g, '').trim()
    const extra = used.map(r => defs.get(r[1], r[2])).filter(Boolean).map(d => `- ${d}`)
    out.push({ id: planId(), date, time: '', place, description: [rest, ...extra].join('\n') })
  })
  return out
}

/** Reference token after "N¦": the symbol chunk up to whitespace or an arrow, e.g. "🚆", "(🚌/🚆)". */
export const REF_TOKEN_RE = /(\d{1,3})¦([^\s→]*)/g
export const refKey = (n: string, sym: string) => `${n}¦${sym.includes('(') ? sym : sym.replace(/\)+$/, '')}`

/** "1¦🚆 05:40-08:58, PKP…" definitions. Sections reuse numbers ("1¦🚆" vs "1¦🏠"), so they are keyed by number + symbol. */
export function refDefinitions(text: string) {
  const defs = new Map<string, string>()
  const byNumber = new Map<string, string[]>()
  text.split('\n').forEach(line => {
    const m = line.trim().match(/^(\d{1,3})¦(\S*)\s*(.*)$/)
    if (!m) return
    const value = `${m[2]} ${m[3]}`.trim()
    defs.set(refKey(m[1], m[2]), value)
    byNumber.set(m[1], [...(byNumber.get(m[1]) ?? []), value])
  })
  return {
    get(n: string, sym = '') {
      return defs.get(refKey(n, sym)) ?? (byNumber.get(n)?.length === 1 ? byNumber.get(n)![0] : undefined)
    },
    isDefinitionLine: (line: string) => /^\s*\d{1,3}¦/.test(line),
    size: defs.size,
  }
}
