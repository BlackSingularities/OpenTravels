import { useRef } from 'react'
import { Upload } from '../icons/symbols'
import AttachmentPreview from './AttachmentPreview'
import FileDropArea from './FileDropArea'
import { t } from '../../i18n'

interface TicketAttachmentsFieldProps {
  existingUrls: string[]
  files: File[]
  onExistingChange: (urls: string[]) => void
  onFilesChange: (files: File[]) => void
  label?: string
}

export default function TicketAttachmentsField({
  existingUrls,
  files,
  onExistingChange,
  onFilesChange,
  label = t('Bilet (PDF lub obraz)'),
}: TicketAttachmentsFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null)

  return (
    <FileDropArea className="field" accept="image/*,.pdf" onFiles={dropped => onFilesChange([...files, ...dropped])}>
      <label>{label}</label>
      {(existingUrls.length > 0 || files.length > 0) && (
        <div className="attachment-preview-grid">
          {existingUrls.map((url, index) => (
            <AttachmentPreview
              key={`existing-${url}-${index}`}
              url={url}
              onRemove={() => onExistingChange(existingUrls.filter((_, itemIndex) => itemIndex !== index))}
            />
          ))}
          {files.map((file, index) => (
            <AttachmentPreview
              key={`new-${file.name}-${file.lastModified}-${index}`}
              file={file}
              onRemove={() => onFilesChange(files.filter((_, itemIndex) => itemIndex !== index))}
            />
          ))}
        </div>
      )}
      <label className="btn-upload">
        <Upload size={14} />
        {t('+ Dodaj bilet')}
        <input
          ref={inputRef}
          type="file"
          accept="image/*,.pdf"
          multiple
          hidden
          onChange={event => {
            const selected = Array.from(event.target.files ?? [])
            if (selected.length) onFilesChange([...files, ...selected])
            if (inputRef.current) inputRef.current.value = ''
          }}
        />
      </label>
      <small className="file-drop-hint">{t('Możesz też przeciągnąć tu jeden lub wiele plików.')}</small>
    </FileDropArea>
  )
}
