import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { assistantApi, isBusy } from '../api/assistant'
import { travelsApi } from '../api/travels'
import { Plus, Trash2 } from '../components/icons/symbols'
import { confirm } from '../components/ui/confirm'
import { queryKeys } from '../config/queryKeys'
import Chat from '../features/assistant/Chat'
import Recordings from '../features/assistant/Recordings'
import Inbox, { type InboxFilter } from '../features/changes/Inbox'
import { errorText } from '../features/instance/options'
import { usePendingChanges } from '../hooks/usePendingChanges'
import { useModule } from '../hooks/useInstance'
import { t } from '../i18n'
import type { TravelSummary } from '../types'
import { fmtDateTimeShort } from './admin/adminData'

type Panel = 'chat' | 'inbox' | 'threads'

/** One place for everything the app does with AI: a conversation, the inbox of
 *  proposals (from the chat and forwarded e-mails) and the GPS recordings. */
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
  const panel = (params.get('panel') as Panel) || 'chat'
  const setPanel = (next: Panel) => setParams(p => { const n = new URLSearchParams(p); n.set('panel', next); return n }, { replace: true })

  const { data: travels = [] } = useQuery<TravelSummary[]>({ queryKey: queryKeys.travels.all(), queryFn: () => travelsApi.list() })
  const { data: threads = [] } = useQuery({ queryKey: queryKeys.assistant.threads(), queryFn: assistantApi.threads })
  const { data: thread } = useQuery({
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

  const threadList = (
    <aside className="as-side">
      <Link to={travelId ? `/assistant?travel=${travelId}` : '/assistant'} className="btn-primary as-new" onClick={() => setPanel('chat')}>
        <Plus size={16} />{t('Nowa rozmowa')}
      </Link>
      <div className="as-side-block">
        <div className="as-side-head"><h3>{t('Rozmowy')}</h3></div>
        {threads.length === 0 ? <p className="as-muted">{t('Jeszcze nie rozmawialiście.')}</p> : (
          <ul className="as-threads">
            {threads.map(x => (
              <li key={x.id} className={x.id === threadId ? 'is-active' : undefined}>
                <Link to={`/assistant/${x.id}`} className="as-thread" onClick={() => setPanel('chat')}>
                  <span className="as-thread-title">{x.title || t('Nowa rozmowa')}</span>
                  <small>{[travels.find(tr => tr.id === x.travelId)?.name, fmtDateTimeShort(x.updatedAt)].filter(Boolean).join(' · ')}</small>
                </Link>
                <button type="button" className="icon-btn as-thread-del" title={t('Usuń rozmowę')} aria-label={t('Usuń rozmowę')}
                  onClick={async () => {
                    if (await confirm(t('Rozmowa zniknie. Propozycje w skrzynce i zapisane dane zostają.'), { title: t('Usunąć rozmowę?'), confirmLabel: t('Usuń'), cancelLabel: t('Anuluj') })) remove.mutate(x.id)
                  }}><Trash2 size={14} /></button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {recorder && <Recordings onError={fail} />}
      <button type="button" className="btn-quiet as-clear" disabled={clear.isPending} onClick={async () => {
        if (await confirm(
          t('Znikną wszystkie rozmowy i surowe ślady nagrań już przeniesionych do podróży. Zapisane wpisy, trasy GPX przejazdów i propozycje czekające w skrzynce zostają.'),
          { title: t('Wyczyścić Asystenta?'), confirmLabel: t('Wyczyść'), cancelLabel: t('Anuluj') },
        )) clear.mutate()
      }}><Trash2 size={14} />{t('Wyczyść Asystenta')}</button>
    </aside>
  )

  return (
    <div className={`as-page is-${panel}`}>
      <nav className="segmented as-tabs" aria-label={t('Widok Asystenta')}>
        <button type="button" className={panel === 'threads' ? 'active' : ''} onClick={() => setPanel('threads')}>{t('Rozmowy')}</button>
        <button type="button" className={panel === 'chat' ? 'active' : ''} onClick={() => setPanel('chat')}>{t('Czat')}</button>
        <button type="button" className={panel === 'inbox' ? 'active' : ''} onClick={() => setPanel('inbox')}>
          {t('Skrzynka')}{pending.total > 0 && <span className="as-count">{pending.total}</span>}
        </button>
      </nav>
      {threadList}
      <Chat
        key={threadId ?? 'new'}
        thread={threadId ? thread : undefined}
        travels={travels}
        travelId={travelId}
        onTravel={setTravelId}
        onSend={(text, files) => send.mutate({ text, files })}
        sending={send.isPending}
        error={error}
        onError={fail}
        onOpenInbox={openInbox}
        initialText={params.get('prompt') ?? undefined}
      />
      <aside className="as-inbox" aria-label={t('Skrzynka propozycji')}>
        <div className="as-inbox-head">
          <h2>{t('Skrzynka')}</h2>
          {pending.total > 0 && <span className="as-count">{pending.total}</span>}
        </div>
        <Inbox filter={filter} onFilter={next => { setFilter(next); setFocus(null) }} focus={focus} />
      </aside>
    </div>
  )
}
