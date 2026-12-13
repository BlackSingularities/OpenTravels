import daySource from './przelecz.svg?raw'
import nightSource from './przelecz-night.svg?raw'

function markBody(source: string) {
  return source.slice(source.indexOf('>') + 1, source.lastIndexOf('</svg>')).replace(/\s+id="[^"]+"/g, '')
}

const dayMark = markBody(daySource)
const nightMark = markBody(nightSource)

export default function PrzeleczMark({ className, size = 48 }: { className?: string; size?: number }) {
  return (
    <svg viewBox="0 0 72 72" width={size} height={size} className={className} aria-hidden="true">
      <g className="brand-mark-day" dangerouslySetInnerHTML={{ __html: dayMark }} />
      <g className="brand-mark-night" dangerouslySetInnerHTML={{ __html: nightMark }} />
    </svg>
  )
}
