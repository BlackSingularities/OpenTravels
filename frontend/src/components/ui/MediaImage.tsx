import { useEffect, useMemo, useState } from 'react'
import { imgUrl } from '../../utils/imageUrl'

interface MediaImageProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  sources: Array<string | null | undefined>
  fallback?: React.ReactNode
}

/**
 * Renders the first working media URL and automatically falls back from a
 * thumbnail to the original image. This is important for imported/legacy data,
 * where a thumbnail may be missing even though the full-size file still exists.
 */
export default function MediaImage({ sources, fallback = null, ...props }: MediaImageProps) {
  const candidates = useMemo(
    () => [...new Set(sources.map(source => imgUrl(source)).filter((source): source is string => Boolean(source)))],
    [sources],
  )
  const [candidateIndex, setCandidateIndex] = useState(0)

  useEffect(() => setCandidateIndex(0), [candidates.join('|')])

  const src = candidates[candidateIndex]
  if (!src) return <>{fallback}</>

  return (
    <img
      {...props}
      src={src}
      onError={event => {
        props.onError?.(event)
        setCandidateIndex(index => index + 1)
      }}
    />
  )
}
