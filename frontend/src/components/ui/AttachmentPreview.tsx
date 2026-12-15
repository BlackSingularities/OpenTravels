import { useEffect, useMemo, useState } from 'react'
import { FileText, ImageOff, X } from '../icons/symbols'
import { mediaUrl } from '../../config/env'
import MediaImage from './MediaImage'
import { isPdfUrl, pdfThumbUrl } from '../../utils/pdfThumb'
import { isImageFile } from '../../utils/fileType'
import { t } from '../../i18n'

const IMAGE_EXTENSIONS = /\.(?:avif|bmp|gif|heic|heif|jpe?g|png|svg|webp)$/i

export function attachmentName(url: string): string {
  const raw = url.split('?')[0].split('/').pop() ?? t('załącznik')
  const match = raw.match(/^[0-9a-f]{12}_(.+)$/i)
  try {
    return decodeURIComponent(match ? match[1] : raw)
  } catch {
    return match ? match[1] : raw
  }
}

function isImageAttachment(url?: string, file?: File): boolean {
  if (file) return isImageFile(file)
  return IMAGE_EXTENSIONS.test((url ?? '').split('?')[0])
}

interface AttachmentPreviewProps {
  url?: string
  file?: File
  label?: string
  onRemove?: () => void
}

export default function AttachmentPreview({ url, file, label, onRemove }: AttachmentPreviewProps) {
  const [localUrl, setLocalUrl] = useState<string>()
  const name = label ?? file?.name ?? attachmentName(url ?? '')
  const image = isImageAttachment(url, file)

  useEffect(() => {
    if (!file) {
      setLocalUrl(undefined)
      return
    }
    const next = URL.createObjectURL(file)
    setLocalUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [file])

  const href = useMemo(() => localUrl ?? (url ? (mediaUrl(url) ?? url) : undefined), [localUrl, url])
  const fallback = (
    <span className="attachment-preview__fallback" title={image ? t('Nie udało się wyświetlić obrazu') : name}>
      {image ? <ImageOff size={21} /> : <FileText size={21} />}
      <small>{image ? t('Brak podglądu') : t('Dokument')}</small>
    </span>
  )

  return (
    <article className={`attachment-preview${image ? ' attachment-preview--image' : ''}`}>
      {href ? (
        <a className="attachment-preview__visual" href={href} target="_blank" rel="noopener noreferrer" title={t('Otwórz: {name}', { name })}>
          {image ? <MediaImage sources={[localUrl, url]} alt={name} fallback={fallback} />
            : url && isPdfUrl(url) ? <MediaImage className="is-page" sources={[pdfThumbUrl(url)]} alt={name} fallback={fallback} /> : fallback}
        </a>
      ) : (
        <div className="attachment-preview__visual">{fallback}</div>
      )}
      <div className="attachment-preview__meta">
        <span title={name}>{name}</span>
        <small>{image ? t('Obraz') : t('Plik')}</small>
      </div>
      {onRemove && (
        <button type="button" className="attachment-preview__remove" title={t('Usuń: {name}', { name })} aria-label={t('Usuń: {name}', { name })} onClick={onRemove}>
          <X size={13} />
        </button>
      )}
    </article>
  )
}
