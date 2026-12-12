import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { assistantApi, type AppChange, type AssistantMessage, type AssistantTask, type AssistantThread } from '../../api/assistant'
import { Loader2, Paperclip, Send, Sparkles, Undo2, X } from '../../components/icons/symbols'
import MarkdownText from '../../components/ui/MarkdownText'
import { SECTION_LABELS, type EntitySection } from '../../config/entityFields'
import { queryKeys } from '../../config/queryKeys'
import { t, tn } from '../../i18n'
import type { TravelSummary } from '../../types'
import ChangeDiff from '../changes/ChangeDiff'

const STATUS: Record<string, string> = {
  pending: t('czeka'), applied: t('zatwierdzone'), rejected: t('odrzucone'), replaced: t('zastąpione'),
}
const TASK_LABEL: Record<AssistantTask['kind'], string> = {
  planView: t('Plan podróży'), summary: t('Podsumowanie podróży'), analyzeRecording: t('Analiza nagrania'),
}
const SECTION_NAMES: Record<string, string> = {
  plan: t('Brudnopis planu'), planView: t('Plan'), planViewDay: t('Dzień planu'), planViewItem: t('Punkt planu'),
  planViewBooking: t('Rezerwacja w planie'), planViewTip: t('Wskazówka w planie'), reminder: t('Przypomnienie'),
  reminderSettings: t('Ustawienia przypomnień'), document: t('Dokument'), poolItem: t('Propozycja'),
  libraryItem: t('Zdjęcie z NAS'), recording: t('Nagranie'), recordingNote: t('Notatka nagrania'),
  tripPlan: t('Wygenerowany plan'), instance: t('Ustawienia aplikacji'),
}
const sectionName = (s: string) => SECTION_LABELS[s as EntitySection] ?? SECTION_NAMES[s] ?? s

export const SUGGESTIONS = [
  t('Dodaj lot z załączonego biletu'),
  t('Ile wydałem na noclegi we wszystkich podróżach?'),
  t('Zrób plan podróży dzień po dniu'),
  t('Przeanalizuj ostatnie nagranie'),
]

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
            <small>{task.status === 'queued' ? t('W kolejce…') : task.status === 'running' ? t('Trwa, to może potrwać kilka minut…') : task.note}</small>
          </span>
          {task.status === 'done' && task.kind === 'planView' && task.travelId && (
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

function Message({ message, thread, travels, onOpenInbox, onError }: {
  message: AssistantMessage; thread: AssistantThread; travels: TravelSummary[]
  onOpenInbox: (pool: string) => void; onError: (e: unknown) => void
}) {
  if (message.role === 'user') {
    return (
      <div className="as-msg is-user">
        <div className="as-bubble">
          {message.text && <p>{message.text}</p>}
          {!!message.files?.length && (
            <div className="as-files">{message.files.map((f, i) => <span key={i} className="as-file"><Paperclip size={12} />{f}</span>)}</div>
          )}
        </div>
      </div>
    )
  }
  const travel = travels.find(x => x.id === message.travelId)
  return (
    <div className="as-msg is-assistant">
      <span className="as-avatar" aria-hidden="true"><Sparkles size={20} /></span>
      <div className="as-answer">
        {message.status === 'thinking' ? (
          <p className="as-thinking"><Loader2 size={15} className="spin-icon" />{t('Asystent czyta dane i pisze odpowiedź…')}</p>
        ) : message.status === 'error' ? (
          <p className="as-error">{message.error || t('Nie udało się odpowiedzieć.')}</p>
        ) : (
          <>
            {travel && <Link className="as-travel" to={`/travel/${travel.id}`}>{travel.name}</Link>}
            <MarkdownText text={message.text || t('Gotowe.')} className="as-text" />
            {!!message.warnings?.length && <ul className="as-warnings">{message.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>}
            <Proposals message={message} thread={thread} onOpenInbox={onOpenInbox} />
            <AppChanges message={message} thread={thread} onError={onError} />
            <Tasks message={message} thread={thread} onOpenInbox={onOpenInbox} onError={onError} />
          </>
        )}
      </div>
    </div>
  )
}

export default function Chat({ thread, travels, travelId, onTravel, onSend, sending, error, onError, onOpenInbox, initialText }: {
  thread?: AssistantThread
  travels: TravelSummary[]
  travelId: string
  onTravel: (id: string) => void
  onSend: (text: string, files: File[]) => void
  sending: boolean
  error: string | null
  onError: (e: unknown) => void
  onOpenInbox: (pool: string) => void
  initialText?: string
}) {
  const [text, setText] = useState(initialText ?? '')
  const [files, setFiles] = useState<File[]>([])
  const fileRef = useRef<HTMLInputElement>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const count = thread?.messages.length ?? 0
  const thinking = thread?.messages.some(m => m.status === 'thinking') ?? false

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }) }, [count, thinking, thread?.id])
  useEffect(() => { if (initialText) setText(initialText) }, [initialText])

  const send = () => {
    if (sending || thinking || (!text.trim() && !files.length)) return
    onSend(text.trim(), files)
    setText('')
    setFiles([])
  }
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      send()
    }
  }

  return (
    <section className="as-chat" aria-label={t('Rozmowa z Asystentem')}>
      <div className="as-messages">
        {!count && (
          <div className="as-welcome">
            <Sparkles size={44} />
            <h2>{t('W czym pomóc?')}</h2>
            <p>{t('Wklej rezerwację, wrzuć bilet albo zdjęcie paragonu, poproś o zmianę albo zapytaj o swoje podróże. Każda zmiana czeka w skrzynce, aż ją zatwierdzisz.')}</p>
            <div className="as-suggest">
              {SUGGESTIONS.map(s => <button key={s} type="button" className="as-chip" onClick={() => setText(s)}>{s}</button>)}
            </div>
          </div>
        )}
        {thread?.messages.map(m => (
          <Message key={m.id} message={m} thread={thread} travels={travels} onOpenInbox={onOpenInbox} onError={onError} />
        ))}
        <div ref={endRef} />
      </div>

      <form className="as-composer" onSubmit={e => { e.preventDefault(); send() }}>
        {error && <p className="as-error">{error}</p>}
        {files.length > 0 && (
          <div className="as-files">
            {files.map((f, i) => (
              <span key={i} className="as-file">
                <Paperclip size={12} />{f.name}
                <button type="button" aria-label={t('Usuń plik {name}', { name: f.name })} onClick={() => setFiles(fs => fs.filter((_, j) => j !== i))}><X size={12} /></button>
              </span>
            ))}
          </div>
        )}
        <textarea
          value={text}
          onChange={e => setText(e.target.value)}
          onKeyDown={onKey}
          onPaste={e => {
            const pasted = Array.from(e.clipboardData.files)
            if (pasted.length) { e.preventDefault(); setFiles(fs => [...fs, ...pasted]) }
          }}
          placeholder={t('Napisz do Asystenta… (Enter wysyła, Shift+Enter nowa linia)')}
          rows={3}
          aria-label={t('Wiadomość')}
        />
        <div className="as-composer-bar">
          <input ref={fileRef} type="file" multiple hidden onChange={e => { setFiles(fs => [...fs, ...Array.from(e.target.files ?? [])]); e.target.value = '' }} />
          <button type="button" className="icon-btn" onClick={() => fileRef.current?.click()} title={t('Dołącz pliki')} aria-label={t('Dołącz pliki')}><Paperclip size={18} /></button>
          <select className="field-select as-travel-pick" value={travelId} onChange={e => onTravel(e.target.value)} aria-label={t('Podróż')}>
            <option value="">{t('Podróż: Asystent wybierze sam')}</option>
            {travels.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
          <button type="submit" className="btn-primary as-send" disabled={sending || thinking || (!text.trim() && !files.length)}>
            {sending ? <Loader2 size={16} className="spin-icon" /> : <Send size={16} />}{t('Wyślij')}
          </button>
        </div>
      </form>
    </section>
  )
}

