import { useEffect, useRef, useState } from 'react'
import { isNasMedia, requestSlot } from '../../utils/nasImageQueue'

type Props = React.ImgHTMLAttributes<HTMLImageElement> & { src?: string }

/**
 * `<img>` that loads NAS previews through the shared queue (see
 * utils/nasImageQueue.ts) and only once it is near the viewport. Any other
 * source renders as a plain lazy image.
 */
export default function QueuedImage({ src, onLoad, onError, loading, ...rest }: Props) {
  const ref = useRef<HTMLImageElement>(null)
  const queued = isNasMedia(src)
  const [granted, setGranted] = useState<string | undefined>(queued ? undefined : src)
  const releaseRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    if (!queued) { setGranted(src); return }
    setGranted(undefined)
    const el = ref.current
    if (!el || !src) return
    let cancel: (() => void) | null = null
    const io = new IntersectionObserver(entries => {
      const visible = entries.some(e => e.isIntersecting)
      if (visible && !cancel) {
        cancel = requestSlot(release => {
          releaseRef.current = release
          setGranted(src)
        })
      } else if (!visible && cancel && !releaseRef.current) {
        cancel() // scrolled away before its turn — let others go first
        cancel = null
      }
    }, { rootMargin: '300px' })
    io.observe(el)
    return () => {
      io.disconnect()
      cancel?.()
      releaseRef.current?.()
      releaseRef.current = null
    }
  }, [src, queued])

  const done = () => {
    releaseRef.current?.()
    releaseRef.current = null
  }

  return (
    <img
      ref={ref}
      src={granted}
      loading={queued ? undefined : loading ?? 'lazy'}
      onLoad={e => { done(); onLoad?.(e) }}
      onError={e => { done(); onError?.(e) }}
      {...rest}
    />
  )
}
