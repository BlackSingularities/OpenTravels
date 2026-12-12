import { useModule } from '../../hooks/useInstance'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Undo2, Redo2, Bold, Italic, Strikethrough, Link2, List, ListOrdered, ListChecks, RemoveFormatting, Type, Lightbulb, CalendarDays,
  Table2, ListTodo, Map as MapIcon, Minus, ClipboardPaste, Sparkles, Save, ArrowUp, ArrowDown, CopyPlus, Trash2, Plus, Pencil, Check,
  CloudOff, LoaderCircle, ImagePlus,
} from 'lucide-react'
import { travelsApi } from '../../api/travels'
import { editorApi } from '../../api/editor'
import { queryKeys } from '../../config/queryKeys'
import type { PlanBlock, PlanBlockType, PlanDayRow, Travel } from '../../types'
import MarkdownText from '../../components/ui/MarkdownText'
import PlanPasteDialog, { type PastePayload } from '../../components/travel/plan/PlanPasteDialog'
import { confirm } from '../../components/ui/confirm'
import RichText from './RichText'
import { CalloutBlock, ChecklistBlock, DaysBlock, SheetBlock } from './blocks/SimpleBlocks'
import MapBlock from './blocks/MapBlock'
import { ImageBlock, uploadPlanImages } from './blocks/ImageBlock'
import AiBlockDialog, { type AiKind } from './AiBlockDialog'
import { BLOCK_LABEL, blockId, newBlock, outline, planToBlocks } from './planModel'
import { clearSlash, currentStyle, format, onActiveEditorChange, splitAtSlash, toggleTaskList } from './ribbonTarget'
import '../../styles/pages/travel-plan.css'
import { locale, t } from '../../i18n'

const ICON: Record<PlanBlockType, typeof Type> = {
  text: Type, callout: Lightbulb, days: CalendarDays, sheet: Table2, checklist: ListTodo, map: MapIcon, divider: Minus, image: ImagePlus,
}
const INSERTABLE: PlanBlockType[] = ['text', 'image', 'map', 'days', 'checklist', 'sheet', 'callout', 'divider']

type SaveState = 'saved' | 'dirty' | 'saving' | 'error'

const fmtRange = (trip: Travel) => {
  if (!trip.startDate) return t('Termin do ustalenia')
  const f = (s: string) => new Date(`${s.slice(0, 10)}T12:00:00Z`).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
  return trip.endDate && trip.endDate !== trip.startDate ? `${f(trip.startDate)} – ${f(trip.endDate)}` : f(trip.startDate)
}

export default function PlanDocument({ travelId, editable = false }: { travelId: string; editable?: boolean }) {
  const qc = useQueryClient()
  const hasAi = useModule('ai')
  const { data: travel, isLoading, isError } = useQuery<Travel>({ queryKey: queryKeys.travels.detail(travelId), queryFn: () => travelsApi.get(travelId) })

  const [blocks, setBlocks] = useState<PlanBlock[]>([])
  const [loaded, setLoaded] = useState(false)
  const [state, setState] = useState<SaveState>('saved')
  const [savedAt, setSavedAt] = useState<Date | null>(null)
  const [restored, setRestored] = useState(false)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [paste, setPaste] = useState<{ payload?: PastePayload; after?: string | null; replace?: string } | null>(null)
  const [ai, setAi] = useState<{ kind: AiKind; after?: string | null } | null>(null)
  const [slash, setSlash] = useState<{ rect: DOMRect; blockId: string } | null>(null)
  const history = useRef<{ past: PlanBlock[][]; future: PlanBlock[][]; lastPush: number }>({ past: [], future: [], lastPush: 0 })
  const draftKey = `travel-plan-draft-v2:${travelId}`
  const people = Math.max(1, travel?.participants?.length ?? 1)

  useEffect(() => {
    if (!travel || loaded) return
    let draft: PlanBlock[] | null = null
    if (editable) { try { const raw = sessionStorage.getItem(draftKey); if (raw) draft = JSON.parse(raw) } catch { /* storage unavailable */ } }
    setBlocks(draft ?? planToBlocks(travel.plan))
    if (draft) { setState('dirty'); setRestored(true) }
    setLoaded(true)
  }, [travel, loaded, editable, draftKey])

  /* ── changes + history ── */
  const update = useCallback((next: PlanBlock[] | ((prev: PlanBlock[]) => PlanBlock[])) => {
    setBlocks(prev => {
      const value = typeof next === 'function' ? next(prev) : next
      const h = history.current; const now = Date.now()
      if (now - h.lastPush > 700) { h.past.push(prev); if (h.past.length > 80) h.past.shift(); h.lastPush = now }
      h.future = []
      try { sessionStorage.setItem(draftKey, JSON.stringify(value)) } catch { /* autosave still runs */ }
      return value
    })
    setState('dirty')
  }, [draftKey])
  const undo = () => { const h = history.current; const prev = h.past.pop(); if (!prev) return; setBlocks(cur => { h.future.push(cur); return prev }); h.lastPush = 0; setState('dirty') }
  const redo = () => { const h = history.current; const next = h.future.pop(); if (!next) return; setBlocks(cur => { h.past.push(cur); return next }); h.lastPush = 0; setState('dirty') }

  const setBlock = useCallback((id: string, b: PlanBlock) => update(prev => prev.map(x => x.id === id ? b : x)), [update])
  const insertAfter = (after: string | null | undefined, ...items: PlanBlock[]) => {
    update(prev => {
      const i = after ? prev.findIndex(b => b.id === after) : -1
      const at = i < 0 ? prev.length : i + 1
      return [...prev.slice(0, at), ...items, ...prev.slice(at)]
    })
    setActiveId(items[items.length - 1]?.id ?? null)
    requestAnimationFrame(() => document.getElementById(`block-${items[0]?.id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }))
  }
  const insert = (type: PlanBlockType, after: string | null | undefined = activeId) => {
    insertAfter(after, newBlock(type, people))
  }
  const move = (id: string, d: -1 | 1) => update(prev => {
    const i = prev.findIndex(b => b.id === id); const j = i + d
    if (i < 0 || j < 0 || j >= prev.length) return prev
    const next = [...prev];[next[i], next[j]] = [next[j], next[i]]; return next
  })
  const duplicate = (id: string) => {
    const b = blocks.find(x => x.id === id); if (!b) return
    const copy = { ...JSON.parse(JSON.stringify(b)), id: blockId() } as PlanBlock
    if (copy.type === 'sheet') copy.sheet = { ...copy.sheet, id: blockId(), title: t('{title} (kopia)', { title: copy.sheet.title }) }
    insertAfter(id, copy)
  }
  const remove = async (id: string) => {
    const b = blocks.find(x => x.id === id); if (!b) return
    const empty = (b.type === 'text' && !b.md.trim()) || b.type === 'divider'
    if (!empty && !await confirm(t('Karta zniknie z planu. Możesz to cofnąć (Ctrl+Z), dopóki nie opuścisz strony.'), { title: t('Usunąć „{b}”?', { b: titleOf(b) }), confirmLabel: t('Usuń'), danger: true })) return
    update(prev => prev.filter(x => x.id !== id))
  }

  /* ── saving: autosave after a pause, Ctrl+S now ── */
  const blocksRef = useRef(blocks); blocksRef.current = blocks
  const save = useCallback(async () => {
    const snapshot = blocksRef.current
    setState('saving')
    try {
      await editorApi.updatePlan(travelId, { blocks: snapshot })
      try { sessionStorage.removeItem(draftKey) } catch { /* ignore */ }
      qc.setQueryData<Travel>(queryKeys.travels.detail(travelId), old => old ? { ...old, plan: { version: 2, blocks: snapshot, days: [], notes: '' } } : old)
      setSavedAt(new Date()); setRestored(false)
      setState(blocksRef.current === snapshot ? 'saved' : 'dirty')
      qc.invalidateQueries({ queryKey: queryKeys.travels.detail(travelId) })
    } catch { setState('error') }
  }, [travelId, draftKey, qc])
  useEffect(() => {
    if (!editable || state !== 'dirty') return
    const timer = window.setTimeout(save, 1600)
    return () => window.clearTimeout(timer)
  }, [blocks, state, editable, save])
  useEffect(() => {
    if (!editable || state === 'saved') return
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [state, editable])

  /* ── keyboard + clipboard on the whole document ── */
  useEffect(() => {
    if (!editable) return
    const inField = (entry: EventTarget | null) => entry instanceof HTMLElement && !!entry.closest('input, textarea, select, [contenteditable="true"]')
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey
      if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); save() }
      else if (mod && !inField(e.target) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo() }
      else if (mod && !inField(e.target) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo() }
    }
    const onPaste = (e: ClipboardEvent) => {
      if (inField(e.target) || (e.target as HTMLElement | null)?.closest?.('[role="dialog"]')) return
      const images = [...(e.clipboardData?.files ?? [])].filter(f => f.type.startsWith('image/'))
      if (images.length) {
        e.preventDefault()
        uploadPlanImages(travelId, images).then(imgs => insertAfter(activeId, { id: blockId(), type: 'image', title: t('Wycinki'), images: imgs, md: '', layout: 'grid' })).catch(() => setState('error'))
        return
      }
      const html = e.clipboardData?.getData('text/html') ?? ''
      const text = e.clipboardData?.getData('text/plain') ?? ''
      if (!html.includes('<table') && text.trim().split('\n').length < 2) return
      e.preventDefault(); setPaste({ payload: { html, text }, after: activeId })
    }
    document.addEventListener('keydown', onKey); document.addEventListener('paste', onPaste)
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('paste', onPaste) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editable, save, activeId])

  const toDays = (rows: PlanDayRow[], after?: string | null) => {
    const existing = blocks.find(b => b.type === 'days') as Extract<PlanBlock, { type: 'days' }> | undefined
    if (existing) {
      setBlock(existing.id, { ...existing, rows: [...existing.rows, ...rows].sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || a.time.localeCompare(b.time)) })
      requestAnimationFrame(() => document.getElementById(`block-${existing.id}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }))
    } else insertAfter(after, { id: blockId(), type: 'days', title: t('Rozpiska dni'), rows })
  }

  /* ── slash menu: split the text block at the "/" line ── */
  const pickFromSlash = (choice: PlanBlockType | 'paste' | `ai-${AiKind}`) => {
    if (!slash) return
    const parts = splitAtSlash()
    const id = slash.blockId
    setSlash(null)
    const before = parts?.before ?? ''; const after = parts?.after ?? ''
    const created = choice === 'paste' || choice.startsWith('ai-') ? null : newBlock(choice as PlanBlockType, people)
    const pieces: PlanBlock[] = []
    pieces.push({ id, type: 'text', md: before })
    if (created) pieces.push(created)
    if (after.trim()) pieces.push({ id: blockId(), type: 'text', md: after })
    update(prev => { const i = prev.findIndex(b => b.id === id); return i < 0 ? prev : [...prev.slice(0, i), ...pieces, ...prev.slice(i + 1)] })
    if (choice === 'paste') setPaste({ after: id })
    else if (choice.startsWith('ai-')) setAi({ kind: choice.slice(3) as AiKind, after: id })
    else if (created) setActiveId(created.id)
  }

  const items = useMemo(() => outline(blocks), [blocks])

  if (isLoading || (travel && !loaded)) return <div className="plan-doc-loading" aria-busy="true"><span className="plan-spin" />{t('Wczytywanie planu…')}</div>
  if (isError || !travel) return <p role="alert" className="plan-inline-error">{t('Nie udało się wczytać planu. Odśwież stronę i spróbuj ponownie.')}</p>
  const fallbackYear = travel.startDate ? +travel.startDate.slice(0, 4) : undefined

  const renderBody = (b: PlanBlock): ReactNode => {
    const on = (nb: PlanBlock) => setBlock(b.id, nb)
    switch (b.type) {
      case 'text': return editable
        ? <RichText value={b.md} onChange={md => on({ ...b, md })} label={t('Tekst planu')} onSlash={rect => setSlash({ rect, blockId: b.id })}
            onStructuredPaste={payload => { setPaste({ payload, after: b.id }); return true }} />
        : <MarkdownText text={b.md} className="plan-md plan-prose" />
      case 'callout': return <CalloutBlock block={b} editable={editable} onChange={on} />
      case 'image': return <ImageBlock block={b} editable={editable} onChange={on} travelId={travelId} />
      case 'checklist': return <ChecklistBlock block={b} editable={editable} onChange={on} />
      case 'days': return <DaysBlock block={b} editable={editable} onChange={on} range={{ start: travel.startDate, end: travel.endDate }} />
      case 'map': return <MapBlock block={b} editable={editable} onChange={on} />
      case 'sheet': return <SheetBlock block={b} editable={editable} onChange={on} fallbackYear={fallbackYear}
        onReplace={() => setPaste({ replace: b.id })} onToDays={rows => toDays(rows, b.id)} />
      case 'divider': return <hr className="plan-divider" />
    }
  }

  const hasContent = (b: PlanBlock) => {
    switch (b.type) {
      case 'text': case 'callout': return !!b.md.trim()
      case 'checklist': return b.items.some(i => i.text.trim())
      case 'days': return b.rows.length > 0
      case 'map': return b.places.length > 0
      case 'image': return b.images.length > 0 || !!b.md?.trim()
      default: return true
    }
  }
  const visible = editable ? blocks : blocks.filter(hasContent)

  return <section className={`travel-plan plan-doc${editable ? ' is-editing' : ''}`} aria-label={t('Plan podróży')}>
    {editable && <Ribbon state={state} savedAt={savedAt} onSave={save} onUndo={undo} onRedo={redo}
      canUndo={history.current.past.length > 0} canRedo={history.current.future.length > 0}
      onInsert={entry => insert(entry)} onPaste={() => setPaste({ after: activeId })} onAi={hasAi ? k => setAi({ kind: k, after: activeId }) : undefined} />}

    <div className="plan-doc-layout">
      <article className="plan-page">
        <header className="plan-page-head">
          <h1>{travel.name}</h1>
          <p>{fmtRange(travel)}{travel.participants?.length ? `, ${travel.participants.length} ${travel.participants.length === 1 ? 'osoba' : travel.participants.length < 5 ? 'osoby' : t('osób')}` : ''}</p>
          {!editable && <Link className="btn-secondary plan-edit-link" to={`/travel/${travelId}/edit?tab=plan`}><Pencil size={14} />{t('Edytuj w edytorze')}</Link>}
        </header>
        {restored && <p className="plan-restored" role="status">{t('Przywrócono niezapisane zmiany z tej karty przeglądarki. Zapiszą się same za chwilę.')}</p>}

        {visible.length === 0 && (editable
          ? <Starter onPick={kinds => { const made = kinds.map(k => newBlock(k, people)); update(made); setActiveId(made[0].id) }}
              onAi={hasAi ? k => setAi({ kind: k, after: null }) : undefined} onPaste={() => setPaste({ after: null })} />
          : <div className="plan-empty-read"><MapIcon size={26} /><h2>{t('Plan jest jeszcze pusty')}</h2><p>{t('Zapisz tu trasę, rozpiskę dni i listę rzeczy do załatwienia przed wyjazdem.')}</p>
            <Link className="btn-primary" to={`/travel/${travelId}/edit?tab=plan`}><Pencil size={14} />{t('Zacznij planować')}</Link></div>)}

        {visible.map((b, i) => <div key={b.id}>
          {editable && <Inserter onInsert={entry => insert(entry, i === 0 ? null : visible[i - 1].id)} first={i === 0} onBefore={i === 0 ? entry => update(prev => [newBlock(entry, people), ...prev]) : undefined} />}
          <BlockShell block={b} editable={editable} active={activeId === b.id} onFocus={() => setActiveId(b.id)}
            onTitle={title => setBlock(b.id, b.type === 'sheet' ? { ...b, sheet: { ...b.sheet, title } } : { ...b, title })}
            onMove={d => move(b.id, d)} onDuplicate={() => duplicate(b.id)} onRemove={() => remove(b.id)}
            first={i === 0} last={i === visible.length - 1}>
            {renderBody(b)}
          </BlockShell>
        </div>)}
        {editable && visible.length > 0 && <Inserter onInsert={entry => insert(entry, visible[visible.length - 1].id)} last />}
      </article>

      {items.length > 2 && <nav className="plan-outline" aria-label={t('Spis treści planu')}>
        <h2>{t('W tym planie')}</h2>
        <ol>{items.map((it, i) => {
          const Icon = ICON[it.type]
          return <li key={`${it.id}-${i}`} className={`is-l${it.level}${it.type !== 'text' && it.type !== 'callout' ? ' is-card' : ''}`}>
            <button type="button" onClick={() => document.getElementById(`block-${it.id}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' })}>
              {it.type !== 'text' && it.type !== 'callout' && <Icon size={13} />}<span>{it.label}</span>
            </button></li>
        })}</ol>
      </nav>}
    </div>

    {slash && createPortal(<SlashMenu rect={slash.rect} onPick={pickFromSlash} onClose={() => { clearSlash(); setSlash(null) }} />, document.body)}
    {paste && <PlanPasteDialog initial={paste.payload} replacing={paste.replace ? (blocks.find(b => b.id === paste.replace) as Extract<PlanBlock, { type: 'sheet' }> | undefined)?.sheet : undefined}
      fallbackYear={fallbackYear} onClose={() => setPaste(null)}
      onSubmit={(sheet, days) => {
        if (paste.replace) { const b = blocks.find(x => x.id === paste.replace); if (b?.type === 'sheet') setBlock(b.id, { ...b, sheet }) }
        else insertAfter(paste.after, { id: blockId(), type: 'sheet', sheet })
        if (days.length) toDays(days, paste.after)
        setPaste(null)
      }} />}
    {ai && <AiBlockDialog kind={ai.kind} travelId={travelId} blocks={blocks} onClose={() => setAi(null)} onResult={b => { insertAfter(ai.after, b); setAi(null) }} />}
  </section>
}

const titleOf = (b: PlanBlock) => (b.type === 'sheet' ? b.sheet.title : b.title) || BLOCK_LABEL[b.type]

/* ── block chrome ─────────────────────────────────────────────────────── */

function BlockShell({ block, editable, active, first, last, children, onFocus, onTitle, onMove, onDuplicate, onRemove }: {
  block: PlanBlock; editable: boolean; active: boolean; first: boolean; last: boolean; children: ReactNode
  onFocus: () => void; onTitle: (entry: string) => void; onMove: (d: -1 | 1) => void; onDuplicate: () => void; onRemove: () => void
}) {
  const isCard = block.type !== 'text' && block.type !== 'divider'
  const Icon = ICON[block.type]
  const tools = editable && <div className="plan-block-tools" role="toolbar" aria-label={t('Karta: {block}', { block: titleOf(block) })}>
    <button type="button" className="plan-tb-btn" title={t('Wyżej')} aria-label={t('Przesuń wyżej')} disabled={first} onClick={() => onMove(-1)}><ArrowUp size={14} /></button>
    <button type="button" className="plan-tb-btn" title={t('Niżej')} aria-label={t('Przesuń niżej')} disabled={last} onClick={() => onMove(1)}><ArrowDown size={14} /></button>
    <button type="button" className="plan-tb-btn" title={t('Duplikuj')} aria-label={t('Duplikuj')} onClick={onDuplicate}><CopyPlus size={14} /></button>
    <button type="button" className="plan-tb-btn is-danger" title={t('Usuń')} aria-label={t('Usuń')} onClick={onRemove}><Trash2 size={14} /></button>
  </div>
  return <div id={`block-${block.id}`} className={`pd-block is-${block.type}${isCard ? ' is-card' : ''}${active ? ' is-active' : ''}`} onFocusCapture={onFocus} onMouseDown={onFocus}>
    {isCard ? <>
      <header className="plan-card-head">
        <span className="plan-card-type"><Icon size={15} />{BLOCK_LABEL[block.type]}</span>
        {block.type !== 'callout' && (editable
          ? <input className="plan-card-title" value={block.type === 'sheet' ? block.sheet.title : block.title ?? ''} placeholder={BLOCK_LABEL[block.type]} onChange={e => onTitle(e.target.value)} aria-label={t('Tytuł karty')} />
          : <h2 className="plan-card-title">{titleOf(block)}</h2>)}
        {tools}
      </header>
      <div className="plan-card-body">{children}</div>
    </> : <>{tools}{children}</>}
  </div>
}

function Inserter({ onInsert, onBefore, first, last }: { onInsert: (entry: PlanBlockType) => void; onBefore?: (entry: PlanBlockType) => void; first?: boolean; last?: boolean }) {
  const [open, setOpen] = useState(false)
  const pick = (entry: PlanBlockType) => { (onBefore ?? onInsert)(entry); setOpen(false) }
  return <div className={`plan-inserter${open ? ' is-open' : ''}${last ? ' is-last' : ''}${first ? ' is-first' : ''}`}>
    <button type="button" className="plan-inserter-btn" aria-expanded={open} onClick={() => setOpen(o => !o)} title={t('Wstaw tutaj')}><Plus size={14} />{last && <span>{t('Dodaj na końcu')}</span>}</button>
    {open && <div className="plan-inserter-menu" onMouseLeave={() => setOpen(false)}>
      {INSERTABLE.map(entry => { const Icon = ICON[entry]; return <button key={entry} type="button" onClick={() => pick(entry)}><Icon size={14} />{BLOCK_LABEL[entry]}</button> })}
    </div>}
  </div>
}

function SlashMenu({ rect, onPick, onClose }: { rect: DOMRect; onPick: (c: PlanBlockType | 'paste' | `ai-${AiKind}`) => void; onClose: () => void }) {
  const options: Array<{ id: PlanBlockType | 'paste' | `ai-${AiKind}`; label: string; hint: string; icon: typeof Type }> = [
    { id: 'image', label: t('Obrazy i wycinki'), hint: t('zrzuty map, rozkłady, bilety'), icon: ImagePlus },
    { id: 'map', label: t('Mapka wyjazdu'), hint: t('miejsca i przejazdy z cenami'), icon: MapIcon },
    { id: 'days', label: t('Rozpiska dni'), hint: t('plan dzień po dniu'), icon: CalendarDays },
    { id: 'checklist', label: t('Lista przygotowań'), hint: t('do odhaczenia przed wyjazdem'), icon: ListTodo },
    { id: 'sheet', label: t('Tabela'), hint: t('pusta tabela do wypełnienia'), icon: Table2 },
    { id: 'callout', label: t('Ramka'), hint: t('wskazówka albo ostrzeżenie'), icon: Lightbulb },
    { id: 'divider', label: t('Separator'), hint: t('linia oddzielająca'), icon: Minus },
    { id: 'paste', label: t('Wklej plan z arkusza'), hint: t('Excel, Google Sheets, terminarz'), icon: ClipboardPaste },
    { id: 'ai-map', label: t('Mapka z opisu (AI)'), hint: t('z tekstu powstaje trasa'), icon: Sparkles },
    { id: 'ai-days', label: t('Rozpiska z tekstu (AI)'), hint: t('porządkuje notatki po dniach'), icon: Sparkles },
  ]
  const [i, setI] = useState(0)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose() }
      else if (e.key === 'ArrowDown') { e.preventDefault(); setI(v => (v + 1) % options.length) }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setI(v => (v - 1 + options.length) % options.length) }
      else if (e.key === 'Enter') { e.preventDefault(); onPick(options[i].id) }
      else if (e.key === 'Backspace' || e.key.length === 1) onClose()
    }
    const onDown = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest('.plan-slash')) onClose() }
    document.addEventListener('keydown', onKey, true); document.addEventListener('mousedown', onDown)
    return () => { document.removeEventListener('keydown', onKey, true); document.removeEventListener('mousedown', onDown) }
  })
  const top = Math.min(rect.bottom + 6, window.innerHeight - 380)
  return <div className="plan-slash" role="listbox" aria-label={t('Wstaw kartę')} style={{ top, left: Math.min(rect.left, window.innerWidth - 300) }}>
    {options.map((o, k) => <button key={o.id} type="button" role="option" aria-selected={k === i} className={k === i ? 'is-on' : ''} onMouseEnter={() => setI(k)} onMouseDown={e => e.preventDefault()} onClick={() => onPick(o.id)}>
      <o.icon size={16} /><span><b>{o.label}</b><small>{o.hint}</small></span>
    </button>)}
  </div>
}

function Starter({ onPick, onAi, onPaste }: { onPick: (k: PlanBlockType[]) => void; onAi?: (k: AiKind) => void; onPaste: () => void }) {
  return <div className="plan-starter">
    <h2>{t('Od czego zaczynamy?')}</h2>
    <div className="plan-starter-grid">
      <button type="button" onClick={() => onPick(['text', 'map', 'days', 'checklist'])}><MapIcon size={20} /><b>{t('Pełny plan wyjazdu')}</b><span>{t('Wstęp, mapka trasy, rozpiska dni i lista przygotowań — do wypełnienia.')}</span></button>
      {onAi && <>
        <button type="button" onClick={() => onAi('map')}><Sparkles size={20} /><b>{t('Mapka z opisu')}</b><span>{t('Opisz trasę i przejazdy, a mapka z cenami powstanie sama.')}</span></button>
        <button type="button" onClick={() => onAi('days')}><Sparkles size={20} /><b>{t('Rozpiska z notatek')}</b><span>{t('Wklej luźny tekst lub maila — zostanie ułożony po dniach.')}</span></button>
      </>}
      <button type="button" onClick={onPaste}><ClipboardPaste size={20} /><b>{t('Wklej z arkusza')}</b><span>{t('Plan z Excela lub Google Sheets razem z kolorami.')}</span></button>
      <button type="button" onClick={() => onPick(['text'])}><Type size={20} /><b>{t('Pusta strona')}</b><span>{t('Pisz jak w edytorze tekstu; „/” wstawia kartę.')}</span></button>
    </div>
  </div>
}

/* ── ribbon ───────────────────────────────────────────────────────────── */

function Ribbon({ state, savedAt, onSave, onUndo, onRedo, canUndo, canRedo, onInsert, onPaste, onAi }: {
  state: SaveState; savedAt: Date | null; onSave: () => void; onUndo: () => void; onRedo: () => void; canUndo: boolean; canRedo: boolean
  onInsert: (entry: PlanBlockType) => void; onPaste: () => void; onAi?: (k: AiKind) => void
}) {
  const [style, setStyle] = useState<ReturnType<typeof currentStyle>>(null)
  useEffect(() => {
    const sync = () => setStyle(currentStyle())
    document.addEventListener('selectionchange', sync)
    const off = onActiveEditorChange(sync)
    return () => { document.removeEventListener('selectionchange', sync); off() }
  }, [])
  const noText = style === null
  const b = (title: string, icon: ReactNode, onClick: () => void, opts: { disabled?: boolean; label?: string } = {}) =>
    <button type="button" className={`plan-rb${opts.label ? ` ${t('has-label')}` : ''}`} title={title} aria-label={title} disabled={opts.disabled} onMouseDown={e => e.preventDefault()} onClick={onClick}>{icon}{opts.label && <span>{opts.label}</span>}</button>
  const status = { saved: savedAt ? t('Zapisano {x}', { x: savedAt.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }) }) : t('Wszystko zapisane'), dirty: t('Niezapisane zmiany'), saving: t('Zapisywanie…'), error: t('Nie udało się zapisać') }[state]
  return <div className="plan-ribbon" role="toolbar" aria-label={t('Narzędzia planu')}>
    <div className="plan-rb-group" aria-label={t('Historia')}>
      {b(t('Cofnij (Ctrl+Z)'), <Undo2 size={16} />, onUndo, { disabled: !canUndo })}
      {b(t('Ponów (Ctrl+Y)'), <Redo2 size={16} />, onRedo, { disabled: !canRedo })}
    </div>
    <div className="plan-rb-group" aria-label={t('Tekst')}>
      <select className="plan-rb-style" value={style ?? 'p'} disabled={noText} aria-label={t('Styl akapitu')} title={noText ? t('Kliknij w tekst, aby go sformatować') : t('Styl akapitu')}
        onChange={e => { format('formatBlock', e.target.value); setStyle(currentStyle()) }}>
        <option value="p">{t('Tekst')}</option><option value="h2">{t('Nagłówek')}</option><option value="h3">{t('Podtytuł')}</option><option value="blockquote">{t('Cytat')}</option>
      </select>
      {b(t('Pogrubienie (Ctrl+B)'), <Bold size={16} />, () => format('bold'), { disabled: noText })}
      {b(t('Kursywa (Ctrl+I)'), <Italic size={16} />, () => format('italic'), { disabled: noText })}
      {b(t('Przekreślenie'), <Strikethrough size={16} />, () => format('strikeThrough'), { disabled: noText })}
      {b(t('Link (Ctrl+K)'), <Link2 size={16} />, () => { const url = window.prompt(t('Adres linku'), 'https://'); if (url && /^https?:\/\//i.test(url)) format('createLink', url) }, { disabled: noText })}
      {b(t('Lista punktowana'), <List size={16} />, () => format('insertUnorderedList'), { disabled: noText })}
      {b(t('Lista numerowana'), <ListOrdered size={16} />, () => format('insertOrderedList'), { disabled: noText })}
      {b(t('Lista zadań'), <ListChecks size={16} />, toggleTaskList, { disabled: noText })}
      {b(t('Wyczyść formatowanie'), <RemoveFormatting size={16} />, () => { format('removeFormat'); format('formatBlock', 'p') }, { disabled: noText })}
    </div>
    <div className="plan-rb-group" aria-label={t('Wstaw')}>
      {b(t('Wstaw obrazy i wycinki (albo wklej obraz Ctrl+V)'), <ImagePlus size={16} />, () => onInsert('image'), { label: t('Obrazy') })}
      {b(t('Wstaw mapkę wyjazdu'), <MapIcon size={16} />, () => onInsert('map'), { label: t('Mapka') })}
      {b(t('Wstaw rozpiskę dni'), <CalendarDays size={16} />, () => onInsert('days'), { label: t('Dni') })}
      {b(t('Wstaw listę przygotowań'), <ListTodo size={16} />, () => onInsert('checklist'), { label: t('Lista') })}
      {b(t('Wstaw tabelę'), <Table2 size={16} />, () => onInsert('sheet'), { label: t('Tabela') })}
      {b(t('Wstaw ramkę'), <Lightbulb size={16} />, () => onInsert('callout'))}
      {b(t('Wstaw akapit tekstu'), <Type size={16} />, () => onInsert('text'))}
      {b(t('Wstaw separator'), <Minus size={16} />, () => onInsert('divider'))}
      {b(t('Wklej plan z arkusza (albo Ctrl+V poza tekstem)'), <ClipboardPaste size={16} />, onPaste, { label: t('Wklej') })}
    </div>
    <div className="plan-rb-group is-ai" aria-label="AI">
      {onAi && b(t('Mapka wyjazdu z opisu (AI)'), <Sparkles size={16} />, () => onAi('map'), { label: t('Mapka z AI') })}
      {onAi && b(t('Rozpiska dni z tekstu (AI)'), <Sparkles size={16} />, () => onAi('days'), { label: t('Dni z AI') })}
    </div>
    <div className={`plan-rb-status is-${state}`} role="status">
      {state === 'saving' ? <LoaderCircle size={14} className="plan-spin-icon" /> : state === 'error' ? <CloudOff size={14} /> : state === 'saved' ? <Check size={14} /> : null}
      <span>{status}</span>
      <button type="button" className="btn-primary plan-rb-save" onClick={onSave} disabled={state === 'saving' || state === 'saved'}><Save size={14} />{state === 'error' ? t('Spróbuj ponownie') : t('Zapisz')}</button>
    </div>
  </div>
}
