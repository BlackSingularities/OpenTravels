import { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FolderTree, HardDrive, MapPin, RefreshCw, Trash2, Link2, AlertTriangle, Check, CircleStop, RotateCcw } from '../../components/icons/symbols'
import { libraryApi, type LibraryBrowse, type LibraryFolder, type LibrarySchedule, type LibraryStatus } from '../../api/library'
import { fmtNum } from './adminData'
import AdminPanel, { AdminEmpty, AdminLoading, Meter } from './AdminPanel'
import AppModal from '../../components/ui/AppModal'
import ImmichCard from '../../features/immich/ImmichCard'
import { locale, t } from '../../i18n'

/**
 * Biblioteka zdjęć — the folders on the NAS the application reads.
 *
 * Nothing here copies a file. A folder is pointed at, indexed, and from then
 * on its frames show up in the gallery, on the map (when they carry GPS) and
 * under the travel whose dates cover them. Removing a folder forgets the index
 * and leaves the share untouched.
 */

const fmtDateTime = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' }) : '—'

export default function LibraryTab() {
  const qc = useQueryClient()
  const [picker, setPicker] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const { data, isLoading } = useQuery<LibraryStatus>({
    queryKey: ['library', 'status'],
    queryFn: libraryApi.status,
    // while a scan runs the progress has to keep arriving
    refetchInterval: q => ((q.state.data as LibraryStatus | undefined)?.scan?.running ? 1200 : false),
  })

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['library'] })
    qc.invalidateQueries({ queryKey: ['photos'] })
    qc.invalidateQueries({ queryKey: ['map'] })
  }

  // several folders in one go (e.g. every camera at once): added one after another
  const addFolder = useMutation({
    mutationFn: async (list: { path: string; label: string }[]) => {
      for (const f of list) await libraryApi.addFolder(f.path, f.label)
    },
    onSuccess: () => { setError(null); setPicker(false); invalidate() },
    onError: (e: any) => setError(e?.response?.data?.detail ?? t('Nie udało się dodać folderu')),
  })
  const removeFolder = useMutation({
    mutationFn: (id: string) => libraryApi.removeFolder(id),
    onSuccess: invalidate,
  })
  const toggleFolder = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) => libraryApi.patchFolder(id, { enabled }),
    onSuccess: invalidate,
  })
  const scan = useMutation({
    mutationFn: (full: boolean) => libraryApi.scan(undefined, full),
    onSuccess: invalidate,
  })
  const cancel = useMutation({
    mutationFn: () => libraryApi.cancelScan(),
    onSuccess: invalidate,
  })
  const rematch = useMutation({
    mutationFn: () => libraryApi.rematch(),
    onSuccess: invalidate,
  })

  const schedule = useMutation({
    mutationFn: (value: LibrarySchedule) => libraryApi.setSchedule(value),
    onSuccess: invalidate,
  })

  const folders = data?.folders.filter(f => f.kind === 'folder') ?? []
  const roots = data?.roots ?? []
  const mounted = roots.some(r => r.exists)
  const scanState = data?.scan
  const progress = scanState?.running && scanState.total
    ? Math.min(100, Math.round(((scanState.done ?? 0) / scanState.total) * 100))
    : null

  if (isLoading) return <AdminLoading />

  return (
    <div className="adm-stack">
      {/* ── where the share is ──────────────────────────────── */}
      <AdminPanel
        title={t('Udział NAS')}
        aside={<span className={`lib-state lib-state--${mounted ? 'ok' : 'bad'}`}>{mounted ? 'podmontowany' : t('niedostępny')}</span>}
      >
        <p className="adm-hint">
          {t('Zdjęcia zostają na NAS-ie i są stamtąd wyświetlane — aplikacja nie kopiuje ani oryginałów, ani podglądów. Podgląd jest tworzony z pliku na udziale w chwili wyświetlenia i trzyma go tylko przeglądarka.')}
        </p>
        <ul className="lib-roots">
          {roots.map(root => (
            <li key={root.path} className={root.exists ? 'is-ok' : 'is-bad'}>
              {root.exists ? <Check size={14} /> : <AlertTriangle size={14} />}
              <code>{root.path}</code>
              <span>{root.exists ? t('{entries} pozycji', { entries: fmtNum(root.entries) }) : t('brak dostępu')}</span>
            </li>
          ))}
        </ul>
        {!mounted && (
          <p className="adm-hint adm-alert">
            {t('Katalog biblioteki nie jest widoczny w kontenerze. Wskaż folder ze zdjęciami albo zamontowany udział NAS w')} <code>PHOTOS_DIR</code> {t('w pliku')} <code>.env</code> {t('i uruchom aplikację ponownie. Szczegóły:')} <code>docs/library.md</code>.
          </p>
        )}
      </AdminPanel>

      {/* ── folders ─────────────────────────────────────────── */}
      <AdminPanel
        title={t('Foldery ze zdjęciami')}
        aside={
          <div className="lib-actions">
            <button type="button" className="btn-secondary" onClick={() => { setError(null); setPicker(true) }} disabled={!mounted}>
              <FolderTree size={14} /> {t('Wskaż folder')}
            </button>
            {scanState?.running ? (
              <button type="button" className="btn-danger" onClick={() => cancel.mutate()}
                disabled={cancel.isPending || !!scanState.cancelRequested}>
                <CircleStop size={14} /> {scanState.cancelRequested ? t('Przerywanie…') : t('Przerwij skanowanie')}
              </button>
            ) : (
              <>
                <button type="button" className="btn-secondary" onClick={() => scan.mutate(true)}
                  disabled={!folders.length || scan.isPending}
                  title={t('Odczytaj ponownie wszystkie pliki, także niezmienione')}>
                  <RotateCcw size={14} /> {t('Od nowa')}
                </button>
                <button type="button" className="btn-primary" onClick={() => scan.mutate(false)}
                  disabled={!folders.length || scan.isPending}>
                  <RefreshCw size={14} /> {t('Skanuj')}
                </button>
              </>
            )}
          </div>
        }
      >
        {error && <p className="adm-hint adm-alert">{error}</p>}

        {folders.length ? (
          <ul className="lib-folders">
            {folders.map(folder => (
              <FolderRow
                key={folder.id}
                folder={folder}
                onToggle={enabled => toggleFolder.mutate({ id: folder.id, enabled })}
                onRemove={() => removeFolder.mutate(folder.id)}
              />
            ))}
          </ul>
        ) : (
          <AdminEmpty>
            {t('Nie wskazano jeszcze żadnego folderu. Najlepiej dodać osobno każdy aparat (np.')} <code>/library/Fotografia/DJI Air 3</code>{t(') — wtedy tapety, montaże i bazy programów leżące obok nie trafią do podróży.')}
          </AdminEmpty>
        )}

        {folders.length > 0 && (
          <label className="field lib-schedule"><span className="field-label">{t('Szukaj nowych plików')}</span>
            <select value={data?.schedule ?? 'manual'} onChange={e => schedule.mutate(e.target.value as LibrarySchedule)}>
              <option value="manual">{t('tylko po naciśnięciu „Skanuj”')}</option>
              <option value="daily">{t('codziennie w nocy')}</option>
              <option value="weekly">{t('raz w tygodniu w nocy')}</option>
            </select></label>
        )}

        {scanState?.running && (
          <div className="lib-progress">
            <div className="lib-progress-head">
              <span>
                {scanState.cancelRequested ? t('Przerywanie…')
                  : scanState.phase === 'listing' ? t('Wyszukiwanie plików{x}…', { x: scanState.folder ? `: ${scanState.folder}` : '' })
                  : scanState.folder ? t('Odczyt: {folder}', { folder: scanState.folder }) : t('Skanowanie…')}
              </span>
              <span className="num">
                {scanState.phase === 'listing'
                  ? t('{total} plików', { total: fmtNum(scanState.total ?? 0) })
                  : `${fmtNum(scanState.done ?? 0)} / ${fmtNum(scanState.total ?? 0)}`}
              </span>
            </div>
            <Meter value={scanState.done ?? 0} max={scanState.total ?? 1} tone="var(--copper)" label={t('Postęp skanowania')} />
          </div>
        )}
        {!scanState?.running && scanState?.finishedAt && (
          <p className="adm-hint">
            {scanState.cancelled ? t('Skanowanie przerwane') : t('Ostatnie skanowanie')} {fmtDateTime(scanState.finishedAt)}:
            {' '}{t('dodano')} <strong>{fmtNum(scanState.added ?? 0)}</strong>,
            {' '}{t('zaktualizowano')} <strong>{fmtNum(scanState.updated ?? 0)}</strong>,
            {' '}{t('usunięto')} <strong>{fmtNum(scanState.removed ?? 0)}</strong>
            {scanState.skippedRaw ? <>{t(', pominięto')} <strong>{fmtNum(scanState.skippedRaw)}</strong> {t('plików RAW')}</> : null}
            {scanState.matched != null ? <>{t(', dopasowano do podróży')} <strong>{fmtNum(scanState.matched)}</strong></> : null}.
          </p>
        )}
        {scanState?.error && <p className="adm-hint adm-alert">{scanState.error}</p>}
        {progress !== null && <span className="sr-only">{progress}%</span>}
      </AdminPanel>

      <ImmichCard />

      {/* ── what is indexed ─────────────────────────────────── */}
      <AdminPanel
        title={t('Zawartość biblioteki')}
        aside={
          <button type="button" className="btn-secondary" onClick={() => rematch.mutate()} disabled={rematch.isPending}>
            <Link2 size={14} /> {t('Dopasuj do podróży')}
          </button>
        }
      >
        <div className="lib-figures">
          <Figure icon={<HardDrive size={14} />} label={t('Plików w bibliotece')} value={fmtNum(data?.meta.indexed ?? 0)} />
          <Figure icon={<MapPin size={14} />} label={t('Ze współrzędnymi')} value={fmtNum(data?.meta.withGps ?? 0)}
            hint={t('{withoutGps} bez GPS — nie pokazują się na mapie', { withoutGps: fmtNum(data?.meta.withoutGps ?? 0) })} />
          <Figure icon={<Link2 size={14} />} label={t('Przypisanych do podróży')} value={fmtNum(data?.meta.total ?? 0)}
            hint={t('{unlinked} poza podróżami — pomijane w całej aplikacji', { unlinked: fmtNum(data?.meta.unlinked ?? 0) })} />
          <Figure icon={<FolderTree size={14} />} label={t('Aparatów')} value={fmtNum(data?.meta.cameras.length ?? 0)}
            hint={data?.meta.cameras.slice(0, 4).join(', ')} />
        </div>
        <p className="adm-hint">
          {t('Zdjęcia bez GPS są normalnie widoczne w galerii — brakuje im tylko punktu na mapie. Współrzędne można im nadać w')} <strong>{t('Ustawienia i edycja → Zdjęcia')}</strong>{t('; nadane ręcznie przetrwają każde kolejne skanowanie.')}
        </p>
      </AdminPanel>

      {picker && (
        <FolderPicker
          onClose={() => setPicker(false)}
          onPick={list => addFolder.mutate(list)}
          busy={addFolder.isPending}
        />
      )}
    </div>
  )
}

function Figure({ icon, label, value, hint }: { icon: React.ReactNode; label: string; value: string; hint?: string }) {
  return (
    <div className="lib-figure">
      <span className="lib-figure-label">{icon} {label}</span>
      <strong className="num">{value}</strong>
      {hint && <small>{hint}</small>}
    </div>
  )
}

function FolderRow({ folder, onToggle, onRemove }: {
  folder: LibraryFolder
  onToggle: (enabled: boolean) => void
  onRemove: () => void
}) {
  const [confirming, setConfirming] = useState(false)
  return (
    <li className={`lib-folder${folder.available ? '' : ' is-missing'}`}>
      <div className="lib-folder-main">
        <strong>{folder.label}</strong>
        <code>{folder.path}</code>
      </div>
      <span className="lib-folder-meta num">{fmtNum(folder.items)} {t('plików')}</span>
      <span className="lib-folder-meta">{folder.lastScanAt ? fmtDateTime(folder.lastScanAt) : 'nieskanowany'}</span>
      {!folder.available && <span className="lib-state lib-state--bad">{t('brak dostępu')}</span>}
      <label className="lib-folder-switch">
        <input type="checkbox" checked={folder.enabled} onChange={e => onToggle(e.target.checked)} />
        <span>{t('aktywny')}</span>
      </label>
      {confirming ? (
        <span className="lib-folder-confirm">
          <button type="button" className="btn-danger" onClick={onRemove}>{t('Usuń z indeksu')}</button>
          <button type="button" className="btn-secondary" onClick={() => setConfirming(false)}>{t('Anuluj')}</button>
        </span>
      ) : (
        <button type="button" className="icon-btn" title={t('Przestań korzystać z tego folderu')}
          onClick={() => setConfirming(true)}>
          <Trash2 size={14} />
        </button>
      )}
    </li>
  )
}

function FolderPicker({ onClose, onPick, busy }: {
  onClose: () => void
  onPick: (list: { path: string; label: string }[]) => void
  busy: boolean
}) {
  const [path, setPath] = useState<string | undefined>(undefined)
  // ticked subfolders of the current folder: each becomes its own library folder
  const [ticked, setTicked] = useState<Map<string, string>>(new Map())
  const tick = (p: string, name: string) => setTicked(m => {
    const next = new Map(m)
    if (next.has(p)) next.delete(p); else next.set(p, name)
    return next
  })
  const [label, setLabel] = useState('')
  const touchedLabel = useRef(false)

  const { data, isFetching, error } = useQuery<LibraryBrowse>({
    queryKey: ['library', 'browse', path ?? ''],
    queryFn: () => libraryApi.browse(path),
  })

  const current = data?.path ?? null
  const suggested = useMemo(() => (current ? current.split(/[\\/]/).filter(Boolean).pop() ?? '' : ''), [current])
  useEffect(() => { if (!touchedLabel.current) setLabel(suggested) }, [suggested])

  return (
    <AppModal onClose={onClose} title={t('Wskaż folder na NAS-ie')} maxWidth={720}>
      <div className="lib-picker">
        <p className="adm-hint">
          {t('Widoczne są tylko katalogi wewnątrz udziału podmontowanego dla aplikacji. Zaznacz kilka folderów (np. każdy aparat), żeby dodać je naraz, albo wejdź do folderu i dodaj go jako jeden.')}
        </p>

        <div className="lib-picker-path">
          <code>{current ?? t('Katalogi główne biblioteki')}</code>
          {data?.parent && (
            <button type="button" className="btn-secondary" onClick={() => setPath(data.parent ?? undefined)}>
              {t('Wyżej')}
            </button>
          )}
          {current && (
            <button type="button" className="btn-secondary" onClick={() => setPath(undefined)}>{t('Na górę')}</button>
          )}
        </div>

        {error ? <p className="adm-hint adm-alert">{t('Nie udało się odczytać katalogu.')}</p> : null}

        <ul className="lib-picker-list">
          {isFetching && <li className="is-empty">{t('Wczytywanie…')}</li>}
          {!isFetching && (data?.entries.length ?? 0) === 0 && <li className="is-empty">{t('Brak podkatalogów')}</li>}
          {data?.entries.map(entry => (
            <li key={entry.path} className="lib-picker-row">
              <input type="checkbox" checked={ticked.has(entry.path)} onChange={() => tick(entry.path, entry.name)}
                aria-label={t('Zaznacz folder {name}', { name: entry.name })} />
              <button type="button" onClick={() => setPath(entry.path)} title={t('Otwórz folder')}>
                <FolderTree size={14} /> {entry.name}
              </button>
            </li>
          ))}
        </ul>

        {ticked.size === 0 && (<label className="field">
          <span>{t('Nazwa w aplikacji')}</span>
          <input value={label} onChange={e => { touchedLabel.current = true; setLabel(e.target.value) }}
            placeholder={t('np. Fotografia')} />
        </label>)}

        <div className="lib-picker-foot">
          <button type="button" className="btn-secondary" onClick={onClose}>{t('Anuluj')}</button>
          {ticked.size > 0 ? (
            <button type="button" className="btn-primary" disabled={busy}
              onClick={() => onPick([...ticked].map(([p, name]) => ({ path: p, label: name })))}>
              {busy ? t('Dodawanie…') : t('Dodaj zaznaczone ({size})', { size: ticked.size })}
            </button>
          ) : (
            <button type="button" className="btn-primary" disabled={!current || busy}
              onClick={() => current && onPick([{ path: current, label }])}>
              {busy ? t('Dodawanie…') : t('Dodaj ten folder')}
            </button>
          )}
        </div>
      </div>
    </AppModal>
  )
}
