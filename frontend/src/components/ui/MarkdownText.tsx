import type { ReactNode } from 'react'
import AppIcon from '../icons/AppIcon'
import { t } from '../../i18n'

interface MarkdownTextProps {
  text?: string | null
  className?: string
}

type Block =
  | { type: 'heading'; level: 1 | 2 | 3; text: string }
  | { type: 'quote'; text: string }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'paragraph'; lines: string[] }

function parseBlocks(markdown: string): Block[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n')
  const blocks: Block[] = []
  let paragraph: string[] = []

  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push({ type: 'paragraph', lines: paragraph })
      paragraph = []
    }
  }

  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i]
    const line = raw.trim()
    if (!line) {
      flushParagraph()
      continue
    }

    const heading = /^(#{1,3})\s+(.+)$/.exec(line)
    if (heading) {
      flushParagraph()
      blocks.push({ type: 'heading', level: heading[1].length as 1 | 2 | 3, text: heading[2] })
      continue
    }

    const quote = /^>\s?(.+)$/.exec(line)
    if (quote) {
      flushParagraph()
      blocks.push({ type: 'quote', text: quote[1] })
      continue
    }

    const unordered = /^[-*]\s+(.+)$/.exec(line)
    const ordered = /^\d+[.)]\s+(.+)$/.exec(line)
    if (unordered || ordered) {
      flushParagraph()
      const isOrdered = !!ordered
      const items: string[] = []
      while (i < lines.length) {
        const current = lines[i].trim()
        const item = isOrdered ? /^\d+[.)]\s+(.+)$/.exec(current) : /^[-*]\s+(.+)$/.exec(current)
        if (!item) break
        items.push(item[1])
        i += 1
      }
      i -= 1
      blocks.push({ type: 'list', ordered: isOrdered, items })
      continue
    }

    paragraph.push(raw)
  }

  flushParagraph()
  return blocks
}

function renderInline(text: string): ReactNode[] {
  const nodes: ReactNode[] = []
  const pattern = /(\*\*[^*]+\*\*|~~[^~]+~~|\*[^*\s][^*]*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\)|https?:\/\/[^\s<>()]+[^\s<>().,;:!?])/g
  let last = 0
  let match: RegExpExecArray | null

  while ((match = pattern.exec(text))) {
    if (match.index > last) nodes.push(text.slice(last, match.index))
    const token = match[0]
    const key = `${match.index}-${token}`
    if (token.startsWith('**')) {
      nodes.push(<strong key={key}>{token.slice(2, -2)}</strong>)
    } else if (token.startsWith('~~')) {
      nodes.push(<s key={key}>{token.slice(2, -2)}</s>)
    } else if (token.startsWith('http')) {
      nodes.push(<a key={key} href={token} target="_blank" rel="noreferrer">{token.replace(/^https?:\/\/(www\.)?/, '').slice(0, 48)}</a>)
    } else if (token.startsWith('*')) {
      nodes.push(<em key={key}>{token.slice(1, -1)}</em>)
    } else if (token.startsWith('`')) {
      nodes.push(<code key={key}>{token.slice(1, -1)}</code>)
    } else {
      const link = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(token)
      nodes.push(
        <a key={key} href={link?.[2]} target="_blank" rel="noreferrer">
          {link?.[1] ?? token}
        </a>,
      )
    }
    last = match.index + token.length
  }

  if (last < text.length) nodes.push(text.slice(last))
  return nodes
}

export default function MarkdownText({ text, className }: MarkdownTextProps) {
  const content = String(text ?? '').trim()
  if (!content) return null

  return (
    <div className={className ? `markdown-text ${className}` : 'markdown-text'}>
      {parseBlocks(content).map((block, index) => {
        if (block.type === 'heading') {
          const Tag = `h${block.level}` as 'h1' | 'h2' | 'h3'
          return <Tag key={index}>{renderInline(block.text)}</Tag>
        }
        if (block.type === 'quote') {
          return <blockquote key={index}>{renderInline(block.text)}</blockquote>
        }
        if (block.type === 'list') {
          const Tag = block.ordered ? 'ol' : 'ul'
          return (
            <Tag key={index}>
              {block.items.map((item, itemIndex) => {
                const task = /^\[([ xX])\]\s+(.*)$/.exec(item)
                return task
                  ? <li key={itemIndex} className={`is-task${task[1] !== ' ' ? ' is-done' : ''}`}><AppIcon name={task[1] === ' ' ? 'square' : 'square-check'} className="md-check" size="1em" title={task[1] === ' ' ? t('Do zrobienia') : t('Zrobione')} />{renderInline(task[2])}</li>
                  : <li key={itemIndex}>{renderInline(item)}</li>
              })}
            </Tag>
          )
        }
        return (
          <p key={index}>
            {block.lines.map((line, lineIndex) => (
              <span key={lineIndex}>
                {lineIndex > 0 && <br />}
                {renderInline(line)}
              </span>
            ))}
          </p>
        )
      })}
    </div>
  )
}
