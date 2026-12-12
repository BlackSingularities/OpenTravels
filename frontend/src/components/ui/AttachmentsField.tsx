import { useRef, useState } from 'react'
import { Upload } from '../icons/symbols'
import { editorApi } from '../../api/editor'
import AttachmentPreview from './AttachmentPreview'
import FileDropArea from './FileDropArea'
import { t } from '../../i18n'

const DOC_ACCEPT = 'image/*,.pdf,.txt'

interface AttachmentsFieldProps {
  travelId: string
  /** Stored attachment URLs (PDF/receipt/image). */
  value: string[]
  onChange: (next: string[]) => void
  subfolder?: 'attachments' | 'tickets' | 'souvenirs' | 'timeline'
  label?: string
  hint?: string
}

/**
 * Reusable PDF / document / receipt attachment picker used by activity and
 * purchase (expense) editors. Uploads through the document endpoint so PDFs are
 * accepted, and stores a flat list of URLs the backend signs on read.
 */
export default function AttachmentsField({
  travelId, value, onChange, subfolder = 'attachments', label = t('Załączniki (PDF, paragony)'), hint,
}: AttachmentsFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleFiles = async (files: FileList | File[] | null) => {
    const list = Array.from(files ?? [])
    if (!list.length) return
    setUploading(true)
    setError(null)
    const added: string[] = []
    for (const file of list) {
      try {
        const result = await editorApi.uploadDocument(travelId, file, subfolder)
        added.push(result.url)
      } catch {
        setError(t('Nie udało się wgrać części plików (dozwolone: PDF, obrazy, TXT ≤ 30 MB).'))
      }
    }
    if (added.length) onChange([...value, ...added])
    setUploading(false)
    if (inputRef.current) inputRef.current.value = ''
  }

  return (
    <FileDropArea className="field" accept={DOC_ACCEPT} disabled={uploading} onFiles={files => void handleFiles(files)}>
      <label>{label}</label>
      {value.length > 0 && (
        <div className="attachment-preview-grid">
          {value.map((url, i) => (
            <AttachmentPreview key={`${url}-${i}`} url={url} onRemove={() => onChange(value.filter((_, j) => j !== i))} />
          ))}
        </div>
      )}
      <label className="btn-upload">
        <Upload size={14} style={{ marginRight: 6, verticalAlign: 'middle' }} />
        {uploading ? t('Wgrywanie...') : t('+ Dodaj plik (PDF / obraz)')}
        <input
          ref={inputRef}
          type="file"
          accept={DOC_ACCEPT}
          multiple
          hidden
          disabled={uploading}
          onChange={e => void handleFiles(e.target.files)}
        />
      </label>
      <small className="file-drop-hint">{hint ? `${hint} ` : ''}{t('Możesz też przeciągnąć tu jeden lub wiele plików.')}</small>
      {error && <div style={{ color: 'var(--color-danger)', fontSize: '0.8rem', marginTop: 4 }}>{error}</div>}
    </FileDropArea>
  )
}
