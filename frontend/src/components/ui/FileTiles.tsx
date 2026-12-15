import { mediaUrl } from '../../config/env'
import { isPdfUrl, pdfThumbUrl } from '../../utils/pdfThumb'
import { FileText } from '../icons/symbols'
import { attachmentName } from './AttachmentPreview'
import MediaImage from './MediaImage'

/** Tickets and attachments as small previews: a picture or the first page of a
 *  PDF. A click opens the file; without a preview the tile shows a file icon. */
export default function FileTiles({ urls }: { urls: string[] }) {
  if (!urls.length) return null
  return (
    <div className="file-tiles">
      {urls.map((url, i) => {
        const name = attachmentName(url)
        const pdf = isPdfUrl(url)
        return (
          <a key={`${url}-${i}`} className="file-tile" href={mediaUrl(url) ?? url} target="_blank" rel="noopener noreferrer" title={name}>
            <span className="file-tile-page">
              <MediaImage sources={[pdf ? pdfThumbUrl(url) : url]} alt="" fallback={<FileText size={28} />} />
              {pdf && <span className="file-tile-kind">PDF</span>}
            </span>
            <span className="file-tile-name">{name}</span>
          </a>
        )
      })}
    </div>
  )
}
