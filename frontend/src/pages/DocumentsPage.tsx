import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { documentsApi, type DocumentFields, type TravelDocument } from '../api/documents'
import AppIcon from '../components/icons/AppIcon'
import EditorModal from '../components/ui/EditorModal'
import EmptyState from '../components/ui/EmptyState'
import OperationAlert from '../components/ui/OperationAlert'
import { confirm } from '../components/ui/confirm'
import { queryKeys } from '../config/queryKeys'
import { errorText } from '../features/instance/options'
import { useInstance } from '../hooks/useInstance'
import { t } from '../i18n'
import { formatDate } from '../utils/formatters'

const KINDS: Record<string, string> = {
  passport: t('Paszport'), id: t('Dowód osobisty'), visa: t('Wiza lub zezwolenie na wjazd'), driving: t('Prawo jazdy'),
  insurance: t('Ubezpieczenie'), health: t('Karta EKUZ lub medyczna'), vaccination: t('Szczepienia'), other: t('Inny dokument'),
}
const EMPTY: DocumentFields = { name: '', kind: 'passport', status: 'have', holder: '', number: '', country: '', issued: '', expires: '', due: '', notes: '', shared: false }
const today = () => new Date().toLocaleDateString('sv')

const fieldsOf = (d: TravelDocument): DocumentFields => ({
  name: d.name, kind: d.kind, status: d.status, holder: d.holder, number: d.number, country: d.country,
  issued: d.issued, expires: d.expires, due: d.due, notes: d.notes, shared: d.shared,
})

async function openFile(doc: TravelDocument, id: string, name: string) {
  const url = URL.createObjectURL(await documentsApi.file(doc.id, id))
  Object.assign(document.createElement('a'), { href: url, download: name }).click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function DocumentForm({ doc, onClose, onSaved }: { doc: TravelDocument | null; onClose: () => void; onSaved: () => void }) {
  const solo = useInstance().data?.mode === 'solo'
  const [form, setForm] = useState<DocumentFields>(() => doc ? fieldsOf(doc) : EMPTY)
  const [files, setFiles] = useState<File[]>([])
  const [id, setId] = useState(doc?.id)
  const set = (patch: Partial<DocumentFields>) => setForm(f => ({ ...f, ...patch }))
  const save = useMutation({
    mutationFn: async () => {
      const saved = await documentsApi.save({ ...form, name: form.name || KINDS[form.kind] }, id)
      setId(saved.id)  // a failed scan must not create the document twice
      for (const file of files) {
        await documentsApi.upload(saved.id, file)
        setFiles(rest => rest.filter(f => f !== file))
      }
    },
    onSuccess: onSaved,
  })
  const text = (key: 'name' | 'holder' | 'number' | 'country', label: string, placeholder = '') => (
    <label className="field"><span className="field-label">{label}</span>
      <input value={form[key]} placeholder={placeholder} autoComplete="off" onChange={e => set({ [key]: e.target.value })} /></label>
  )
  const day = (key: 'issued' | 'expires' | 'due', label: string, required = false) => (
    <label className="field"><span className="field-label">{label}</span>
      <input type="date" required={required} value={form[key]} onChange={e => set({ [key]: e.target.value })} /></label>
  )
  const states = [{ id: 'have', label: t('Mam') }, { id: 'needed', label: t('Trzeba załatwić') }] as const

  return (
    <EditorModal title={doc ? t('Edycja dokumentu') : t('Nowy dokument')} onClose={onClose} saving={save.isPending} saveLabel={t('Zapisz')}
      error={save.isError ? errorText(save.error, t('Nie udało się zapisać.')) : null} onSubmit={e => { e.preventDefault(); save.mutate() }}>
      <div className="adm-form">
        <div className="segmented" role="radiogroup" aria-label={t('Stan dokumentu')}>
          {states.map(s => (
            <button key={s.id} type="button" role="radio" aria-checked={form.status === s.id} className={form.status === s.id ? 'is-active' : ''} onClick={() => set({ status: s.id })}>{s.label}</button>
          ))}
        </div>
        <div className="adm-form-grid">
          <label className="field"><span className="field-label">{t('Rodzaj')}</span>
            <select value={form.kind} onChange={e => set({ kind: e.target.value })}>
              {Object.entries(KINDS).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
            </select></label>
          {text('name', t('Nazwa'), KINDS[form.kind])}
          {text('holder', t('Czyj'))}
          {text('country', t('Kraj'))}
          {form.status === 'needed' ? day('due', t('Załatwić do'), true) : (
            <>
              {text('number', t('Numer'))}
              {day('issued', t('Data wydania'))}
              {day('expires', t('Ważny do'))}
            </>
          )}
        </div>
        <label className="field"><span className="field-label">{t('Notatki')}</span><textarea rows={3} value={form.notes} onChange={e => set({ notes: e.target.value })} /></label>
        <label className="field"><span className="field-label">{t('Dodaj skany (PDF lub zdjęcie, do 20 MB)')}</span>
          <input type="file" multiple accept=".pdf,image/*" onChange={e => setFiles([...e.target.files ?? []])} /></label>
        {!solo && (
          <label className="module-row"><input type="checkbox" role="switch" className="switch" checked={form.shared} onChange={e => set({ shared: e.target.checked })} />
            <span><strong>{t('Widoczny dla osób ze wspólnymi podróżami')}</strong><small>{t('Bez tego dokument widzisz tylko Ty.')}</small></span></label>
        )}
      </div>
    </EditorModal>
  )
}

/** Passports, visas, insurance. Contents and scans are encrypted on the server. */
export default function DocumentsPage() {
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: queryKeys.documents(), queryFn: documentsApi.list })
  const [editing, setEditing] = useState<TravelDocument | 'new' | null>(null)
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: queryKeys.documents() })
    void qc.invalidateQueries({ queryKey: queryKeys.reminders.list() })
  }
  const [error, setError] = useState('')
  const failed = (err: unknown) => setError(errorText(err, t('Nie udało się wykonać operacji.')))
  const remove = useMutation({ mutationFn: documentsApi.remove, onSuccess: refresh, onError: failed })
  const removeFile = useMutation({ mutationFn: ([id, file]: [string, string]) => documentsApi.removeFile(id, file), onSuccess: refresh, onError: failed })

  const askRemove = async (d: TravelDocument) => {
    if (await confirm(t('Dokument „{name}” i jego skany zostaną usunięte bezpowrotnie.', { name: d.name }), { title: t('Usunąć dokument?'), confirmLabel: t('Usuń'), cancelLabel: t('Anuluj') })) remove.mutate(d.id)
  }
  const askRemoveFile = async (d: TravelDocument, f: { id: string; name: string }) => {
    if (await confirm(f.name, { title: t('Usunąć plik?'), confirmLabel: t('Usuń'), cancelLabel: t('Anuluj') })) removeFile.mutate([d.id, f.id])
  }

  if (!data) return <div className="reminders-page"><div className="skeleton" style={{ height: 240 }} /></div>
  return (
    <div className="reminders-page">
      {error && <OperationAlert tone="danger" message={error} onClose={() => setError('')} />}
      <div className="documents-head">
        <p className="reminders-lead">{t('Treść i skany są zaszyfrowane kluczem tego serwera. Aplikacja nie zna przepisów wjazdowych, więc wymagane wizy wpisz samodzielnie.')}</p>
        <button type="button" className="btn-primary" onClick={() => setEditing('new')}>{t('Dodaj dokument')}</button>
      </div>
      {!data.length && <EmptyState title={t('Brak dokumentów')} description={t('Dodaj paszport lub ubezpieczenie, a aplikacja przypomni o końcu ważności.')} />}
      {data.length > 0 && (
        <ul className="documents">
          {data.map(d => {
            const date = d.status === 'needed' ? d.due : d.expires
            const line = [d.name !== KINDS[d.kind] && KINDS[d.kind], d.holder, d.country, d.number && t('nr {n}', { n: d.number })].filter(Boolean).join(', ')
            return (
              <li key={d.id} className="document">
                <span className="reminder-icon"><AppIcon name={d.kind === 'insurance' ? 'shield' : 'file'} size={18} /></span>
                <div className="reminder-body">
                  <strong>{d.unreadable ? t('Nie można odczytać') : d.name}</strong>
                  {d.unreadable ? <p>{t('Dokument zaszyfrowano innym kluczem. Przywróć plik secret.key z poprzedniego serwera.')}</p> : line && <p>{line}</p>}
                  {d.notes && <p>{d.notes}</p>}
                  {date && <small className={date <= today() ? 'is-bad' : ''}>{d.status === 'needed' ? t('załatwić do {date}', { date: formatDate(date) }) : t('ważny do {date}', { date: formatDate(date) })}</small>}
                  {!d.mine && <small>{t('udostępnia {name}', { name: d.owner })}</small>}
                  {d.files.length > 0 && (
                    <div className="change-files">
                      {d.files.map(f => (
                        <span key={f.id}>
                          <button type="button" className="btn-quiet" onClick={() => openFile(d, f.id, f.name).catch(failed)}><AppIcon name="file" size={13} />{f.name}</button>
                          {d.mine && <button type="button" className="icon-btn" aria-label={t('Usuń plik {name}', { name: f.name })} onClick={() => askRemoveFile(d, f)}><AppIcon name="close" size={13} /></button>}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                {d.mine && (
                  <div className="reminder-actions">
                    {!d.unreadable && <button type="button" className="btn-quiet" onClick={() => setEditing(d)}>{t('Edytuj')}</button>}
                    <button type="button" className="btn-quiet" onClick={() => askRemove(d)}>{t('Usuń')}</button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {editing && <DocumentForm doc={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refresh() }} />}
    </div>
  )
}
