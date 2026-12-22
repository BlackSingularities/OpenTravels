import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTopBarSlot } from '../hooks/useTopBarSlot'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { assistantApi, isBusy } from '../api/assistant'
import { travelsApi } from '../api/travels'
import { Mail, PanelLeftOpen, Pencil, Trash2, X } from '../components/icons/symbols'
import { confirm } from '../components/ui/confirm'
import { queryKeys } from '../config/queryKeys'
import Chat from '../features/assistant/Chat'
import Plans from '../features/assistant/Plans'
import Recordings from '../features/assistant/Recordings'
import Threads from '../features/assistant/Threads'
import Inbox, { type InboxFilter } from '../features/changes/Inbox'
import { errorText } from '../features/instance/options'
import { usePendingChanges } from '../hooks/usePendingChanges'
import { useModule } from '../hooks/useInstance'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { t } from '../i18n'
import type { TravelSummary } from '../types'

type Panel = 'chat' | 'inbox' | 'threads'

/** One place for everything the app does with AI: the conversation in the middle,
 *  past ones and GPS recordings in a list on the left, the inbox of proposals
 *  (from the chat and forwarded e-mails) in a panel on the right. */
export default function AssistantPage() {
  const { threadId } = useParams()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const recorder = useModule('recorder')
  const pending = usePendingChanges()
  const [error, setError] = useState<string | null>(null)
  const [travelId, setTravelId] = useState(params.get('travel') ?? '')
  const [filter, setFilter] = useState<InboxFilter>(params.get('inbox') ?? 'all')
  const [focus, setFocus] = useState<string | null>(null)
  // below this width the list and the inbox slide over the chat
  const narrow = useMediaQuery('(max-width: 1180px)')
  const [listOpen, setListOpen] = useState(() => localStorage.getItem('assistant-list') !== 'false')
  const [bar, setBar] = useState<HTMLElement | null>(null)
  useEffect(() => { setBar(document.getElementById('topbar-actions')) }, [])
  // "Nowa rozmowa" takes the page title's place in the top bar (the list keeps it on narrow screens)
  const slot = useTopBarSlot(1024)
  const panel = (params.get('panel') as Panel) || 'chat'
  const setPanel = (next: Panel) => setParams(p => { const n = new URLSearchParams(p); n.set('panel', next); return n }, { replace: true })

  const { data: travels = [] } = useQuery<TravelSummary[]>({ queryKey: queryKeys.travels.all(), queryFn: () => travelsApi.list() })
  const { data: threads = [] } = useQuery({ queryKey: queryKeys.assistant.threads(), queryFn: assistantApi.threads })
  const { data: thread, isLoading: threadLoading } = useQuery({
    queryKey: queryKeys.assistant.thread(threadId ?? ''),
    queryFn: () => assistantApi.thread(threadId!),
    enabled: !!threadId,
    refetchInterval: q => (isBusy(q.state.data) ? 2500 : false),
  })
  const busy = isBusy(thread)
  const wasBusy = useRef(false)
  useEffect(() => {
    // The answer arrived: proposals, counts and recordings changed elsewhere too.
    if (wasBusy.current && !busy) {
      qc.invalidateQueries({ queryKey: queryKeys.changes.list() })
      qc.invalidateQueries({ queryKey: queryKeys.changes.count() })
      qc.invalidateQueries({ queryKey: queryKeys.assistant.threads() })
      qc.invalidateQueries({ queryKey: queryKeys.recorder.all() })
      // a planning task may have made a trip
      qc.invalidateQueries({ queryKey: ['travels'] })
      qc.invalidateQueries({ queryKey: queryKeys.planner.plans() })
    }
    wasBusy.current = busy
  }, [busy, qc])

  const fail = (e: unknown) => setError(errorText(e, t('Nie udało się połączyć z serwerem.')))
  const send = useMutation({
    mutationFn: ({ text, files }: { text: string; files: File[] }) =>
      assistantApi.send({ text, files, threadId, travelId: travelId || thread?.travelId || null }),
    onSuccess: next => {
      setError(null)
      qc.setQueryData(queryKeys.assistant.thread(next.id), next)
      qc.invalidateQueries({ queryKey: queryKeys.assistant.threads() })
      if (next.id !== threadId) navigate(`/assistant/${next.id}${travelId ? `?travel=${travelId}` : ''}`)
    },
    onError: fail,
  })
  const remove = useMutation({
    mutationFn: (id: string) => assistantApi.remove(id),
    onSuccess: (_, id) => {
      qc.invalidateQueries({ queryKey: queryKeys.assistant.threads() })
      if (id === threadId) navigate('/assistant')
    },
    onError: fail,
  })
  const clear = useMutation({
    mutationFn: assistantApi.clear,
    onSuccess: () => { qc.invalidateQueries(); navigate('/assistant') },
    onError: fail,
  })

  const openInbox = (pool: string) => {
    setFilter(travels.some(x => x.id === pool) ? pool : 'all')
    setFocus(pool)
    setPanel('inbox')
  }

  const toggleList = () => {
    if (narrow) { setPanel(panel === 'threads' ? 'chat' : 'threads'); return }
    setListOpen(open => { localStorage.setItem('assistant-list', String(!open)); return !open })
  }
  const toggleInbox = () => setPanel(panel === 'inbox' ? 'chat' : 'inbox')
  const listShown = narrow ? panel === 'threads' : listOpen
  const closeList = () => { if (narrow) setPanel('chat') }
  const newHref = travelId ? `/assistant?travel=${travelId}` : '/assistant'

  // the page's own switches live in the app top bar, next to the theme
  const controls = (
    <>
      <button type="button" className="icon-btn" aria-expanded={listShown} onClick={toggleList}
        title={listShown ? t('Ukryj rozmowy') : t('Pokaż rozmowy')} aria-label={listShown ? t('Ukryj rozmowy') : t('Pokaż rozmowy')}>
        <PanelLeftOpen size={17} />
      </button>
      {!slot && !listShown && <Link to={newHref} className="icon-btn" title={t('Nowa rozmowa')} aria-label={t('Nowa rozmowa')}><Pencil size={17} /></Link>}
      <button type="button" className={`as-inbox-toggle${panel === 'inbox' ? ' is-on' : ''}`} aria-expanded={panel === 'inbox'} onClick={toggleInbox} title={t('Skrzynka propozycji')}>
        <Mail size={16} /><span className="hide-sm">{t('Skrzynka')}</span>
        {pending.total > 0 && <span className="as-count">{pending.total}</span>}
      </button>
    </>
  )

  return (
    <div className={`as-page${listShown ? ' has-list' : ''}${panel === 'inbox' ? ' has-inbox' : ''}`}>
      {bar && createPortal(controls, bar)}
      {slot && createPortal(<Link to={newHref} className="btn-secondary as-new-top" onClick={closeList}><Pencil size={15} />{t('Nowa rozmowa')}</Link>, slot)}
      {(listShown && narrow) || (panel === 'inbox' && narrow)
        ? <button type="button" className="as-scrim" aria-label={t('Zamknij')} onClick={() => setPanel('chat')} /> : null}
      {listShown && (
        <aside className="as-side" aria-label={t('Rozmowy')}>
          <div className="as-side-scroll">
            <Threads threads={threads} travels={travels} activeId={threadId} newHref={slot ? undefined : newHref} onOpen={closeList} onRemove={id => remove.mutate(id)} />
            <Plans travels={travels} onOpen={closeList} onError={fail} />
            {recorder && <Recordings onError={fail} />}
          </div>
          <button type="button" className="as-clear" disabled={clear.isPending} onClick={async () => {
            if (await confirm(
              t('Znikną wszystkie rozmowy i surowe ślady nagrań już przeniesionych do podróży. Zapisane wpisy, trasy GPX przejazdów i propozycje czekające w skrzynce zostają.'),
              { title: t('Wyczyścić Asystenta?'), confirmLabel: t('Wyczyść'), cancelLabel: t('Anuluj') },
            )) clear.mutate()
          }}><Trash2 size={15} />{t('Wyczyść Asystenta')}</button>
        </aside>
      )}
      <Chat
        key={threadId ?? 'new'}
        thread={threadId ? thread : undefined}
        loading={threadLoading}
        travels={travels}
        travelId={travelId || thread?.travelId || ''}
        onTravel={setTravelId}
        onSend={(text, files) => send.mutateAsync({ text, files })}
        outgoing={send.isPending ? send.variables : undefined}
        error={error}
        onError={fail}
        onOpenInbox={openInbox}
        initialText={params.get('prompt') ?? undefined}
      />
      {panel === 'inbox' && (
        <aside className="as-inbox" aria-label={t('Skrzynka propozycji')}>
          <div className="as-inbox-head">
            <h2>{t('Skrzynka')}</h2>
            <button type="button" className="icon-btn" onClick={() => setPanel('chat')} title={t('Zamknij')} aria-label={t('Zamknij')}><X size={15} /></button>
          </div>
          <Inbox filter={filter} onFilter={next => { setFilter(next); setFocus(null) }} focus={focus} />
        </aside>
      )}
    </div>
  )
}
