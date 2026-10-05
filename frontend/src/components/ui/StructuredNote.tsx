import AppIcon, { type AppIconName } from '../icons/AppIcon'

/* Free-text notes laid out as short points + a fact row ("Label: value" sentences,
   each with an icon). Shared by the journey tickets and every detail modal. */

// abbreviations that end a "sentence" only seemingly: before a number (ok. 10)
// or before a proper name (ul. Długa, St. George)
const ABBR_NUM = /(?:^|\s)(?:ok|np|nr|godz|min|tj|ew|wg|ca|approx)\.$/i
const ABBR_NAME = /(?:^|\s)(?:ul|al|pl|os|św|im|St|Dr|Mr|Mrs|Ms)\.$/

function splitSentences(text: string): string[] {
  const raw = text.replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+(?=[A-ZĄĆĘŁŃÓŚŹŻ0-9„"(])/)
  const out: string[] = []
  for (const part of raw) {
    const prev = out[out.length - 1]
    if (prev && (ABBR_NAME.test(prev) || (ABBR_NUM.test(prev) && /^\d/.test(part)))) out[out.length - 1] += ` ${part}`
    else out.push(part)
  }
  return out.map(x => x.trim()).filter(Boolean)
}

const FACT = /^([A-ZĄĆĘŁŃÓŚŹŻa-ząćęłńóśźż][^:]{1,38}):\s+(.+?)\.?$/

// every fact label gets an icon, picked from what it talks about
const FACT_ICONS: Array<[RegExp, AppIconName]> = [
  [/metr|stacj|przystan|peron/i, 'metro'],
  [/bilet|wejści|rezerwac|voucher/i, 'ticket'],
  [/potwierdz|numer|kod|id\b|nr\b/i, 'key'],
  [/godzin|czas|otwar|zamkn/i, 'clock'],
  [/data|termin|dzień/i, 'calendar'],
  [/adres|lokalizac|miejsc|wejście/i, 'pin'],
  [/cen|koszt|opłat|płatn|kwot/i, 'wallet'],
  [/osob|dorosł|dzieck|pasażer|gości/i, 'people'],
  [/telefon|mail|kontakt/i, 'mail'],
  [/wifi|internet/i, 'wifi'],
  [/strona|link|www/i, 'link'],
]
export const factIcon = (label: string): AppIconName => FACT_ICONS.find(([re]) => re.test(label))?.[1] ?? 'info'

/** Free text as stored: usually a string, but some imports keep a list (e.g. receipt lines). */
export type NoteValue = string | string[] | null | undefined | unknown

export function parseNote(value?: NoteValue): { plain?: string; facts: Array<[string, string]>; points: string[] } {
  const facts: Array<[string, string]> = []
  const points: string[] = []
  // a list is already a set of points — keep each line as one
  if (Array.isArray(value)) return { facts, points: value.map(v => String(v ?? '').trim()).filter(Boolean) }
  const text = value == null ? '' : String(value)
  if (!text.trim()) return { facts, points }
  const sentences = splitSentences(text)
  if (sentences.length < 2) return { plain: text, facts, points }
  for (const sentence of sentences) {
    const m = sentence.match(FACT)
    if (m && m[2].length <= 90) facts.push([m[1], m[2]])
    else points.push(sentence.replace(/\.$/, ''))
  }
  return { facts, points }
}

/** Free-text notes. "Label: value" sentences become a small fact grid,
 *  the rest a list of points; a one-liner stays a plain line. */
export default function StructuredNote({ text, className, withFacts = true }: { text?: NoteValue; className?: string; withFacts?: boolean }) {
  const { plain, facts: all, points } = parseNote(text)
  if (plain) return <p className={`note${className ? ` ${className}` : ''}`}>{plain}</p>
  const facts = withFacts ? all : []
  if (!points.length && !facts.length) return null
  return (
    <div className={`note${className ? ` ${className}` : ''}`}>
      {points.length > 0 && (
        <ul className={`note-points${points.length > 2 ? ' is-cols' : ''}`}>
          {points.map((pt, i) => <li key={i}>{pt}</li>)}
        </ul>
      )}
      {facts.length > 0 && (
        <dl className="note-facts">
          {facts.map(([k, v], i) => <div key={i}><dt><AppIcon name={factIcon(k)} size={11} />{k}</dt><dd className="num">{v}</dd></div>)}
        </dl>
      )}
    </div>
  )
}
