import { useRef, useState } from 'react'
import { ImagePlus, LoaderCircle, Trash2 } from '../../../components/icons/symbols'
import { editorApi } from '../../../api/editor'
import { mediaUrl } from '../../../config/env'
import type { PlanBlock } from '../../../types'
import { planId } from '../../../components/travel/plan/planImport'
import RichText from '../RichText'
import MarkdownText from '../../../components/ui/MarkdownText'
import { t } from '../../../i18n'

type ImageBlockT = Extract<PlanBlock, { type: 'image' }>

/** Upload pasted/dropped images to the plan's folder and return their stored URLs. */
export async function uploadPlanImages(travelId: string, files: File[]) {
  const out: Array<{ id: string; url: string }> = []
  for (const file of files.filter(f => f.type.startsWith('image/'))) {
    const named = file.name && file.name !== 'image.png' ? file : new File([file], `wycinek-${new Date().toISOString().replace(/[:.]/g, '-')}.png`, { type: file.type })
    const { url } = await editorApi.uploadImage(travelId, named, 'plan')
    out.push({ id: planId('img'), url })
  }
  return out
}

/** Screenshots, scans and clippings in the scratchpad — the AI reads their captions and the images themselves. */
export function ImageBlock({ block, editable, onChange, travelId }: { block: ImageBlockT; editable: boolean; onChange: (b: ImageBlockT) => void; travelId: string }) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const add = async (files: File[]) => {
    if (!files.length) return
    setBusy(true); setError('')
    try { onChange({ ...block, images: [...block.images, ...await uploadPlanImages(travelId, files)] }) }
    catch { setError(t('Nie udało się wgrać obrazu. Sprawdź format (JPG, PNG, WebP) i spróbuj ponownie.')) }
    finally { setBusy(false) }
  }
  return <div className={`plan-images is-${block.layout ?? 'grid'}`}
    onPaste={editable ? e => { const files = [...e.clipboardData.files]; if (files.some(f => f.type.startsWith('image/'))) { e.preventDefault(); e.stopPropagation(); add(files) } } : undefined}
    onDragOver={editable ? e => e.preventDefault() : undefined}
    onDrop={editable ? e => { e.preventDefault(); add([...e.dataTransfer.files]) } : undefined}>
    <ul className="plan-images-grid">
      {block.images.map(img => <li key={img.id}>
        <a href={mediaUrl(img.url)} target="_blank" rel="noreferrer" className="plan-image-frame"><img src={mediaUrl(img.url)} alt={img.caption || t('Wycinek w planie')} loading="lazy" /></a>
        {editable
          ? <textarea rows={2} className="plan-image-caption" value={img.caption ?? ''} placeholder={t('Podpis — co to jest i czego dotyczy')} aria-label={t('Podpis obrazu')}
              onChange={e => onChange({ ...block, images: block.images.map(x => x.id === img.id ? { ...x, caption: e.target.value } : x) })} />
          : img.caption && <p className="plan-image-caption">{img.caption}</p>}
        {editable && <button type="button" className="plan-tb-btn is-danger plan-image-remove" aria-label={t('Usuń obraz')} onClick={() => onChange({ ...block, images: block.images.filter(x => x.id !== img.id) })}><Trash2 size={14} /></button>}
      </li>)}
      {editable && <li className="plan-image-add">
        <button type="button" onClick={() => input.current?.click()} disabled={busy}>
          {busy ? <LoaderCircle size={20} className="plan-spin-icon" /> : <ImagePlus size={20} />}
          <span>{busy ? t('Wgrywam…') : t('Dodaj obraz')}</span><small>{t('albo wklej (Ctrl+V) lub upuść tutaj')}</small>
        </button>
        <input ref={input} type="file" accept="image/*" multiple hidden onChange={e => { add([...(e.target.files ?? [])]); e.target.value = '' }} />
      </li>}
    </ul>
    {error && <p role="alert" className="plan-inline-error">{error}</p>}
    {editable
      ? <RichText value={block.md ?? ''} onChange={md => onChange({ ...block, md })} label={t('Notatka do obrazów')} placeholder={t('Notatka do wycinków (opcjonalnie)…')} />
      : block.md && <MarkdownText text={block.md} className="plan-md" />}
  </div>
}
