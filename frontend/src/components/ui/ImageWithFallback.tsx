import { useState } from 'react'
import { Image } from '../icons/symbols'
import { clsx } from 'clsx'

interface ImageWithFallbackProps {
  src?: string | null
  alt?: string
  className?: string
  onClick?: () => void
}

export default function ImageWithFallback({ src, alt = '', className, onClick }: ImageWithFallbackProps) {
  const [error, setError] = useState(false)

  if (!src || error) {
    return (
      <div className={clsx('img-fallback', className)} onClick={onClick}>
        <Image size={24} />
      </div>
    )
  }

  return (
    <img
      src={src}
      alt={alt}
      className={className}
      onError={() => setError(true)}
      loading="lazy"
      onClick={onClick}
    />
  )
}
