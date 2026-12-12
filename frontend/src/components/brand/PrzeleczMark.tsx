import source from './przelecz.svg?raw'

const mark = source.slice(source.indexOf('>') + 1, source.lastIndexOf('</svg>'))

export default function PrzeleczMark({ className, size = 48 }: { className?: string; size?: number }) {
  return (
    <svg viewBox="0 0 72 72" width={size} height={size} className={className} aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: mark }} />
  )
}
