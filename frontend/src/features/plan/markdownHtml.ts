/**
 * Markdown ⇄ HTML for the plan's WYSIWYG text blocks.
 * Storage stays markdown (the subset MarkdownText renders), so the read view,
 * Android and the AI prompts all read the same text.
 */

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function inlineToHtml(text: string): string {
  const pattern = /(\*\*[^*]+\*\*|~~[^~]+~~|\*[^*\s][^*]*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\)|https?:\/\/[^\s<>()]+[^\s<>().,;:!?])/g
  let out = ''; let last = 0; let m: RegExpExecArray | null
  while ((m = pattern.exec(text))) {
    out += esc(text.slice(last, m.index))
    const t = m[0]
    if (t.startsWith('**')) out += `<strong>${inlineToHtml(t.slice(2, -2))}</strong>`
    else if (t.startsWith('~~')) out += `<s>${inlineToHtml(t.slice(2, -2))}</s>`
    else if (t.startsWith('`')) out += `<code>${esc(t.slice(1, -1))}</code>`
    else if (t.startsWith('*')) out += `<em>${inlineToHtml(t.slice(1, -1))}</em>`
    else if (t.startsWith('http')) out += `<a href="${esc(t)}">${esc(t)}</a>`
    else { const l = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(t); out += l ? `<a href="${esc(l[2])}">${esc(l[1])}</a>` : esc(t) }
    last = m.index + t.length
  }
  return out + esc(text.slice(last))
}

export function mdToHtml(md: string): string {
  const lines = md.replace(/\r\n/g, '\n').split('\n')
  const out: string[] = []
  let para: string[] = []
  const flush = () => { if (para.length) { out.push(`<p>${para.map(inlineToHtml).join('<br>')}</p>`); para = [] } }
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]; const line = raw.trim()
    if (!line) { flush(); continue }
    const h = /^(#{1,3})\s+(.+)$/.exec(line)
    if (h) { flush(); const lv = h[1].length === 1 ? 2 : h[1].length === 2 ? 2 : 3; out.push(`<h${lv}>${inlineToHtml(h[2])}</h${lv}>`); continue }
    const q = /^>\s?(.*)$/.exec(line)
    if (q) { flush(); out.push(`<blockquote>${inlineToHtml(q[1])}</blockquote>`); continue }
    const ul = /^[-*]\s+(.*)$/, ol = /^\d+[.)]\s+(.*)$/
    if (ul.test(line) || ol.test(line)) {
      flush()
      const ordered = ol.test(line); const re = ordered ? ol : ul
      const items: string[] = []
      while (i < lines.length && re.test(lines[i].trim())) { items.push(re.exec(lines[i].trim())![1]); i++ }
      i--
      const tasks = !ordered && items.every(it => /^\[[ xX]\]\s/.test(it))
      if (tasks) out.push(`<ul data-tasks="1">${items.map(it => `<li data-done="${/^\[[xX]\]/.test(it) ? 1 : 0}">${inlineToHtml(it.slice(4)) || '<br>'}</li>`).join('')}</ul>`)
      else out.push(`<${ordered ? 'ol' : 'ul'}>${items.map(it => `<li>${inlineToHtml(it) || '<br>'}</li>`).join('')}</${ordered ? 'ol' : 'ul'}>`)
      continue
    }
    para.push(raw.trim())
  }
  flush()
  return out.join('')
}

const BLOCK_TAGS = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'UL', 'OL', 'LI', 'TABLE', 'PRE', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER'])

function inlineMd(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? '').replace(/ /g, ' ').replace(/[\t ]+/g, ' ')
  if (!(node instanceof HTMLElement)) return ''
  if (node.tagName === 'BR') return '\n'
  const inner = Array.from(node.childNodes).map(inlineMd).join('')
  if (!inner.trim()) return inner
  const wrap = (mark: string) => {
    const lead = inner.match(/^\s*/)![0]; const trail = inner.match(/\s*$/)![0]
    return `${lead}${mark}${inner.trim()}${mark}${trail}`
  }
  const style = node.getAttribute('style') ?? ''
  switch (node.tagName) {
    case 'STRONG': case 'B': return wrap('**')
    case 'EM': case 'I': return wrap('*')
    case 'S': case 'DEL': case 'STRIKE': return wrap('~~')
    case 'CODE': return `\`${node.textContent ?? ''}\``
    case 'A': {
      const href = node.getAttribute('href') ?? ''
      if (!/^https?:\/\//i.test(href)) return inner
      return inner.trim() === href ? href : `[${inner.trim()}](${href})`
    }
    case 'SPAN':
      if (/font-weight:\s*(bold|[6-9]00)/.test(style)) return wrap('**')
      if (/font-style:\s*italic/.test(style)) return wrap('*')
      return inner
    default: return inner
  }
}

/** Serialises a run of nodes (an editor's children or a fragment) to markdown. */
export function nodesToMd(nodes: Iterable<Node>): string {
  const blocks: string[] = []
  let inline = ''
  const flushInline = () => { const t = inline.replace(/\n+$/, '').trim(); if (t) blocks.push(t); inline = '' }
  const lineOf = (el: Node) => inlineMd(el).replace(/\n+$/, '').trim()
  for (const node of nodes) {
    if (!(node instanceof HTMLElement) || !BLOCK_TAGS.has(node.tagName)) { inline += inlineMd(node); continue }
    flushInline()
    const tag = node.tagName
    if (/^H[1-6]$/.test(tag)) { const t = lineOf(node); if (t) blocks.push(`${tag === 'H1' || tag === 'H2' ? '##' : '###'} ${t.replace(/\n/g, ' ')}`) }
    else if (tag === 'BLOCKQUOTE') { const t = lineOf(node); if (t) blocks.push(t.split('\n').map(l => `> ${l}`).join('\n')) }
    else if (tag === 'UL' || tag === 'OL') {
      const tasks = node.dataset.tasks === '1'
      const items = Array.from(node.children).filter(c => c.tagName === 'LI').map((li, i) => {
        const text = lineOf(li).replace(/\n/g, ' ')
        if (tasks) return `- [${(li as HTMLElement).dataset.done === '1' ? 'x' : ' '}] ${text}`
        return tag === 'OL' ? `${i + 1}. ${text}` : `- ${text}`
      }).filter(l => !/^(-|\d+\.) (\[[ x]\] )?$/.test(l) || tasks)
      if (items.length) blocks.push(items.join('\n'))
    } else if (tag === 'TABLE') {
      const rows = Array.from(node.querySelectorAll('tr')).map(tr => Array.from(tr.children).map(td => lineOf(td).replace(/\n/g, ' ')).join(' | '))
      if (rows.length) blocks.push(rows.join('\n'))
    } else {
      // P/DIV may nest blocks (pasted content); recurse when they do.
      const hasBlocks = Array.from(node.children).some(c => BLOCK_TAGS.has(c.tagName))
      const t = hasBlocks ? nodesToMd(node.childNodes) : lineOf(node)
      if (t) blocks.push(t)
    }
  }
  flushInline()
  return blocks.join('\n\n')
}

export const htmlToMd = (html: string) => {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  doc.querySelectorAll('script, style, meta, link, title, img, svg').forEach(n => n.remove())
  return nodesToMd(doc.body.childNodes)
}
