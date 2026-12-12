import { useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { isImageFile } from '../../utils/fileType'
import { t } from '../../i18n'

/** Same syntax as the `accept` attribute of `<input type="file">`. */
export function matchesAccept(file: File, accept?: string): boolean {
  if (!accept) return true
  const name = file.name.toLowerCase()
  return accept.split(',').map(entry => entry.trim().toLowerCase()).filter(Boolean).some(token => {
    if (token.startsWith('.')) return name.endsWith(token)
    if (token === 'image/*') return isImageFile(file)
    if (token.endsWith('/*')) return file.type.startsWith(token.slice(0, -1))
    return file.type === token
  })
}

interface FileDropAreaProps {
  /** Receives only the files matching `accept` (just the first one unless `multiple`). */
  onFiles: (files: File[]) => void
  accept?: string
  multiple?: boolean
  disabled?: boolean
  /** Shown over the area while files are dragged above it. */
  hint?: string
  className?: string
  style?: CSSProperties
  children: ReactNode
}

/**
 * Wraps an upload field so files can also be dropped onto it — one or many at
 * once. Files that don't match `accept` are ignored, like the picker would.
 */
export default function FileDropArea({
  onFiles, accept, multiple = true, disabled, hint = t('Upuść pliki tutaj'), className, style, children,
}: FileDropAreaProps) {
  const [dragOver, setDragOver] = useState(false)
  // dragenter/dragleave fire for every child element — count them so the
  // highlight doesn't flicker while the cursor moves across the field.
  const depth = useRef(0)

  const hasFiles = (e: React.DragEvent) => Array.from(e.dataTransfer.types).includes('Files')

  return (
    <div
      className={`file-drop-area${dragOver ? ` ${t('drag-over')}` : ''}${className ? ` ${className}` : ''}`}
      style={style}
      data-drop-hint={hint}
      onDragEnter={e => {
        if (disabled || !hasFiles(e)) return
        e.preventDefault()
        depth.current += 1
        setDragOver(true)
      }}
      onDragOver={e => {
        if (disabled || !hasFiles(e)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'copy'
      }}
      onDragLeave={() => {
        if (depth.current === 0) return
        depth.current -= 1
        if (depth.current === 0) setDragOver(false)
      }}
      onDrop={e => {
        if (disabled || !hasFiles(e)) return
        e.preventDefault()
        e.stopPropagation()
        depth.current = 0
        setDragOver(false)
        const files = Array.from(e.dataTransfer.files).filter(f => matchesAccept(f, accept))
        if (files.length) onFiles(multiple ? files : files.slice(0, 1))
      }}
    >
      {children}
    </div>
  )
}
