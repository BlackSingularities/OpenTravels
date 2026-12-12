import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Trash2, AlertTriangle } from '../../components/icons/symbols'
import { adminApi } from '../../api/auth'
import { t, tn } from '../../i18n'

const CONFIRM_WORD = t('USUŃ')

/**
 * Deliberately separate from the "unused files" cleanup above — this wipes
 * every photo in the gallery, used or not, for the admin's own account.
 * Cover images / accommodation photos / souvenir images are untouched (they
 * live in different tables). Requires typing a confirmation word on top of
 * the usual click-to-confirm, because unlike the rest of this page there is
 * no "referenced" safety check here — everything listed really does go.
 */
export default function GalleryDangerZone() {
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')

  const { data } = useQuery({
    queryKey: ['admin', 'gallery-photo-count'],
    queryFn: adminApi.galleryPhotoCount,
  })
  const count = data?.count ?? 0

  const wipe = useMutation({
    mutationFn: () => adminApi.wipeGallery(),
    onSuccess: () => {
      setOpen(false)
      setTyped('')
      qc.invalidateQueries({ queryKey: ['admin', 'gallery-photo-count'] })
      qc.invalidateQueries({ queryKey: ['admin', 'media'] })
    },
  })

  if (count === 0 && !wipe.isSuccess) return null

  return (
    <div className="admin-card admin-media-orphan-card" style={{ borderColor: 'var(--color-danger, #ef4444)' }}>
      <div className="admin-media-orphan-row">
        <AlertTriangle size={15} className="admin-media-orphan-icon" />
        <span>
          {t('Galeria zawiera')} <strong>{count}</strong> {tn(count, 'zdjęcie', 'zdjęcia', 'zdjęć')}. {t('Wyczyszczenie usuwa je wszystkie (używane i nieużywane) razem z plikami — nie da się cofnąć. Okładki podróży, zdjęcia noclegów i pamiątek zostają nietknięte, bo są zapisane osobno.')}
        </span>
        {!open && (
          <button className="btn-admin-action btn-admin-action--red" onClick={() => setOpen(true)} disabled={count === 0}>
            <Trash2 size={12} /> {t('Wyczyść całą galerię')}
          </button>
        )}
      </div>

      {open && (
        <div className="admin-confirm-row" style={{ marginTop: '0.6rem' }}>
          <span className="admin-confirm-text">
            {t('Aby potwierdzić, wpisz')} <strong>{CONFIRM_WORD}</strong>:
          </span>
          <input
            className="admin-input"
            style={{ maxWidth: 140 }}
            value={typed}
            onChange={e => setTyped(e.target.value)}
            placeholder={CONFIRM_WORD}
            autoFocus
          />
          <button
            className="admin-confirm-yes"
            disabled={typed.trim().toUpperCase() !== CONFIRM_WORD || wipe.isPending}
            onClick={() => wipe.mutate()}
          >
            {wipe.isPending ? '…' : t('Usuń {count} zdjęć', { count })}
          </button>
          <button className="admin-confirm-no" onClick={() => { setOpen(false); setTyped('') }}>{t('Anuluj')}</button>
        </div>
      )}

      {wipe.isError && (
        <p className="admin-crop-error" style={{ marginTop: '0.4rem' }}>{t('Nie udało się wyczyścić galerii.')}</p>
      )}
    </div>
  )
}
