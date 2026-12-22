import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  BedDouble, Camera, Check, ChevronDown, FileUp, Link2, Loader2,
  MapPin, Mic, Route, Sparkles, Trash2, Wand2,
} from '../components/icons/symbols'
import { Car, Footprints, Plane } from '../components/icons/vehicleIcons'
import { recorderApi, type ApplyBody } from '../api/recorder'
import { travelsApi } from '../api'
import { useModule } from '../hooks/useInstance'
import { queryKeys } from '../config/queryKeys'
import { TRANSPORT_TYPE_LABELS } from '../config/constants'
import { mediaUrl } from '../config/env'
import EntityFieldsForm from '../components/forms/EntityFieldsForm'
import OperationAlert from '../components/ui/OperationAlert'
import PageBar from '../components/ui/PageBar'
import { useTopBarSlot } from '../hooks/useTopBarSlot'
import { confirm } from '../components/ui/confirm'
import RecordingMap from './recorder/RecordingMap'
import TrackAnalysis, { AiRemarks, SpeedSpark, segColor } from './recorder/TrackAnalysis'
import { analyzeTrack, speedSeries, type SpeedSample } from './recorder/trackMetrics'
import {
  ENTITY_LABEL, ENTITY_SECTION, MATCH_ACTION, MOVE_ENTITIES, STATUS_LABEL,
  dayLabel, fmtEpoch, fmtMinutes, hhmm, itemTitle, modeColor, placeLabel, recordingSpan, errorText,
} from './recorder/recorderFormat'
import type { DraftItem, ProposalEntity, Recording, RecordingNote } from '../types/recorder'
import { locale, t, tn } from '../i18n'

type Edit = { accepted: boolean; data?: Record<string, unknown>; entity?: ProposalEntity }

const KIND_LABEL = { stay: t('Nocleg'), visit: t('Miejsce'), stop: t('Krótki postój'), move: t('Przejazd') } as const

function KindIcon({ it }: { it: DraftItem }) {
  if (it.kind === 'stay') return <BedDouble size={18} />
  if (it.kind === 'visit' || it.kind === 'stop') return <MapPin size={18} />
  if (it.mode === 'flight') return <Plane size={18} />
  if (it.mode === 'walk') return <Footprints size={18} />
  if (it.mode === 'car' || it.mode === 'taxi') return <Car size={18} />
  return <Route size={18} />
}

/** Rebuild a movement proposal when the user switches it between Lot / Auto / Transport. */
function convertProposal(it: DraftItem, entity: ProposalEntity, prev: Record<string, unknown>): Record<string, unknown> {
  const fromName = typeof prev.from === 'object' ? (prev.from as { city?: string })?.city : (prev.from as string)
  const toName = typeof prev.to === 'object' ? (prev.to as { city?: string })?.city : (prev.to as string)
  const notes = prev.notes as string | undefined
  if (entity === 'flight') {
    return {
      from: { city: fromName, coordinates: it.fromCoord }, to: { city: toName, coordinates: it.toCoord },
      departureTime: it.startLocal, arrivalTime: it.endLocal, notes,
    }
  }
  if (entity === 'carTrip') {
    return {
      from: fromName, to: toName, fromCoordinates: it.fromCoord, toCoordinates: it.toCoord,
      date: it.startLocal.slice(0, 10), departureTime: hhmm(it.startLocal),
      arrivalDate: it.endLocal.slice(0, 10), arrivalTime: hhmm(it.endLocal), distance: it.distanceKm, notes,
    }
  }
  return {
    type: it.mode && it.mode !== 'car' && it.mode !== 'flight' ? it.mode : 'other',
    from: fromName, to: toName, fromCoordinates: it.fromCoord, toCoordinates: it.toCoord,
    departureTime: it.startLocal, arrivalTime: it.endLocal, distance: it.distanceKm, notes,
  }
}

export default function RecordingPage() {
  const { recordingId = '' } = useParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const inBar = !!useTopBarSlot(641)
  const fileRef = useRef<HTMLInputElement>(null)
  const aiAllowed = useModule('ai')

  const { data: rec, isLoading } = useQuery({
    queryKey: queryKeys.recorder.recording(recordingId), queryFn: () => recorderApi.get(recordingId),
    refetchInterval: q => (q.state.data?.status === 'recording' ? 30_000 : false),
  })
  const { data: track = [] } = useQuery({
    queryKey: queryKeys.recorder.track(recordingId), queryFn: () => recorderApi.track(recordingId),
    refetchInterval: rec?.status === 'recording' ? 60_000 : false,
  })
  const { data: travels = [] } = useQuery({ queryKey: queryKeys.travels.all(), queryFn: () => travelsApi.list() })

  const draft = rec?.draft ?? null
  const items = useMemo(() => draft?.items ?? [], [draft])
  const [edits, setEdits] = useState<Record<string, Edit>>({})
  const [extraEdits, setExtraEdits] = useState<Record<string, Edit>>({})
  const [geotagSel, setGeotagSel] = useState<Set<string>>(new Set())
  const [open, setOpen] = useState<string | null>(null)
  const [focus, setFocus] = useState<string | null>(null)
  const [showMinor, setShowMinor] = useState(false)
  const [target, setTarget] = useState<string>('')
  const [newTravelName, setNewTravelName] = useState('')
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger' | 'info'; text: string } | null>(null)
  const [importOpts, setImportOpts] = useState({ replace: true, start: '', end: '' })
  const [showImport, setShowImport] = useState(false)

  // Reset local review state whenever a new draft arrives.
  useEffect(() => {
    if (!draft) return
    setEdits(Object.fromEntries(draft.items.map(i => [i.key, { accepted: i.accepted }])))
    setExtraEdits(Object.fromEntries(draft.extras.map(x => [x.key, { accepted: x.accepted }])))
    setGeotagSel(new Set(draft.geotags.filter(g => !g.applied).map(g => g.photoId)))
  }, [draft?.generatedAt]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (rec) setTarget(rec.travelId ?? '') }, [rec?.travelId]) // eslint-disable-line react-hooks/exhaustive-deps

  const notesById = useMemo(() => Object.fromEntries((rec?.notes ?? []).map(n => [n.id, n])), [rec?.notes])
  const accepted = (key: string) => edits[key]?.accepted ?? false
  const actionable = (it: DraftItem) => !!it.proposal || (!!it.match && it.match.action !== 'link')
  const visible = items.filter(it => showMinor || it.kind !== 'stop' || it.noteIds.length > 0)
  const days = useMemo(() => {
    const map = new Map<string, DraftItem[]>()
    for (const it of visible) {
      const d = it.startLocal.slice(0, 10)
      map.set(d, [...(map.get(d) ?? []), it])
    }
    return [...map.entries()]
  }, [visible])

  const analysis = useMemo(() => (items.length ? analyzeTrack(items, track) : null), [items, track])
  const sparks = useMemo(() => Object.fromEntries(items.filter(i => i.kind === 'move')
    .map(i => [i.key, speedSeries(track, i.start, i.end)])), [items, track])
  const dayStats = useMemo(() => Object.fromEntries((analysis?.days ?? []).map(d => [d.date, d])), [analysis])
  const pick = (k: string) => {
    setFocus(k)
    setOpen(k)
    if (!showMinor && items.find(i => i.key === k)?.kind === 'stop') setShowMinor(true)
    requestAnimationFrame(() => document.getElementById(`rec-${k}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }))
  }

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: queryKeys.recorder.all() })
    // a recording waiting for review is part of the inbox and its counter
    qc.invalidateQueries({ queryKey: queryKeys.changes.list() })
    qc.invalidateQueries({ queryKey: queryKeys.changes.count() })
  }

  const analyze = useMutation({
    mutationFn: (ai: boolean) => recorderApi.analyze(recordingId, ai),
    onSuccess: d => {
      invalidate()
      setNotice({ tone: 'info', text: t('Gotowe: {segments} odcinków, {proposed} propozycji{x}.', { segments: d.summary.segments, proposed: d.summary.proposed, x: d.summary.linked ? t(', {linked} powiązanych z istniejącymi wpisami', { linked: d.summary.linked }) : '' }) })
    },
    onError: e => setNotice({ tone: 'danger', text: errorText(e) }),
  })
  const patch = useMutation({
    mutationFn: (p: Partial<Recording>) => recorderApi.update(recordingId, p),
    onSuccess: invalidate,
  })
  const importTrack = useMutation({
    mutationFn: (file: File) => recorderApi.importTrack(recordingId, file, {
      replace: importOpts.replace,
      start: importOpts.start ? new Date(importOpts.start).toISOString() : undefined,
      end: importOpts.end ? new Date(importOpts.end).toISOString() : undefined,
    }),
    onSuccess: r => {
      invalidate()
      setShowImport(false)
      setNotice({ tone: 'success', text: t('Wgrano {points} punktów ({source}), zastąpiono {replaced} z telefonu. Przeanalizuj ponownie.', { points: r.points, source: r.source.toUpperCase(), replaced: r.replaced }) })
    },
    onError: e => setNotice({ tone: 'danger', text: errorText(e) }),
  })
  const apply = useMutation({
    mutationFn: () => {
      const body: ApplyBody = {
        items: edits, extras: extraEdits, geotags: [...geotagSel],
        ...(target && target !== '__new' ? { travelId: target } : {}),
        ...(target === '__new' ? { newTravel: true, ...(newTravelName.trim() ? { newTravelName: newTravelName.trim() } : {}) } : {}),
      }
      return recorderApi.apply(recordingId, body)
    },
    onSuccess: r => {
      invalidate()
      qc.invalidateQueries({ queryKey: ['travels'] })
      qc.invalidateQueries({ queryKey: ['transport'] })
      qc.invalidateQueries({ queryKey: ['expense-items'] })
      qc.invalidateQueries({ queryKey: ['accommodations'] })
      qc.invalidateQueries({ queryKey: ['photos'] })
      setNotice({
        tone: r.errors.length ? 'danger' : 'success',
        text: r.errors.length
          ? t('Zapisano {created}, błędy: {x}', { created: r.created.length, x: r.errors.join('; ') })
          : t('Zapisano {created} zmian w podróży.', { created: r.created.length }),
      })
    },
    onError: e => setNotice({ tone: 'danger', text: errorText(e) }),
  })
  const remove = useMutation({
    mutationFn: () => recorderApi.remove(recordingId),
    onSuccess: () => { invalidate(); navigate('/assistant?panel=inbox') },
  })
  // A stop between two legs (no stay, nothing saved or matched) can be a technical stop:
  // the two legs and everything between them become one leg.
  const mergeRange = (key: string): { from: string; to: string } | null => {
    const i = items.findIndex(x => x.key === key)
    const free = (x: DraftItem) => !x.applied && !x.match
    let a = i - 1
    while (a >= 0 && (items[a].kind === 'stop' || items[a].kind === 'visit') && free(items[a])) a--
    let b = i + 1
    while (b < items.length && (items[b].kind === 'stop' || items[b].kind === 'visit') && free(items[b])) b++
    const prev = items[a], next = items[b]
    return prev?.kind === 'move' && next?.kind === 'move' && free(prev) && free(next) && free(items[i]) ? { from: prev.key, to: next.key } : null
  }
  const merge = useMutation({
    mutationFn: (body: { from: string; to: string } | { split: string }) => recorderApi.merge(recordingId, body),
    onSuccess: (d, body) => {
      // keep the person's choices; the joined leg (or the restored parts) take the server's
      const fresh = 'split' in body
        ? new Set(d.items.map(x => x.key).filter(k => !(k in edits) || k === body.split))
        : new Set([body.from])
      setEdits(prev => Object.fromEntries(d.items.map(x => [x.key, fresh.has(x.key) || !prev[x.key] ? { accepted: x.accepted } : prev[x.key]])))
      qc.setQueryData(queryKeys.recorder.recording(recordingId), (old: Recording | undefined) => (old ? { ...old, draft: d } : old))
      if (!('split' in body)) setFocus(body.from)
    },
    onError: e => setNotice({ tone: 'danger', text: errorText(e) }),
  })
  const noteEdit = useMutation({
    mutationFn: ({ id, text }: { id: string; text: string | null }) =>
      text === null ? recorderApi.deleteNote(recordingId, id) : recorderApi.updateNote(recordingId, id, text),
    onSuccess: invalidate,
  })

  if (isLoading || !rec) {
    return <div className="page-container"><div className="rec-loading"><Loader2 className="spin-icon" /> {t('Wczytywanie…')}</div></div>
  }

  const pending = items.filter(it => !it.applied && actionable(it) && accepted(it.key)).length
    + (draft?.extras ?? []).filter(x => !x.applied && extraEdits[x.key]?.accepted).length
    + [...geotagSel].filter(id => !draft?.geotags.find(g => g.photoId === id)?.applied).length
  const travelList = travels as Array<{ id: string; name: string; startDate?: string }>
  const travelName = travelList.find(entry => entry.id === rec.travelId)?.name

  const setItem = (key: string, next: Partial<Edit>) =>
    setEdits(e => ({ ...e, [key]: { ...(e[key] ?? { accepted: false }), ...next } }))

  const busy = analyze.isPending || apply.isPending || importTrack.isPending
  const actions = (
    <>
      <button type="button" className={inBar ? 'icon-btn' : 'btn-secondary'} title={t('Zastąp odcinek śladem z pliku')} aria-pressed={showImport} onClick={() => setShowImport(v => !v)} disabled={busy}>
        <FileUp size={15} />{!inBar && ` ${t('Zastąp odcinek plikiem')}`}
      </button>
      <button type="button" className={inBar ? 'icon-btn' : 'btn-secondary'} title={t('Analizuj ślad bez AI')} onClick={() => analyze.mutate(false)} disabled={busy || rec.stats.pointCount < 2}>
        {analyze.isPending && !analyze.variables ? <Loader2 size={15} className="spin-icon" /> : <Wand2 size={15} />}{!inBar && ` ${t('Analizuj')}`}
      </button>
      <button type="button" className="btn-primary" onClick={() => analyze.mutate(true)}
        disabled={busy || rec.stats.pointCount < 2 || !aiAllowed}
        title={aiAllowed ? t('Poprawia rodzaje transportu, nazwy i zamienia notatki głosowe na wpisy') : t('Podaj dostawcę i model w zakładce „Integracje”.')}>
        {analyze.isPending && analyze.variables ? <Loader2 size={15} className="spin-icon" /> : <Sparkles size={15} />} {t('Analizuj z AI')}
      </button>
      <button type="button" className="icon-btn" aria-label={t('Usuń nagranie')} title={t('Usuń nagranie (wpisy w podróży zostają)')}
        onClick={async () => { if (await confirm(t('Usunąć nagranie i jego ślad? Wpisy już zapisane w podróży zostaną.'), { danger: true, confirmLabel: t('Usuń') })) remove.mutate() }}>
        <Trash2 size={16} />
      </button>
    </>
  )

  return (
    <div className="page-container recording-page">

      <PageBar keepTitle label={t('Nagranie w liczbach')} stats={[
        { icon: 'locate', label: t('Punkty GPS'), value: rec.stats.pointCount.toLocaleString(locale) },
        { icon: 'distance', label: t('Dystans'), value: draft ? `${draft.summary.distanceKm.toLocaleString(locale)} km` : '—' },
        { icon: 'mic', label: t('Notatki'), value: rec.notes?.length ?? 0 },
        { icon: 'camera', label: t('Zdjęcia'), value: rec.photoIds?.length ?? 0 },
      ]} />
      <header className="rec-head">
        <div className="rec-head-main">
          <span className={`rec-status rec-status--${rec.status}`}>
            {rec.status === 'recording' && <span className="rec-live-dot" aria-hidden="true" />}{STATUS_LABEL[rec.status]}
          </span>
          <input className="rec-name" defaultValue={rec.name ?? ''} placeholder={travelName || t('Nazwa nagrania')}
            onBlur={e => { if ((e.target.value || null) !== rec.name) patch.mutate({ name: e.target.value }) }} />
          <p className="rec-span">{recordingSpan(rec)}</p>
        </div>

      <div className="rec-toolbar">
        <label className="field rec-travel-field">
          <span className="field-label">{t('Podróż')}</span>
          <select value={target} onChange={e => {
            setTarget(e.target.value)
            if (e.target.value !== '__new') patch.mutate({ travelId: e.target.value || null })
          }}>
            <option value="">{t('— bez przypisania —')}</option>
            {travelList.map(entry => <option key={entry.id} value={entry.id}>{entry.name}{entry.startDate ? ` (${entry.startDate.slice(0, 7)})` : ''}</option>)}
            <option value="__new">{t('+ Utwórz nową podróż przy zapisie')}</option>
          </select>
          {target === '' && <small className="rec-travel-note">{t('Zapis wybierze podróż po datach śladu, a nową utworzy tylko wtedy, gdy żadna nie pasuje.')}</small>}
          {rec.travelAuto && target === rec.travelId && <small className="rec-travel-note">{t('Rozpoznana po datach śladu.')}</small>}
        </label>
        {target === '__new' && (
          <label className="field">
            <span className="field-label">{t('Nazwa nowej podróży')}</span>
            <input value={newTravelName} onChange={e => setNewTravelName(e.target.value)} placeholder={rec.name || t('np. Lizbona, styczeń')} />
          </label>
        )}
        {inBar ? createPortal(actions, document.getElementById('topbar-actions')!) : <div className="rec-toolbar-actions">{actions}</div>}
      </div>
      </header>

      {showImport && (
        <section className="info-section rec-import">
          <div className="info-section-title"><FileUp size={16} /> {t('Zastąp odcinek śladem z pliku')}</div>
          <p className="rec-hint">{t('GPX z zegarka lub licznika rowerowego albo CSV z FlightRadar24 (lot w trybie samolotowym). Punkty telefonu z zakresu czasu pliku zostaną zastąpione. Plik bez czasów wymaga podania początku i końca.')}</p>
          <div className="rec-import-grid">
            <label className="field"><span className="field-label">{t('Początek (opcjonalnie)')}</span>
              <input type="datetime-local" value={importOpts.start} onChange={e => setImportOpts(o => ({ ...o, start: e.target.value }))} /></label>
            <label className="field"><span className="field-label">{t('Koniec (opcjonalnie)')}</span>
              <input type="datetime-local" value={importOpts.end} onChange={e => setImportOpts(o => ({ ...o, end: e.target.value }))} /></label>
            <label className="rec-check"><input type="checkbox" checked={importOpts.replace} onChange={e => setImportOpts(o => ({ ...o, replace: e.target.checked }))} /> {t('Zastąp punkty z telefonu')}</label>
            <input ref={fileRef} type="file" accept=".gpx,.csv" hidden onChange={e => { const f = e.target.files?.[0]; if (f) importTrack.mutate(f); e.target.value = '' }} />
            <button type="button" className="btn-primary" onClick={() => fileRef.current?.click()} disabled={importTrack.isPending}>
              {importTrack.isPending ? <Loader2 size={15} className="spin-icon" /> : <FileUp size={15} />} {t('Wybierz plik')}
            </button>
          </div>
          {(rec.imports?.length ?? 0) > 0 && (
            <ul className="rec-imports">
              {rec.imports!.map((im, i) => (
                <li key={i}><b>{im.filename}</b> · {im.source.toUpperCase()} · {im.points} {t('pkt ·')} {fmtEpoch(im.from)} – {fmtEpoch(im.to).slice(11)}{im.replaced ? ` ${t('· zastąpiono {replaced}', { replaced: im.replaced })}` : ''}</li>
              ))}
            </ul>
          )}
        </section>
      )}

      {notice && <OperationAlert tone={notice.tone} message={notice.text} onClose={() => setNotice(null)} />}

      {draft && analysis && analysis.days.length > 0 && <TrackAnalysis data={analysis} focusKey={focus} onPick={pick} />}

      <div className="rec-layout">
        <div className="rec-review">
          {!draft ? (
            <section className="info-section rec-empty">
              <Wand2 size={22} />
              <div>
                <b>{t('Nagranie nie jest jeszcze przeanalizowane')}</b>
                <p>{t('„Analizuj” dzieli ślad na noclegi, miejsca i przejazdy i łączy je z wpisami podróży. „Analizuj z AI” dodatkowo używa modelu rejestratora: poprawia rodzaje transportu, nazywa miejsca i zamienia notatki głosowe na wpisy.')}</p>
              </div>
            </section>
          ) : (
            <>
              <div className="rec-review-head">
                <div>
                  <b>{draft.usedAi ? t('Propozycje po analizie AI') : t('Propozycje z analizy śladu')}</b>
                  <span>{fmtEpoch(Date.parse(draft.generatedAt) / 1000)}</span>
                </div>
                <label className="rec-check"><input type="checkbox" checked={showMinor} onChange={e => setShowMinor(e.target.checked)} /> {t('Krótkie postoje')}</label>
              </div>

              {draft.remarks.length > 0 && <AiRemarks remarks={draft.remarks} items={items} onPick={pick} />}

              {days.map(([day, list]) => (
                <section key={day} className="rec-day">
                  <h2 className="rec-day-title">
                    <span>{dayLabel(day)}</span>
                    {dayStats[day] && (
                      <small>
                        {dayStats[day].distanceKm.toLocaleString(locale)} km · {t('w ruchu')} {fmtMinutes(dayStats[day].movingMin)}
                        {dayStats[day].byMode.length > 0 && ' · '}
                        {dayStats[day].byMode.slice(0, 4).map(m => (
                          <i key={m.mode} className="rec-day-mode" style={{ background: modeColor(m.mode) }} title={TRANSPORT_TYPE_LABELS[m.mode] ?? m.mode} />
                        ))}
                      </small>
                    )}
                  </h2>
                  <ol className="rec-items rec-spine">
                    {list.map(it => (
                      <ItemRow key={it.key} it={it}
                        edit={edits[it.key]} open={open === it.key} focused={focus === it.key}
                        notes={it.noteIds.map(n => notesById[n]).filter(Boolean)}
                        spark={sparks[it.key]}
                        photos={it.photoIds.map(id => rec.photos?.[id]).filter(Boolean) as Array<{ thumb?: string }>}
                        travelId={rec.travelId ?? undefined}
                        onToggle={v => setItem(it.key, { accepted: v })}
                        onOpen={() => { setOpen(o => (o === it.key ? null : it.key)); setFocus(it.key) }}
                        onData={data => setItem(it.key, { data })}
                        onEntity={entity => setItem(it.key, {
                          entity, data: convertProposal(it, entity, edits[it.key]?.data ?? it.proposal?.data ?? {}),
                        })}
                        onNote={(id, text) => noteEdit.mutate({ id, text })}
                        onMerge={(() => { const r = it.kind === 'move' ? null : mergeRange(it.key); return r ? () => merge.mutate(r) : undefined })()}
                        onSplit={it.mergedFrom?.length && !it.applied ? () => merge.mutate({ split: it.key }) : undefined}
                        merging={merge.isPending}
                      />
                    ))}
                  </ol>
                </section>
              ))}

              {draft.extras.length > 0 && (
                <section className="rec-day">
                  <h2 className="rec-day-title">{t('Z notatek głosowych')}</h2>
                  <ol className="rec-items">
                    {draft.extras.map(x => {
                      const data = extraEdits[x.key]?.data ?? x.data
                      return (
                        <li key={x.key} className={`rec-item${extraEdits[x.key]?.accepted ? ' is-on' : ''}${x.applied ? ' is-applied' : ''}`}>
                          <div className="rec-item-row">
                            <input type="checkbox" aria-label={t('Zapisz')} checked={!!extraEdits[x.key]?.accepted} disabled={!!x.applied}
                              onChange={e => setExtraEdits(s => ({ ...s, [x.key]: { ...s[x.key], accepted: e.target.checked } }))} />
                            <div className="rec-item-main">
                              <b><Mic size={18} />{String(data.name ?? '')}</b>
                              <span>{ENTITY_LABEL[x.entity]}{data.price ? ` · ${data.price} ${data.currency ?? ''}` : ''}{data.date ? ` · ${data.date}` : ''}</span>
                              {x.noteIds.map(n => notesById[n] && <q key={n}>{notesById[n].text}</q>)}
                            </div>
                            {x.applied && <span className="rec-applied"><Check size={13} /> {t('zapisane')}</span>}
                          </div>
                          {!x.applied && (
                            <EntityFieldsForm section={ENTITY_SECTION[x.entity]} value={data} hideGroups
                              travelId={rec.travelId ?? undefined}
                              onChange={next => setExtraEdits(s => ({ ...s, [x.key]: { ...(s[x.key] ?? { accepted: true }), data: next } }))} />
                          )}
                        </li>
                      )
                    })}
                  </ol>
                </section>
              )}

              {draft.looseNotes.length > 0 && (
                <section className="info-section rec-loose">
                  <div className="info-section-title"><Mic size={16} /> {t('Notatki bez miejsca na trasie')}</div>
                  {draft.looseNotes.map(id => notesById[id] && <NoteLine key={id} note={notesById[id]} onSave={entry => noteEdit.mutate({ id, text: entry })} />)}
                  <p className="rec-hint">{t('Analiza AI zamienia je na wpisy; bez AI zostają tutaj.')}</p>
                </section>
              )}

              {draft.geotags.length > 0 && (
                <section className="info-section rec-geotags">
                  <div className="info-section-title"><Camera size={16} /> {t('Lokalizacja zdjęć ze śladu (')}{draft.geotags.length})</div>
                  <p className="rec-hint">{t('Zdjęcia bez współrzędnych dostaną pozycję z chwili, w której je zrobiono.')}</p>
                  <div className="rec-geotag-grid">
                    {draft.geotags.map(g => {
                      const thumb = rec.photos?.[g.photoId]?.thumb
                      const on = geotagSel.has(g.photoId)
                      return (
                        <label key={g.photoId} className={`rec-geotag${on ? ' is-on' : ''}${g.applied ? ' is-applied' : ''}`}>
                          <input type="checkbox" checked={on || !!g.applied} disabled={!!g.applied}
                            onChange={e => setGeotagSel(s => { const n = new Set(s); if (e.target.checked) n.add(g.photoId); else n.delete(g.photoId); return n })} />
                          {thumb ? <img src={mediaUrl(thumb)} alt="" loading="lazy" /> : <span className="rec-geotag-ph"><Camera size={18} /></span>}
                          <small>{g.date?.slice(11, 16)}</small>
                        </label>
                      )
                    })}
                  </div>
                </section>
              )}
            </>
          )}
        </div>

        <aside className="rec-aside">
          <RecordingMap track={track} items={items} accepted={accepted} focusKey={focus} onPick={pick} />
          <div className="rec-legend">
            <span><i style={{ background: '#2c64a8' }} /> {t('Nocleg')}</span>
            <span><i style={{ background: '#b7791f' }} /> {t('Miejsce')}</span>
            {(analysis?.byMode.length ? analysis.byMode.map(m => m.mode) : ['walk', 'car', 'train', 'bus', 'flight']).map(m => (
              <span key={m}><i style={{ background: modeColor(m) }} /> {TRANSPORT_TYPE_LABELS[m] ?? m}</span>
            ))}
          </div>
        </aside>
      </div>

      {draft && (
        <div className="rec-applybar">
          <span>
            {pending > 0 ? <><b>{pending}</b> {t('zmian do zapisania')}</> : t('Nic nie jest zaznaczone')}
            {' · '}{target === '__new' || !target ? t('zostanie utworzona nowa podróż') : t('do podróży „{name}”', { name: travelList.find(entry => entry.id === target)?.name ?? '' })}
          </span>
          <button type="button" className="btn-primary" onClick={() => apply.mutate()} disabled={busy || pending === 0}>
            {apply.isPending ? <Loader2 size={15} className="spin-icon" /> : <Check size={15} />} {t('Zapisz zaznaczone')}
          </button>
        </div>
      )}
    </div>
  )
}

function NoteLine({ note, onSave }: { note: RecordingNote; onSave: (text: string | null) => void }) {
  const [text, setText] = useState(note.text)
  return (
    <div className="rec-note">
      <span className="rec-note-time">{fmtEpoch(note.t).slice(11)}</span>
      <input value={text} onChange={e => setText(e.target.value)} onBlur={() => { if (text.trim() !== note.text) onSave(text.trim()) }} aria-label={t('Treść notatki')} />
      <button type="button" className="icon-btn" aria-label={t('Usuń notatkę')} onClick={() => onSave(null)}><Trash2 size={14} /></button>
    </div>
  )
}

const CHANGE_LABEL: Record<string, string> = {
  actualCheckIn: t('rzeczywiste zameldowanie'), actualCheckOut: t('wymeldowanie'), coordinates: t('współrzędne'), time: t('godzina'),
}

function ItemRow({
  it, edit, open, focused, notes, photos, spark, travelId, onToggle, onOpen, onData, onEntity, onNote, onMerge, onSplit, merging,
}: {
  onMerge?: () => void
  onSplit?: () => void
  merging?: boolean
  it: DraftItem
  edit?: Edit
  open: boolean
  focused: boolean
  notes: RecordingNote[]
  photos: Array<{ thumb?: string }>
  spark?: SpeedSample[]
  travelId?: string
  onToggle: (v: boolean) => void
  onOpen: () => void
  onData: (d: Record<string, unknown>) => void
  onEntity: (e: ProposalEntity) => void
  onNote: (id: string, text: string | null) => void
}) {
  const entity = edit?.entity ?? it.proposal?.entity
  const data = edit?.data ?? it.proposal?.data ?? {}
  const selectable = !it.applied && (!!it.proposal || (!!it.match && it.match.action !== 'link'))
  const isMember = it.kind === 'stay' && !it.groupLead
  const color = segColor(it)
  const isMove = it.kind === 'move'
  const unsure = isMove && it.modeConfidence !== undefined && it.modeConfidence < 0.6
  const nights = it.kind === 'stay' && it.groupLead && it.groupNights
    ? `${it.groupNights} ${tn(it.groupNights, 'noc', 'noce', 'nocy')}` : null

  // What saving this row will do: the decision, not only the data.
  let verdict: { tone: 'new' | 'link' | 'upd' | 'off'; text: string } | null = null
  if (it.match) {
    const ch = Object.keys(it.match.changes)
    verdict = it.match.action === 'link'
      ? { tone: 'link', text: t('W podróży: {entity}', { entity: ENTITY_LABEL[it.match.entity] }) }
      : { tone: 'upd', text: `${MATCH_ACTION[it.match.action]}${ch.length ? ` · ${ch.map(k => CHANGE_LABEL[k] ?? k).join(', ')}` : ''}` }
  } else if (it.proposal && entity) {
    verdict = edit?.accepted
      ? { tone: 'new', text: t('Nowy wpis · {entity}', { entity: ENTITY_LABEL[entity] }) }
      : { tone: 'off', text: t('Pominięte · {entity}', { entity: ENTITY_LABEL[entity] }) }
  }

  return (
    <li id={`rec-${it.key}`} className={`rec-step rec-step--${it.kind}${focused ? ' is-focused' : ''}${isMember ? ' is-member' : ''}`}
      style={{ ['--seg' as string]: color }}>
      <div className="rec-step-time">
        <b>{hhmm(it.startLocal)}</b>
        {it.durationMin >= 10 && <span>{hhmm(it.endLocal)}</span>}
      </div>
      <div className="rec-step-rail" aria-hidden="true"><span className="rec-step-node" /></div>

      <div className={`rec-item rec-item--${it.kind}${edit?.accepted ? ' is-on' : ''}${focused ? ' is-focused' : ''}${it.applied ? ' is-applied' : ''}${isMember ? ' is-member' : ''}`}>
        <div className="rec-item-row">
          {selectable
            ? <input type="checkbox" aria-label={t('Zapisz w podróży')} checked={!!edit?.accepted} onChange={e => onToggle(e.target.checked)} />
            : <span className="rec-check-ph" aria-hidden="true" />}
          <button type="button" className="rec-item-main" onClick={onOpen} aria-expanded={open}>
            <span className="rec-item-kicker">
              <em style={{ color }}>{isMove ? (TRANSPORT_TYPE_LABELS[it.mode ?? 'other'] ?? it.mode) : KIND_LABEL[it.kind]}</em>
              {it.aiMode && <span className="rec-pill rec-pill--ai"><Sparkles size={10} /> AI</span>}
              {unsure && <span className="rec-pill rec-pill--warn" title={t('Pewność rozpoznania środka transportu')}>{t('pewność {n}%', { n: Math.round((it.modeConfidence ?? 0) * 100) })}</span>}
              {it.night && !isMember && <span className="rec-pill">{t('noc')}</span>}
              {isMove && !!it.stopsInside && <span className="rec-pill" title={t('Połączone przez postoje techniczne')}>{t('z postojem')} ×{it.stopsInside}</span>}
            </span>
            <b><KindIcon it={it} />{isMember ? t('W noclegu: {place}', { place: placeLabel(it.place, 'nocleg') }) : itemTitle(it)}</b>
            <span className="rec-figline">
              <span>{fmtMinutes(it.durationMin)}</span>
              {isMove && it.distanceKm !== undefined && <span><strong>{it.distanceKm.toLocaleString(locale)}</strong> km</span>}
              {isMove && it.avgKmh !== undefined && <span>{t('śr.')} <strong>{Math.round(it.avgKmh)}</strong> km/h</span>}
              {isMove && it.maxKmh ? <span>{t('maks.')} {Math.round(it.maxKmh)}</span> : null}
              {nights && <span><strong>{nights}</strong></span>}
              {it.pointCount > 0 && <span className="rec-figline-muted">{it.pointCount.toLocaleString(locale)} {t('pkt')}</span>}
            </span>
            {it.aiNote && <span className="rec-ai-note"><Sparkles size={12} /> {it.aiNote}</span>}
            {notes.map(n => <q key={n.id}>{n.text}</q>)}
          </button>

          <div className="rec-item-side">
            {isMove && spark && <SpeedSpark samples={spark} color={color} from={it.start} to={it.end} />}
            {photos.length > 0 && (
              <div className="rec-thumbs">
                {photos.slice(0, 3).map((p, i) => p.thumb && <img key={i} src={mediaUrl(p.thumb)} alt="" loading="lazy" />)}
                {photos.length > 3 && <span>+{photos.length - 3}</span>}
              </div>
            )}
          </div>
          {!it.applied && it.proposal && (
            <button type="button" className="icon-btn" onClick={onOpen} aria-label={t('Edytuj')}><ChevronDown size={16} className={open ? 'rot' : undefined} /></button>
          )}
        </div>

        {(verdict || it.applied || onMerge || onSplit) && (
          <div className="rec-item-foot">
            {it.applied
              ? <span className="rec-verdict rec-verdict--done"><Check size={12} /> {t('zapisane w podróży')}</span>
              : verdict && <span className={`rec-verdict rec-verdict--${verdict.tone}`}>{verdict.tone === 'link' || verdict.tone === 'upd' ? <Link2 size={12} /> : null}{verdict.text}</span>}
            {it.match && <span className="rec-verdict-name">{it.match.name}</span>}
            {onMerge && <button type="button" className="rec-merge" disabled={merging} onClick={onMerge}
              title={t('Przejazd przed i po tym postoju stanie się jednym przejazdem')}><Route size={12} /> {t('Postój techniczny: połącz przejazdy')}</button>}
            {onSplit && <button type="button" className="rec-merge" disabled={merging} onClick={onSplit}><Route size={12} /> {t('Rozdziel')}</button>}
          </div>
        )}

        {open && !it.applied && it.proposal && entity && (
          <div className="rec-item-edit">
            {isMove && (
              <div className="segmented rec-entity-switch" role="radiogroup" aria-label={t('Rodzaj wpisu')}>
                {MOVE_ENTITIES.map(e => (
                  <button key={e} type="button" role="radio" aria-checked={entity === e} className={entity === e ? 'is-active' : ''} onClick={() => onEntity(e)}>
                    {ENTITY_LABEL[e]}
                  </button>
                ))}
              </div>
            )}
            <EntityFieldsForm section={ENTITY_SECTION[entity]} value={data} onChange={onData} travelId={travelId} />
            {notes.length > 0 && (
              <div className="rec-item-notes">
                <span className="field-label">{t('Notatki głosowe z tego odcinka')}</span>
                {notes.map(n => <NoteLine key={n.id} note={n} onSave={entry => onNote(n.id, entry)} />)}
              </div>
            )}
          </div>
        )}
      </div>
    </li>
  )
}
