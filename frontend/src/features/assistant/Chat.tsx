import { useEffect, useLayoutEffect, useRef, useState, type DragEvent, type KeyboardEvent } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { assistantApi, type AppChange, type AssistantMessage, type AssistantTask, type AssistantThread } from '../../api/assistant'
import { ArrowDown, ArrowUp, CalendarDays, Check, Copy, Loader2, Paperclip, Plus, Route, Sparkles, Ticket, Undo2, Wallet, X } from '../../components/icons/symbols'
import { FilterPill } from '../../components/ui/FilterBar'
import MarkdownText from '../../components/ui/MarkdownText'
import WebSources from '../../components/ui/WebSources'
import { SECTION_LABELS, type EntitySection } from '../../config/entityFields'
import { queryKeys } from '../../config/queryKeys'
import { t, tn } from '../../i18n'
import type { TravelSummary } from '../../types'
import ChangeDiff from '../changes/ChangeDiff'

const STATUS: Record<string, string> = {
  pending: t('czeka'), applied: t('zatwierdzone'), rejected: t('odrzucone'), replaced: t('zastąpione'),
}
const TASK_LABEL: Record<AssistantTask['kind'], string> = {
  tripPlan: t('Nowy plan podróży'), planView: t('Plan podróży'), summary: t('Podsumowanie podróży'), analyzeRecording: t('Analiza nagrania'),
}
const SECTION_NAMES: Record<string, string> = {
  plan: t('Brudnopis planu'), planView: t('Plan'), planViewDay: t('Dzień planu'), planViewItem: t('Punkt planu'),
  planViewBooking: t('Rezerwacja w planie'), planViewTip: t('Wskazówka w planie'), reminder: t('Przypomnienie'),
  reminderSettings: t('Ustawienia przypomnień'), document: t('Dokument'), poolItem: t('Propozycja'),
  libraryItem: t('Zdjęcie z NAS'), recording: t('Nagranie'), recordingNote: t('Notatka nagrania'),
  tripPlan: t('Wygenerowany plan'), instance: t('Ustawienia aplikacji'),
}
const sectionName = (s: string) => SECTION_LABELS[s as EntitySection] ?? SECTION_NAMES[s] ?? s

const SUGGESTIONS: Array<{ icon: typeof Ticket; title: string; text: string }> = [
  { icon: Ticket, title: t('Wczytaj bilet'), text: t('Dodaj lot z załączonego biletu') },
  { icon: Wallet, title: t('Policz wydatki'), text: t('Ile wydałem na noclegi we wszystkich podróżach?') },
  { icon: CalendarDays, title: t('Zaplanuj wyjazd'), text: t('Zaplanuj 7 dni w Portugalii w maju dla 2 osób, spokojne tempo') },
  { icon: Route, title: t('Opisz nagranie'), text: t('Przeanalizuj ostatnie nagranie') },
]

/** The clipboard API needs https; a home server often runs without it. */
async function copyText(text: string) {
  if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return }
  const area = Object.assign(document.createElement('textarea'), { value: text })
  area.style.cssText = 'position:fixed;opacity:0'
  document.body.append(area)
  area.select()
  document.execCommand('copy')
  area.remove()
}

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (!done) return
    const timer = window.setTimeout(() => setDone(false), 1600)
    return () => window.clearTimeout(timer)
  }, [done])
  const label = done ? t('Skopiowano') : t('Kopiuj odpowiedź')
  return (
    <button type="button" className="icon-btn" title={label} aria-label={label} onClick={() => copyText(text).then(() => setDone(true))}>
      {done ? <Check size={15} /> : <Copy size={15} />}
    </button>
  )
}

function Proposals({ message, thread, onOpenInbox }: { message: AssistantMessage; thread: AssistantThread; onOpenInbox: (pool: string) => void }) {
  const ids = message.itemIds ?? []
  if (!ids.length) return null
  const waiting = ids.filter(id => thread.itemStatus[id] === 'pending').length
  return (
    <div className="as-card">
      <div className="as-card-head">
        <strong>{ids.length} {tn(ids.length, 'propozycja w skrzynce', 'propozycje w skrzynce', 'propozycji w skrzynce')}</strong>
        {waiting > 0 && <button type="button" className="btn-quiet" onClick={() => onOpenInbox(message.pool!)}>{t('Przejrzyj')}</button>}
      </div>
      <ul className="as-list">
        {ids.map((id, i) => (
          <li key={id}>
            <span>{message.proposals?.[i]?.title || sectionName(message.proposals?.[i]?.section ?? '')}</span>
            <small className={`as-status as-status--${thread.itemStatus[id] ?? 'replaced'}`}>{STATUS[thread.itemStatus[id] ?? 'replaced']}</small>
          </li>
        ))}
      </ul>
    </div>
  )
}

function AppChanges({ message, thread, onError }: { message: AssistantMessage; thread: AssistantThread; onError: (e: unknown) => void }) {
  const qc = useQueryClient()
  const changes = message.appChanges ?? []
  const waiting = changes.filter(c => c.status === 'pending')
  const [picked, setPicked] = useState<Record<string, boolean>>({})
  const chosen = waiting.filter(c => picked[c.id] ?? true).map(c => c.id)
  const decide = useMutation({
    mutationFn: (accept: boolean) => assistantApi.decide(thread.id, message.id, chosen, accept),
    onSuccess: next => { qc.setQueryData(queryKeys.assistant.thread(thread.id), next); qc.invalidateQueries() },
    onError,
  })
  if (!changes.length) return null
  return (
    <div className="as-card">
      <div className="as-card-head"><strong>{t('Zmiany w aplikacji')}</strong></div>
      <ul className="as-changes">
        {changes.map((c: AppChange) => (
          <li key={c.id}>
            <label className="as-change-head">
              {c.status === 'pending'
                ? <input type="checkbox" checked={picked[c.id] ?? true} onChange={e => setPicked(p => ({ ...p, [c.id]: e.target.checked }))} />
                : <small className={`as-status as-status--${c.status}`}>{STATUS[c.status]}</small>}
              <strong>{c.title || sectionName(c.section)}</strong>
              <small>{sectionName(c.section)}</small>
            </label>
            {c.reason && <p className="as-reason">{c.reason}</p>}
            {c.status === 'pending' && c.action !== 'delete' && <ChangeDiff change={c} changedOnly />}
          </li>
        ))}
      </ul>
      {waiting.length > 0 && (
        <div className="as-card-actions">
          <button type="button" className="btn-primary" disabled={!chosen.length || decide.isPending} onClick={() => decide.mutate(true)}>
            {t('Zastosuj ({n})', { n: chosen.length })}
          </button>
          <button type="button" className="btn-secondary" disabled={!chosen.length || decide.isPending} onClick={() => decide.mutate(false)}>{t('Odrzuć')}</button>
        </div>
      )}
    </div>
  )
}

function Tasks({ message, thread, onOpenInbox, onError }: {
  message: AssistantMessage; thread: AssistantThread; onOpenInbox: (pool: string) => void; onError: (e: unknown) => void
}) {
  const qc = useQueryClient()
  const undo = useMutation({
    mutationFn: (taskId: string) => assistantApi.undoTask(thread.id, message.id, taskId),
    onSuccess: next => { qc.setQueryData(queryKeys.assistant.thread(thread.id), next); qc.invalidateQueries() },
    onError,
  })
  if (!message.tasks?.length) return null
  return (
    <ul className="as-tasks">
      {message.tasks.map(task => (
        <li key={task.id} className={`as-task is-${task.status}`}>
          {task.status === 'queued' || task.status === 'running' ? <Loader2 size={16} className="spin-icon" /> : <Sparkles size={16} />}
          <span className="as-task-body">
            <strong>{TASK_LABEL[task.kind]}{task.scope?.startsWith('day:') && ` · ${task.scope.slice(4)}`}</strong>
            <small>{task.status === 'queued' ? t('W kolejce…') : task.status === 'running' ? (task.note || t('Trwa, to może potrwać kilka minut…')) : task.note}</small>
          </span>
          {task.status === 'done' && (task.kind === 'planView' || task.kind === 'tripPlan') && task.travelId && (
            <Link className="btn-quiet" to={`/travel/${task.travelId}/plan`}>{t('Otwórz plan')}</Link>
          )}
          {task.status === 'done' && task.canUndo && (
            <button type="button" className="btn-quiet" disabled={undo.isPending} onClick={() => undo.mutate(task.id)}><Undo2 size={13} />{t('Cofnij')}</button>
          )}
          {task.status === 'done' && task.kind === 'summary' && task.itemIds?.length && thread.itemStatus[task.itemIds[0]] === 'pending' && (
            <button type="button" className="btn-quiet" onClick={() => onOpenInbox(task.pool ?? task.travelId!)}>{t('Przejrzyj')}</button>
          )}
          {task.status === 'done' && task.kind === 'analyzeRecording' && task.recordingId && (
            <Link className="btn-quiet" to={`/assistant/recordings/${task.recordingId}`}>{t('Przejrzyj na mapie')}</Link>
          )}
        </li>
      ))}
    </ul>
  )
}

function UserMessage({ text, files = [] }: { text: string; files?: string[] }) {
  return (
    <div className="as-msg is-user">
      {files.length > 0 && (
        <div className="as-files">{files.map((f, i) => <span key={i} className="as-file"><Paperclip size={13} /><span>{f}</span></span>)}</div>
      )}
      {text && <p className="as-bubble">{text}</p>}
    </div>
  )
}

const Thinking = () => (
  <p className="as-thinking"><span className="as-dots" aria-hidden="true"><i /><i /><i /></span>{t('Asystent czyta dane i pisze odpowiedź…')}</p>
)

function Message({ message, thread, travels, onOpenInbox, onError }: {
  message: AssistantMessage; thread: AssistantThread; travels: TravelSummary[]
  onOpenInbox: (pool: string) => void; onError: (e: unknown) => void
}) {
  if (message.role === 'user') return <UserMessage text={message.text} files={message.files} />
  const travel = travels.find(x => x.id === message.travelId)
  return (
    <div className="as-msg is-assistant">
        {message.status === 'thinking' ? (
          <Thinking />
        ) : message.status === 'error' ? (
          <p className="as-error">{message.error || t('Nie udało się odpowiedzieć.')}</p>
        ) : (
          <>
            {travel && <Link className="as-travel" to={`/travel/${travel.id}`}>{travel.name}</Link>}
            <MarkdownText text={message.text || t('Gotowe.')} className="as-text" />
            {!!message.warnings?.length && <ul className="as-warnings">{message.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>}
            {!!message.sources?.length && <WebSources sources={message.sources} />}
            {message.webFailed && <p className="as-muted as-web-failed">{t('Dostawca AI odrzucił wyszukiwanie w internecie, więc odpowiedź powstała bez niego.')}</p>}
            <Proposals message={message} thread={thread} onOpenInbox={onOpenInbox} />
            <AppChanges message={message} thread={thread} onError={onError} />
            <Tasks message={message} thread={thread} onOpenInbox={onOpenInbox} onError={onError} />
            {message.text && <div className="as-msg-tools"><CopyButton text={message.text} /></div>}
          </>
        )}
    </div>
  )
}

export default function Chat({ thread, loading, travels, travelId, onTravel, onSend, outgoing, error, onError, onOpenInbox, initialText }: {
  thread?: AssistantThread
  /** An existing conversation is still being fetched. */
  loading: boolean
  travels: TravelSummary[]
  travelId: string
  onTravel: (id: string) => void
  onSend: (text: string, files: File[]) => Promise<unknown>
  /** The message on its way to the server, shown at once. */
  outgoing?: { text: string; files: File[] }
  error: string | null
  onError: (e: unknown) => void
  onOpenInbox: (pool: string) => void
  initialText?: string
}) {
  const [text, setText] = useState(initialText ?? '')
  const [files, setFiles] = useState<File[]>([])
  const [dragging, setDragging] = useState(false)
  const [away, setAway] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const count = thread?.messages.length ?? 0
  const thinking = thread?.messages.some(m => m.status === 'thinking') ?? false
  const sending = !!outgoing
  const empty = !count && !sending && !loading
  const ready = !sending && !thinking && (!!text.trim() || files.length > 0)

  const toEnd = (behavior: ScrollBehavior = 'auto') => listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior })
  useEffect(() => { toEnd() }, [count, thinking, sending, thread?.id])
  useEffect(() => { if (initialText) setText(initialText) }, [initialText])
  // the field grows with the text, up to the limit in the stylesheet
  useLayoutEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [text, empty])

  const send = () => {
    if (!ready) return
    const draft = { text, files }
    setText('')
    setFiles([])
    // a failed message comes back to the field
    onSend(text.trim(), files).catch(() => { setText(draft.text); setFiles(draft.files) })
  }
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      send()
    }
  }
  const add = (list?: FileList | null) => { if (list?.length) setFiles(fs => [...fs, ...Array.from(list)]) }
  const hasFiles = (e: DragEvent) => e.dataTransfer.types.includes('Files')

  return (
    <section className={`as-chat${empty ? ' is-empty' : ''}`} aria-label={t('Rozmowa z Asystentem')}
      onDragOver={e => { if (hasFiles(e)) { e.preventDefault(); setDragging(true) } }}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false) }}
      onDrop={e => { if (hasFiles(e)) { e.preventDefault(); setDragging(false); add(e.dataTransfer.files) } }}>
      {empty ? (
        <h2 className="as-hello">{t('W czym pomóc?')}</h2>
      ) : (
        <div className="as-messages" ref={listRef} onScroll={e => {
          const el = e.currentTarget
          setAway(el.scrollHeight - el.scrollTop - el.clientHeight > 160)
        }}>
          {thread?.messages.map(m => (
            <Message key={m.id} message={m} thread={thread} travels={travels} onOpenInbox={onOpenInbox} onError={onError} />
          ))}
          {outgoing && (
            <>
              <UserMessage text={outgoing.text} files={outgoing.files.map(f => f.name)} />
              <div className="as-msg is-assistant"><Thinking /></div>
            </>
          )}
        </div>
      )}

      <div className="as-dock">
        {!empty && away && (
          <button type="button" className="as-to-end" onClick={() => toEnd('smooth')} title={t('Na koniec rozmowy')} aria-label={t('Na koniec rozmowy')}><ArrowDown size={16} /></button>
        )}
        {error && <p className="as-error">{error}</p>}
        <form className="as-composer" onSubmit={e => { e.preventDefault(); send() }}>
          {files.length > 0 && (
            <div className="as-files">
              {files.map((f, i) => (
                <span key={i} className="as-file">
                  <Paperclip size={13} /><span>{f.name}</span>
                  <button type="button" aria-label={t('Usuń plik {name}', { name: f.name })} onClick={() => setFiles(fs => fs.filter((_, j) => j !== i))}><X size={11} /></button>
                </span>
              ))}
            </div>
          )}
          <textarea
            ref={inputRef}
            value={text}
            onChange={e => setText(e.target.value)}
            onKeyDown={onKey}
            onPaste={e => { if (e.clipboardData.files.length) { e.preventDefault(); add(e.clipboardData.files) } }}
            placeholder={t('Zapytaj o podróże albo wklej rezerwację')}
            rows={1}
            aria-label={t('Wiadomość')}
          />
          <div className="as-composer-bar">
            <input ref={fileRef} type="file" multiple hidden onChange={e => { add(e.target.files); e.target.value = '' }} />
            <button type="button" className="as-round" onClick={() => fileRef.current?.click()} title={t('Dołącz pliki')} aria-label={t('Dołącz pliki')}><Plus size={17} /></button>
            <FilterPill label={t('Podróż')} icon="trips" value={travelId || undefined} allLabel={t('dowolna')} neutral className="as-travel-pick"
              options={travels.map(x => ({ value: x.id, label: x.name }))} onChange={onTravel} />
            <button type="submit" className="as-round as-send" disabled={!ready} title={t('Wyślij')} aria-label={t('Wyślij')}>
              {sending || thinking ? <Loader2 size={17} className="spin-icon" /> : <ArrowUp size={17} />}
            </button>
          </div>
        </form>
        {empty ? (
          <div className="as-suggest">
            {SUGGESTIONS.map(({ icon: Icon, title, text: prompt }) => (
              <button key={title} type="button" onClick={() => { setText(prompt); inputRef.current?.focus() }}>
                <Icon size={18} /><span><strong>{title}</strong><small>{prompt}</small></span>
              </button>
            ))}
          </div>
        ) : null}
        <p className="as-note">{t('Każda zmiana czeka w skrzynce, aż ją zatwierdzisz.')}</p>
      </div>
      {dragging && <div className="as-drop"><Paperclip size={26} />{t('Upuść pliki, aby je dołączyć')}</div>}
    </section>
  )
}
