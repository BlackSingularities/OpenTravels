import { useState } from 'react'
import { Image } from 'lucide-react'
import { clsx } from 'clsx'

interface ImageWithFallbackProps {
  src?: string | null
  alt?: string
  className?: string
}

export default function ImageWithFallback({ src, alt = '', className }: ImageWithFallbackProps) {
  const [error, setError] = useState(false)

  if (!src || error) {
    return (
      <div className={clsx('flex items-center justify-center bg-gray-100 dark:bg-gray-800', className)}>
        <Image size={24} className="text-gray-300 dark:text-gray-600" />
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
    />
  )
}
