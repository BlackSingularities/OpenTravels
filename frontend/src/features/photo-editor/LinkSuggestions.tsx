import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Loader2 } from '../../components/icons/symbols'
import AppIcon, { type AppIconName } from '../../components/icons/AppIcon'
import QueuedImage from '../../components/ui/QueuedImage'
import VideoMark from '../../components/ui/VideoMark'
import { EdEmpty, dayLabel } from '../editor-kit/EditorKit'
import { photosApi } from '../../api/index'
import { editorApi } from '../../api/editor'
import { imgUrl } from '../../utils/imageUrl'
import type { PhotoLinkCandidate, PhotoLinkKind, PhotoLinkSuggestion } from '../../types/photoLinks'
import { t, tn } from '../../i18n'

const ICON: Record<PhotoLinkKind, AppIconName> = { flight: 'plane', transport: 'train', carTrip: 'car', activity: 'attraction', purchase: 'store', stay: 'bed' }
const LABEL: Record<PhotoLinkKind, string> = {
  flight: t('Lot'), transport: t('Przejazd'), carTrip: t('Samochód'), activity: t('Aktywność'), purchase: t('Zakup'), stay: t('Nocleg'),
}

const key = (c: PhotoLinkCandidate) => `${c.kind}:${c.id}`

function when(c: PhotoLinkCandidate): string {
  if (c.inProgress) return t('w trakcie')
  if (c.deltaMinutes == null) return t('tego dnia')
  const m = Math.abs(c.deltaMinutes)
  return c.deltaMinutes > 0 ? t('{m} min przed', { m }) : t('{m} min po', { m })
}

interface RowState { choice: string; place: boolean; on: boolean }

/**
 * Photos of one trip tied to no record, each with the record it was most
 * likely taken at: a flight or ride in progress, an activity or purchase within
 * an hour, else an activity of that day. Accepting pins the photo there and,
 * for a photo without coordinates, takes the record's place (an activity's own
 * place, the leg's point at that moment) — still editable in its metadata.
 */
export default function LinkSuggestions({ travelId, tripStart, onChanged, onDetails }: {
  travelId: string
  tripStart?: string
  onChanged: () => void
  onDetails: (photoId: string) => void
}) {
  const q = useQuery<{ items: PhotoLinkSuggestion[] }>({
    queryKey: ['photos', 'link-suggestions', travelId],
    queryFn: () => photosApi.linkSuggestions(travelId),
    staleTime: 30_000,
  })
  const [state, setState] = useState<Record<string, RowState>>({})
  const [skipped, setSkipped] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState<string | null>(null)
  const [note, setNote] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null)

  const rows = useMemo(() => (q.data?.items ?? []).filter(r => !skipped.has(r.photo.id)), [q.data, skipped])
  const stateOf = (r: PhotoLinkSuggestion): RowState => state[r.photo.id] ?? {
    choice: key(r.options[0]),
    place: !r.photo.coordinates && !!r.options[0].place,
    on: true,
  }
  const patch = (id: string, r: PhotoLinkSuggestion, p: Partial<RowState>) =>
    setState(prev => ({ ...prev, [id]: { ...stateOf(r), ...p } }))

  const accept = async (list: PhotoLinkSuggestion[]) => {
    if (!list.length) return
    setBusy(list.length === 1 ? list[0].photo.id : 'all')
    setNote(null)
    let ok = 0, placed = 0, failed = 0
    for (const r of list) {
      const s = stateOf(r)
      const c = r.options.find(o => key(o) === s.choice) ?? r.options[0]
      try {
        const res = await editorApi.linkPhoto(r.photo.id, c.kind, c.id, { place: s.place })
        ok++
        if (res?.place) placed++
      } catch { failed++ }
    }
    setBusy(null)
    setNote({
      tone: failed ? 'bad' : 'ok',
      text: [
        t('Przypięto {n} {photos}.', { n: ok, photos: tn(ok, 'zdjęcie', 'zdjęcia', 'zdjęć') }),
        placed ? t('Miejsce ustawione dla {n}.', { n: placed }) : '',
        failed ? t('{n} nie udało się przypiąć.', { n: failed }) : '',
      ].filter(Boolean).join(' '),
    })
    onChanged()
    void q.refetch()
  }

  if (q.isLoading) return <EdEmpty icon={<Loader2 size={22} className="app-spin" />} title={t('Szukam, do czego pasują zdjęcia…')} />
  if (q.isError) return <EdEmpty icon={<AppIcon name="alert" size={22} />} title={t('Nie udało się wczytać propozycji.')} />
  if (!rows.length) {
    return <EdEmpty icon={<AppIcon name="check" size={22} />} title={t('Brak propozycji')}
      text={t('Każde zdjęcie tej podróży jest już przypięte albo w jego czasie nic się nie działo.')} />
  }

  const picked = rows.filter(r => stateOf(r).on)
  // one heading per day, like the grid
  const days: Array<{ day: string; rows: PhotoLinkSuggestion[] }> = []
  for (const r of rows) {
    const day = r.photo.at.slice(0, 10)
    const last = days[days.length - 1]
    if (last && last.day === day) last.rows.push(r); else days.push({ day, rows: [r] })
  }

  return (
    <div className="pls">
      <div className="pls-head">
        <p>{t('Zdjęcia bez powiązania i wpisy z ich czasu. Zdjęcie bez GPS dostaje miejsce wpisu, które potem możesz poprawić w jego metadanych.')}</p>
        <button type="button" className="btn-primary" disabled={!!busy || !picked.length} onClick={() => accept(picked)}>
          {busy === 'all' ? <Loader2 size={15} className="app-spin" /> : <AppIcon name="link" size={15} />}
          {t('Przypnij zaznaczone ({n})', { n: picked.length })}
        </button>
      </div>
      {note && <p className={`pls-note is-${note.tone}`} role="status">{note.text}</p>}
      {days.map(d => {
        const l = dayLabel(d.day, tripStart)
        return (
          <section key={d.day} className="ed-day pls-day">
            <h3 className="ed-day-head"><span>{l.main}</span>{l.sub && <small>{l.sub}</small>}</h3>
            <ul className="pls-list">
              {d.rows.map(r => {
                const s = stateOf(r)
                const c = r.options.find(o => key(o) === s.choice) ?? r.options[0]
                const hasGps = !!r.photo.coordinates
                return (
                  <li key={r.photo.id} className={`pls-row${s.on ? '' : ' is-off'}`}>
                    <input type="checkbox" checked={s.on} onChange={e => patch(r.photo.id, r, { on: e.target.checked })}
                      aria-label={t('Przypnij {name}', { name: r.photo.filename ?? r.photo.id })} />
                    <button type="button" className="pls-thumb" onClick={() => onDetails(r.photo.id)} title={t('Metadane zdjęcia')}>
                      <QueuedImage src={imgUrl(r.photo.thumbnailPath)} alt="" />
                      <VideoMark photo={r.photo as never} compact />
                    </button>
                    <span className="pls-when num">{r.photo.at.length > 10 ? r.photo.at.slice(11, 16) : '—'}</span>
                    <span className="pls-arrow" aria-hidden="true"><AppIcon name="arrow-right" size={14} /></span>
                    <div className="pls-rec">
                      <span className="pls-rec-icon"><AppIcon name={ICON[c.kind]} size={16} /></span>
                      <div className="pls-rec-text">
                        {r.options.length > 1 ? (
                          <select value={s.choice} onChange={e => {
                            const next = r.options.find(o => key(o) === e.target.value)
                            patch(r.photo.id, r, { choice: e.target.value, place: !hasGps && !!next?.place })
                          }} aria-label={t('Wpis dla zdjęcia')}>
                            {r.options.map(o => <option key={key(o)} value={key(o)}>{`${o.title || LABEL[o.kind]} · ${when(o)}`}</option>)}
                          </select>
                        ) : <b>{c.title || LABEL[c.kind]}</b>}
                        <small>{[LABEL[c.kind], c.detail, when(c)].filter(Boolean).join(' · ')}</small>
                        {c.stretch && <small className="pls-grow">{c.stretch.time ? t('początek przesunie się na {time}', { time: c.stretch.time }) : t('koniec przesunie się na {time}', { time: c.stretch.endTime ?? '' })}</small>}
                      </div>
                    </div>
                    <label className={`pls-place${!c.place || hasGps ? ' is-muted' : ''}`}>
                      <input type="checkbox" checked={s.place && !!c.place && !hasGps} disabled={!c.place || hasGps}
                        onChange={e => patch(r.photo.id, r, { place: e.target.checked })} />
                      <AppIcon name="pin" size={12} />
                      <span>{hasGps ? t('ma już miejsce') : c.place ? (c.place.location || t('miejsce wpisu')) : t('wpis bez miejsca')}</span>
                    </label>
                    <span className="pls-actions">
                      <button type="button" className="btn-secondary" disabled={!!busy} onClick={() => accept([r])}>
                        {busy === r.photo.id ? <Loader2 size={14} className="app-spin" /> : t('Przypnij')}
                      </button>
                      <button type="button" className="icon-btn" title={t('Pomiń')} aria-label={t('Pomiń')}
                        onClick={() => setSkipped(prev => new Set(prev).add(r.photo.id))}><AppIcon name="close" size={14} /></button>
                    </span>
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
