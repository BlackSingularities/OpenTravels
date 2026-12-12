import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  AArrowDown, AArrowUp, ClipboardPaste, Table2, FileText, Search, Maximize, Minimize, Copy, Download, Pencil, Trash2, CopyPlus,
  ArrowLeftRight, Merge, Palette, WrapText, Rows3, Columns3, CalendarPlus, ChevronLeft, ChevronRight, Plus, X, Replace,
  Bold, Italic, Underline, Strikethrough, AlignLeft, AlignCenter, AlignRight, PaintBucket, Baseline, Link2, RemoveFormatting, ChevronDown, Check,
} from '../../icons/symbols'
import MarkdownText from '../../ui/MarkdownText'
import { MdToolbar } from './MarkdownField'
import { mdShortcut } from './mdEdit'
import type { PlanCell, PlanSheet, PlanSheetView, TravelPlan } from '../../../types'
import PlanPasteDialog, { type PastePayload } from './PlanPasteDialog'
import PlanTextView, { highlight, linkify } from './PlanTextView'
import { daysFromTable, daysFromText, detectDateOrder, gridToCsv, gridToTsv, planId, readableInk, toIsoDate, transposeGrid } from './planImport'
import { confirm } from '../../ui/confirm'
import { t, tn } from '../../../i18n'

interface Props {
  sheets: PlanSheet[]
  editable: boolean
  fallbackYear?: number
  pendingPaste?: PastePayload | null
  onPendingPasteHandled?: () => void
  onChange: (sheets: PlanSheet[], days?: TravelPlan['days']) => void
}

const colName = (c: number) => { let s = ''; c++; while (c > 0) { const m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = Math.floor((c - 1) / 26) } return s }

export default function PlanSheets({ sheets, editable, fallbackYear, pendingPaste, onPendingPasteHandled, onChange }: Props) {
  const [activeId, setActiveId] = useState(sheets[0]?.id ?? '')
  const [dialog, setDialog] = useState<{ payload?: PastePayload; replacing?: PlanSheet } | null>(null)
  const [localView, setLocalView] = useState<Record<string, Partial<PlanSheetView>>>({})
  const active = sheets.find(s => s.id === activeId) ?? sheets[0]

  useEffect(() => { if (pendingPaste) { setDialog({ payload: pendingPaste }); onPendingPasteHandled?.() } }, [pendingPaste, onPendingPasteHandled])

  const replaceSheet = (next: PlanSheet) => onChange(sheets.map(s => s.id === next.id ? next : s))
  const setView = (patch: Partial<PlanSheetView>) => {
    if (!active) return
    if (editable) replaceSheet({ ...active, view: { ...active.view, ...patch } })
    else setLocalView(v => ({ ...v, [active.id]: { ...v[active.id], ...patch } }))
  }
  const move = (dir: -1 | 1) => {
    const i = sheets.findIndex(s => s.id === active?.id); const j = i + dir
    if (i < 0 || j < 0 || j >= sheets.length) return
    const next = [...sheets];[next[i], next[j]] = [next[j], next[i]]; onChange(next)
  }
  const remove = async () => {
    if (!active) return
    if (!await confirm(t('„{title}” zniknie z planu tej podróży po zapisaniu.', { title: active.title }), { title: t('Usunąć wklejony plan?'), confirmLabel: t('Usuń'), danger: true })) return
    const next = sheets.filter(s => s.id !== active.id); onChange(next); setActiveId(next[0]?.id ?? '')
  }
  const duplicate = () => {
    if (!active) return
    const copy: PlanSheet = { ...JSON.parse(JSON.stringify(active)), id: planId('sheet'), title: t('{title} (kopia)', { title: active.title }), createdAt: new Date().toISOString() }
    const i = sheets.findIndex(s => s.id === active.id)
    onChange([...sheets.slice(0, i + 1), copy, ...sheets.slice(i + 1)]); setActiveId(copy.id)
  }
  const rename = () => {
    if (!active) return
    const title = window.prompt(t('Nowa nazwa'), active.title)
    if (title?.trim()) replaceSheet({ ...active, title: title.trim() })
  }
  const toDays = () => {
    if (!active) return
    const days = active.kind === 'table' ? daysFromTable(active.cells ?? [], fallbackYear) : daysFromText(active.text ?? '', fallbackYear)
    if (!days.length) { window.alert(t('Nie znaleziono dat — nagłówki kolumn/wierszy albo początki linii muszą wyglądać jak 24.07, 24.07.2025 lub 2025-07-24.')); return }
    onChange(sheets, days)
  }
  const newBlank = () => {
    const sheet: PlanSheet = { id: planId('sheet'), title: t('Nowa tabela'), kind: 'table', source: 'manual', createdAt: new Date().toISOString(),
      cells: Array.from({ length: 6 }, () => Array.from({ length: 6 }, () => ({ v: '' }))),
      view: { headerRow: true, headerCol: true, colors: false, merge: false, transpose: false, density: 'normal', wrap: true } }
    onChange([...sheets, sheet]); setActiveId(sheet.id)
  }

  const submitDialog = (sheet: PlanSheet, days: TravelPlan['days']) => {
    const exists = sheets.some(s => s.id === sheet.id)
    onChange(exists ? sheets.map(s => s.id === sheet.id ? sheet : s) : [...sheets, sheet], days.length ? days : undefined)
    setActiveId(sheet.id); setDialog(null)
  }

  const view: PlanSheetView | undefined = active && { ...active.view, ...localView[active.id] }

  return <section className="travel-plan-panel plan-sheets">
    <div className="travel-plan-header">
      <div><h3><ClipboardPaste size={18} />{t('Wklejone plany')} <span className="badge">{sheets.length}</span></h3>
        <p>{t('Twoje własne rozpiski z arkuszy i notatek — widoczne tylko w tej podróży, niepowiązane z lotami, noclegami ani wydatkami.')}</p></div>
      {editable && <div className="travel-plan-actions">
        <button type="button" className="btn-secondary" onClick={newBlank}><Plus size={15} />{t('Pusta tabela')}</button>
        <button type="button" className="btn-primary" onClick={() => setDialog({})}><ClipboardPaste size={15} />{t('Wklej plan')}</button>
      </div>}
    </div>

    {!sheets.length ? <div className="travel-plan-empty plan-sheets-empty">
      <span className="travel-plan-empty-icon"><Table2 size={28} /></span>
      <h4>{t('Masz już plan w arkuszu?')}</h4>
      <p>{t('Skopiuj zakres z Excela lub Google Sheets (razem z kolorami i scaleniami) albo tekstowy terminarz i wklej go tutaj')}{editable ? ` ${t('— wystarczy Ctrl+V w dowolnym miejscu tej karty.')}` : '.'}</p>
      {editable && <button type="button" className="btn-secondary" onClick={() => setDialog({})}><ClipboardPaste size={15} />{t('Wklej pierwszy plan')}</button>}
    </div> : <>
      <div className="plan-tabs" role="tablist" aria-label={t('Wklejone plany')}>
        {sheets.map(s => <button key={s.id} type="button" role="tab" aria-selected={s.id === active?.id} className="plan-tab" onClick={() => setActiveId(s.id)}>
          {s.kind === 'table' ? <Table2 size={14} /> : <FileText size={14} />}<span>{s.title}</span>
          {s.kind === 'table' && <small>{s.cells?.length ?? 0}×{s.cells?.[0]?.length ?? 0}</small>}
        </button>)}
      </div>
      {active && view && <SheetView key={active.id} sheet={active} view={view} editable={editable} fallbackYear={fallbackYear}
        onView={setView} onSheet={replaceSheet}
        actions={editable ? {
          rename, remove, duplicate, toDays, replace: () => setDialog({ replacing: active }),
          left: sheets[0]?.id !== active.id ? () => move(-1) : undefined,
          right: sheets[sheets.length - 1]?.id !== active.id ? () => move(1) : undefined,
        } : undefined} />}
    </>}

    {dialog && <PlanPasteDialog initial={dialog.payload} replacing={dialog.replacing} fallbackYear={fallbackYear} onClose={() => setDialog(null)} onSubmit={submitDialog} />}
  </section>
}

/* ======================================================================= */

export interface SheetActions { rename?: () => void; remove?: () => void; duplicate?: () => void; toDays?: () => void; replace?: () => void; left?: () => void; right?: () => void }

export function SheetView({ sheet, view, editable, fallbackYear, onView, onSheet, actions }: {
  sheet: PlanSheet; view: PlanSheetView; editable: boolean; fallbackYear?: number
  onView: (p: Partial<PlanSheetView>) => void; onSheet: (s: PlanSheet) => void; actions?: SheetActions
}) {
  const [query, setQuery] = useState('')
  const [full, setFull] = useState(false)
  const [copied, setCopied] = useState(false)
  const [editText, setEditText] = useState(false)

  useEffect(() => {
    if (!full) return
    const esc = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') setFull(false) }
    document.addEventListener('keydown', esc)
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', esc); document.body.style.overflow = prev }
  }, [full])

  const cells = sheet.cells ?? []
  const copy = async () => {
    const data = sheet.kind === 'table' ? gridToTsv(cells) : sheet.text ?? ''
    try { await navigator.clipboard.writeText(data) } catch {
      const ta = document.createElement('textarea'); ta.value = data; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove()
    }
    setCopied(true); window.setTimeout(() => setCopied(false), 1500)
  }
  const download = () => {
    const blob = new Blob([sheet.kind === 'table' ? gridToCsv(cells) : sheet.text ?? ''], { type: sheet.kind === 'table' ? 'text/csv;charset=utf-8' : 'text/plain;charset=utf-8' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob)
    a.download = `${sheet.title.replace(/[\\/:*?"<>|]+/g, '_')}.${sheet.kind === 'table' ? 'csv' : 'txt'}`; a.click()
    window.setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  const hasColors = sheet.kind === 'table' && cells.some(r => r.some(c => c.bg))

  const Toggle = ({ k, icon, label }: { k: keyof PlanSheetView; icon: React.ReactNode; label: string }) =>
    <button type="button" className="plan-tool" aria-pressed={!!view[k]} title={label} onClick={() => onView({ [k]: !view[k] } as Partial<PlanSheetView>)}>{icon}<span>{label}</span></button>

  return <div className={`plan-sheet${full ? ' is-full' : ''}`}>
    <div className="plan-toolbar">
      <label className="plan-search"><Search size={14} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder={t('Szukaj w planie…')} aria-label={t('Szukaj w planie')} />{query && <button type="button" aria-label={t('Wyczyść')} onClick={() => setQuery('')}><X size={13} /></button>}</label>
      {sheet.kind === 'table' && <>
        <div className="plan-seg" role="group" aria-label={t('Gęstość')}>
          {(['compact', 'normal', 'roomy'] as const).map(d => <button key={d} type="button" aria-pressed={view.density === d} onClick={() => onView({ density: d })}>{{ compact: t('Gęsto'), normal: t('Średnio'), roomy: t('Luźno') }[d]}</button>)}
        </div>
        <Toggle k="headerRow" icon={<Rows3 size={14} />} label={t('Nagłówek')} />
        <Toggle k="headerCol" icon={<Columns3 size={14} />} label={t('Etykiety')} />
        {hasColors && <Toggle k="colors" icon={<Palette size={14} />} label={t('Kolory')} />}
        <Toggle k="merge" icon={<Merge size={14} />} label={t('Scal powtórzenia')} />
        <Toggle k="transpose" icon={<ArrowLeftRight size={14} />} label={t('Zamień osie')} />
        <Toggle k="wrap" icon={<WrapText size={14} />} label={t('Zawijaj')} />
      </>}
      <span className="plan-toolbar-spacer" />
      <button type="button" className="plan-tool" onClick={copy} title={t('Kopiuj — wkleisz z powrotem do arkusza')}><Copy size={14} /><span>{copied ? t('Skopiowano') : t('Kopiuj')}</span></button>
      <button type="button" className="plan-tool" onClick={download} title={t('Pobierz plik')}><Download size={14} /><span>{sheet.kind === 'table' ? 'CSV' : 'TXT'}</span></button>
      <button type="button" className="plan-tool" onClick={() => setFull(f => !f)} title={full ? t('Zamknij pełny ekran (Esc)') : t('Pełny ekran')}>{full ? <Minimize size={14} /> : <Maximize size={14} />}<span>{full ? t('Zamknij') : t('Pełny ekran')}</span></button>
    </div>
    {actions && <div className="plan-toolbar plan-toolbar--manage">
      {actions.rename && <button type="button" className="plan-tool" onClick={actions.rename}><Pencil size={14} /><span>{t('Nazwa')}</span></button>}
      {actions.replace && <button type="button" className="plan-tool" onClick={actions.replace}><Replace size={14} /><span>{t('Zastąp wklejką')}</span></button>}
      {sheet.kind === 'text' && <button type="button" className="plan-tool" aria-pressed={editText} onClick={() => setEditText(v => !v)}><FileText size={14} /><span>{editText ? t('Podgląd') : t('Edytuj tekst')}</span></button>}
      {actions.toDays && <button type="button" className="plan-tool" onClick={actions.toDays} title={t('Utwórz rozpiskę dni z kolumn/linii z datą')}><CalendarPlus size={14} /><span>{t('Do rozpiski dni')}</span></button>}
      {actions.duplicate && <button type="button" className="plan-tool" onClick={actions.duplicate}><CopyPlus size={14} /><span>{t('Duplikuj')}</span></button>}
      {(actions.left || actions.right) && <>
        <button type="button" className="plan-tool" disabled={!actions.left} onClick={actions.left} aria-label={t('Przesuń w lewo')}><ChevronLeft size={14} /></button>
        <button type="button" className="plan-tool" disabled={!actions.right} onClick={actions.right} aria-label={t('Przesuń w prawo')}><ChevronRight size={14} /></button>
      </>}
      <span className="plan-toolbar-spacer" />
      {actions.remove && <button type="button" className="plan-tool plan-tool--danger" onClick={actions.remove}><Trash2 size={14} /><span>{t('Usuń')}</span></button>}
    </div>}

    {full && <div className="plan-full-title"><b>{sheet.title}</b><span>{t('Esc zamyka')}</span></div>}
    {sheet.kind === 'table'
      ? <SheetGrid cells={cells} view={view} query={query.trim()} editable={editable} fallbackYear={fallbackYear} onCells={next => onSheet({ ...sheet, cells: next, updatedAt: new Date().toISOString() })} />
      : editable && editText
        ? <div className="plan-text-edit field"><textarea value={sheet.text ?? ''} onChange={e => onSheet({ ...sheet, text: e.target.value, updatedAt: new Date().toISOString() })} aria-label={t('Treść planu')} /></div>
        : <div className="plan-scroll plan-scroll--text"><PlanTextView text={sheet.text ?? ''} query={query.trim()} fallbackYear={fallbackYear} sheetId={sheet.id} /></div>}
  </div>
}

/* ======================================================================= */

interface DisplayCell { cell: PlanCell; sr: number; sc: number; cs: number; rs: number; hidden: boolean }

function buildDisplay(cells: PlanCell[][], view: PlanSheetView): DisplayCell[][] {
  const grid = view.transpose ? transposeGrid(cells) : cells
  const disp: DisplayCell[][] = grid.map((row, r) => row.map((cell, c) => ({
    cell, sr: view.transpose ? c : r, sc: view.transpose ? r : c, cs: cell.cs ?? 1, rs: cell.rs ?? 1, hidden: !!cell.x,
  })))
  if (!view.merge) return disp
  const plain = (d: DisplayCell) => !d.hidden && d.cs === 1 && d.rs === 1 && !d.cell.img && d.cell.v.trim() !== ''
  const same = (a: DisplayCell, b: DisplayCell) => a.cell.v.trim() === b.cell.v.trim() && (a.cell.bg ?? '') === (b.cell.bg ?? '')
  // Merge along the "day axis": across columns normally, down rows when the axes are swapped.
  if (!view.transpose) {
    disp.forEach((row, r) => {
      if (view.headerRow && r === 0) return
      for (let c = view.headerCol ? 1 : 0; c < row.length; c++) {
        const start = row[c]; if (!plain(start)) continue
        let k = c + 1
        while (k < row.length && plain(row[k]) && same(start, row[k])) { row[k].hidden = true; k++ }
        start.cs = k - c; c = k - 1
      }
    })
  } else {
    const width = disp[0]?.length ?? 0
    for (let c = view.headerCol ? 1 : 0; c < width; c++) {
      for (let r = view.headerRow ? 1 : 0; r < disp.length; r++) {
        const start = disp[r][c]; if (!plain(start)) continue
        let k = r + 1
        while (k < disp.length && plain(disp[k][c]) && same(start, disp[k][c])) { disp[k][c].hidden = true; k++ }
        start.rs = k - r; r = k - 1
      }
    }
  }
  return disp
}

function SheetGrid({ cells, view, query, editable, fallbackYear, onCells }: {
  cells: PlanCell[][]; view: PlanSheetView; query: string; editable: boolean; fallbackYear?: number; onCells: (c: PlanCell[][]) => void
}) {
  const [sel, setSel] = useState<{ r: number; c: number } | null>(null) // source coordinates
  const [editing, setEditing] = useState(false)
  const [menu, setMenu] = useState<'bg' | 'fg' | 'grid' | null>(null)
  const original = useRef('')
  const cellEditorRef = useRef<HTMLTextAreaElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const tableRef = useRef<HTMLTableElement>(null)
  const display = useMemo(() => buildDisplay(cells, view), [cells, view])
  const q = query.toLowerCase()
  const hits = useMemo(() => q ? cells.flat().filter(c => !c.x && c.v.toLowerCase().includes(q)).length : 0, [cells, q])
  const todayIso = new Date().toISOString().slice(0, 10)
  const dateCols = useMemo(() => {
    if (!view.headerRow || !display[0]) return new Map<number, string>()
    const order = detectDateOrder(display[0].map(d => d.cell.v).filter(v => v.length < 40))
    return new Map(display[0].map((d, c) => [c, d.cell.v.length < 40 ? toIsoDate(d.cell.v, fallbackYear, order) ?? '' : ''] as const).filter(([, v]) => v))
  }, [display, view.headerRow, fallbackYear])

  const selCell = sel ? cells[sel.r]?.[sel.c] : undefined
  const setCell = (r: number, c: number, patch: Partial<PlanCell>) => onCells(cells.map((row, i) => i !== r ? row : row.map((cell, j) => j !== c ? cell : { ...cell, ...patch })))
  const patchSel = (patch: Partial<PlanCell>) => { if (sel && !selCell?.x) setCell(sel.r, sel.c, patch) }

  const insertRow = (after: boolean) => {
    if (!sel) return
    const at = sel.r + (after ? 1 : 0)
    const blank = Array.from({ length: cells[0]?.length ?? 1 }, () => ({ v: '' }))
    onCells([...cells.slice(0, at), blank, ...cells.slice(at)]); setSel({ r: at, c: sel.c })
  }
  const insertCol = (after: boolean) => {
    if (!sel) return
    const at = sel.c + (after ? 1 : 0)
    onCells(cells.map(row => [...row.slice(0, at), { v: '' }, ...row.slice(at)])); setSel({ r: sel.r, c: at })
  }
  const deleteRow = () => { if (!sel || cells.length < 2) return; onCells(cells.filter((_, i) => i !== sel.r)); setSel({ r: Math.min(sel.r, cells.length - 2), c: sel.c }) }
  const deleteCol = () => { if (!sel || (cells[0]?.length ?? 0) < 2) return; onCells(cells.map(row => row.filter((_, j) => j !== sel.c))); setSel({ r: sel.r, c: Math.min(sel.c, cells[0].length - 2) }) }

  const startEdit = (initial?: string) => {
    if (!editable || !sel || selCell?.x) return
    original.current = selCell?.v ?? ''
    if (initial !== undefined) setCell(sel.r, sel.c, { v: initial })
    setEditing(true)
  }
  const stopEdit = (cancel = false) => {
    if (cancel && sel) setCell(sel.r, sel.c, { v: original.current })
    setEditing(false)
    requestAnimationFrame(() => tableRef.current?.focus())
  }
  const move = (dr: number, dc: number) => {
    if (!sel) return
    const r0 = view.transpose ? sel.c : sel.r, c0 = view.transpose ? sel.r : sel.c
    const nr = Math.max(0, Math.min(display.length - 1, r0 + dr))
    const nc = Math.max(0, Math.min((display[0]?.length ?? 1) - 1, c0 + dc))
    const d = display[nr][nc]; setSel({ r: d.sr, c: d.sc })
  }

  // Keyboard navigation in display space.
  const onKey = (e: KeyboardEvent<HTMLTableElement>) => {
    if (!sel || editing) return
    const moves: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }
    if (moves[e.key]) { e.preventDefault(); move(...moves[e.key]); return }
    if (e.key === 'Tab') { e.preventDefault(); move(0, e.shiftKey ? -1 : 1); return }
    if (!editable) return
    if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); startEdit(); return }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); patchSel({ v: '' }); return }
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const k = e.key.toLowerCase()
      if (k === 'b') { e.preventDefault(); patchSel({ b: !selCell?.b }) }
      if (k === 'i') { e.preventDefault(); patchSel({ i: !selCell?.i }) }
      if (k === 'u') { e.preventDefault(); patchSel({ u: !selCell?.u }) }
      return
    }
    if (e.key.length === 1 && !e.altKey) { e.preventDefault(); startEdit(e.key) }
  }

  // Floating toolbar anchored above the selected cell (fixed, so the scroll box cannot clip it).
  const [anchor, setAnchor] = useState<{ top: number; left: number; bottom: number } | null>(null)
  useLayoutEffect(() => {
    if (!editable || !sel) { setAnchor(null); return }
    const place = () => {
      const el = tableRef.current?.querySelector<HTMLElement>('.is-sel')
      const box = scrollRef.current?.getBoundingClientRect()
      if (!el || !box) { setAnchor(null); return }
      const r = el.getBoundingClientRect()
      if (r.bottom < box.top || r.top > box.bottom || r.right < box.left || r.left > box.right) { setAnchor(null); return }
      setAnchor({ top: r.top, bottom: r.bottom, left: Math.max(8, Math.min(r.left, window.innerWidth - 560)) })
    }
    place()
    window.addEventListener('scroll', place, true); window.addEventListener('resize', place)
    return () => { window.removeEventListener('scroll', place, true); window.removeEventListener('resize', place) }
  }, [editable, sel, editing, cells, view])

  const pad = { compact: 'is-compact', normal: '', roomy: 'is-roomy' }[view.density]
  const tb = (active: boolean | undefined, title: string, onClick: () => void, body: ReactNode, disabled = false) =>
    <button type="button" className="plan-tb-btn" aria-pressed={active} title={title} aria-label={title} disabled={disabled} onClick={onClick}>{body}</button>

  return <>
    {q && <div className="plan-formula"><span className="plan-hits">{hits} {tn(hits, 'trafienie', 'trafienia', 'trafień')}</span></div>}
    {editable && sel && anchor && selCell && !selCell.x && createPortal(<div className="plan-cell-toolbar" role="toolbar" aria-label={t('Formatowanie komórki {c}{r}', { c: colName(sel.c), r: sel.r + 1 })}
      style={anchor.top > 96 ? { top: anchor.top - 6, left: anchor.left, transform: 'translateY(-100%)' } : { top: anchor.bottom + 6, left: anchor.left }}
      onMouseDown={e => { if (!(e.target instanceof HTMLInputElement)) e.preventDefault() }}>
      <span className="plan-tb-addr">{colName(sel.c)}{sel.r + 1}</span>
      {editing
        ? <MdToolbar className="is-inline" target={() => cellEditorRef.current} onValue={v => setCell(sel.r, sel.c, { v })} />
        : <div className="plan-tb-group">
          {tb(selCell.b, t('Pogrubienie komórki (Ctrl+B)'), () => patchSel({ b: !selCell.b }), <Bold size={14} />)}
          {tb(selCell.i, t('Kursywa (Ctrl+I)'), () => patchSel({ i: !selCell.i }), <Italic size={14} />)}
          {tb(selCell.u, t('Podkreślenie (Ctrl+U)'), () => patchSel({ u: !selCell.u }), <Underline size={14} />)}
          {tb(selCell.s, t('Przekreślenie'), () => patchSel({ s: !selCell.s }), <Strikethrough size={14} />)}
        </div>}
      <div className="plan-tb-group">
        {tb(!selCell.a, t('Do lewej'), () => patchSel({ a: undefined }), <AlignLeft size={14} />)}
        {tb(selCell.a === 'c', t('Wyśrodkuj'), () => patchSel({ a: 'c' }), <AlignCenter size={14} />)}
        {tb(selCell.a === 'r', t('Do prawej'), () => patchSel({ a: 'r' }), <AlignRight size={14} />)}
        {tb(selCell.fs === 'sm', t('Mniejszy tekst'), () => patchSel({ fs: selCell.fs === 'sm' ? undefined : 'sm' }), <AArrowDown size={16} />)}
        {tb(selCell.fs === 'lg', t('Większy tekst'), () => patchSel({ fs: selCell.fs === 'lg' ? undefined : 'lg' }), <AArrowUp size={16} />)}
      </div>
      <div className="plan-tb-group">
        <div className="plan-tb-pop">
          {tb(menu === 'bg', t('Kolor tła'), () => setMenu(m => m === 'bg' ? null : 'bg'), <><PaintBucket size={14} /><i className="plan-tb-swatch" style={{ background: selCell.bg ?? 'transparent' }} /></>)}
          {menu === 'bg' && <ColorMenu value={selCell.bg} onPick={bg => { patchSel({ bg }); setMenu(null) }} />}
        </div>
        <div className="plan-tb-pop">
          {tb(menu === 'fg', t('Kolor tekstu'), () => setMenu(m => m === 'fg' ? null : 'fg'), <><Baseline size={14} /><i className="plan-tb-swatch" style={{ background: selCell.fg ?? 'currentColor' }} /></>)}
          {menu === 'fg' && <ColorMenu value={selCell.fg} ink onPick={fg => { patchSel({ fg }); setMenu(null) }} />}
        </div>
        {tb(!!selCell.href, selCell.href ? t('Link: {href} — kliknij, aby zmienić', { href: selCell.href }) : t('Link dla całej komórki'), () => {
          const url = window.prompt(t('Adres linku (puste = usuń)'), selCell.href ?? 'https://')
          if (url === null) return
          const clean = url.trim()
          patchSel({ href: clean && /^https?:\/\//i.test(clean) ? clean : undefined })
        }, <Link2 size={14} />)}
        {tb(false, t('Wyczyść formatowanie'), () => patchSel({ b: undefined, i: undefined, u: undefined, s: undefined, a: undefined, fs: undefined, bg: undefined, fg: undefined }), <RemoveFormatting size={14} />)}
      </div>
      <div className="plan-tb-group">
        <div className="plan-tb-pop">
          {tb(menu === 'grid', t('Wiersze i kolumny'), () => setMenu(m => m === 'grid' ? null : 'grid'), <><Rows3 size={14} /><ChevronDown size={12} /></>)}
          {menu === 'grid' && <div className="plan-tb-menu" role="menu">
            <button type="button" role="menuitem" onClick={() => { insertRow(false); setMenu(null) }}><Plus size={13} />{t('Wiersz powyżej')}</button>
            <button type="button" role="menuitem" onClick={() => { insertRow(true); setMenu(null) }}><Plus size={13} />{t('Wiersz poniżej')}</button>
            <button type="button" role="menuitem" onClick={() => { insertCol(false); setMenu(null) }}><Plus size={13} />{t('Kolumna z lewej')}</button>
            <button type="button" role="menuitem" onClick={() => { insertCol(true); setMenu(null) }}><Plus size={13} />{t('Kolumna z prawej')}</button>
            <hr />
            <button type="button" role="menuitem" className="is-danger" disabled={cells.length < 2} onClick={() => { deleteRow(); setMenu(null) }}><Trash2 size={13} />{t('Usuń wiersz')}</button>
            <button type="button" role="menuitem" className="is-danger" disabled={(cells[0]?.length ?? 0) < 2} onClick={() => { deleteCol(); setMenu(null) }}><Trash2 size={13} />{t('Usuń kolumnę')}</button>
          </div>}
        </div>
        {editing
          ? tb(false, t('Zakończ edycję (Enter)'), () => stopEdit(), <Check size={14} />)
          : tb(false, t('Edytuj treść (Enter, F2 lub dwuklik)'), () => startEdit(), <Pencil size={14} />)}
      </div>
    </div>, document.body)}
    <div className="plan-scroll" ref={scrollRef} onMouseDown={() => setMenu(null)}>
      <table ref={tableRef} tabIndex={0} onKeyDown={onKey} aria-label={t('Tabela planu')}
        className={`plan-grid ${pad}${view.wrap ? '' : ' is-nowrap'}${view.headerRow ? ' has-head-row' : ''}${view.headerCol ? ' has-head-col' : ''}${q ? ' is-searching' : ''}${editable ? ' is-editable' : ''}`}>
        <tbody>{display.map((row, r) => <tr key={r}>{row.map((d, c) => {
          if (d.hidden) return null
          const head = (view.headerRow && r === 0) || (view.headerCol && c === 0)
          const Tag = head ? 'th' : 'td'
          const color = view.colors && d.cell.bg
          const style: CSSProperties | undefined = color ? { background: d.cell.bg, color: readableInk(d.cell.bg!, d.cell.fg) } : d.cell.fg ? { color: d.cell.fg } : undefined
          const match = q && d.cell.v.toLowerCase().includes(q)
          const isSel = sel && sel.r === d.sr && sel.c === d.sc
          const isEditing = isSel && editing
          const date = dateCols.get(c)
          const cls = [
            head && 'is-head', view.headerRow && r === 0 && 'is-top', view.headerCol && c === 0 && 'is-side', color && 'is-colored',
            match && 'is-hit', isSel && 'is-sel', isEditing && 'is-editing', d.cell.b && 'is-bold', d.cell.i && 'is-italic',
            d.cell.u && 'is-underline', d.cell.s && 'is-strike', d.cell.fs && `is-fs-${d.cell.fs}`,
            d.cell.a === 'c' && 'is-center', d.cell.a === 'r' && 'is-right', date && date === todayIso && 'is-today',
            !d.cell.v && !d.cell.img && 'is-empty',
          ].filter(Boolean).join(' ')
          return <Tag key={c} colSpan={d.cs > 1 ? d.cs : undefined} rowSpan={d.rs > 1 ? d.rs : undefined} className={cls} style={style}
            onMouseDown={e => { if (isEditing) return; if ((e.target as HTMLElement).closest('a') && !editable) return; setMenu(null); if (!isSel) { setEditing(false); setSel({ r: d.sr, c: d.sc }) } }}
            onDoubleClick={() => { if (editable && !d.cell.x) { original.current = d.cell.v; setSel({ r: d.sr, c: d.sc }); setEditing(true) } }}>
            {isEditing
              ? <textarea ref={cellEditorRef} className="plan-cell-editor" autoFocus value={d.cell.v} aria-label={t('Treść komórki {sc}{sr}', { sc: colName(d.sc), sr: d.sr + 1 })}
                  onFocus={e => { const n = e.currentTarget.value.length; e.currentTarget.setSelectionRange(n, n) }}
                  onChange={e => setCell(d.sr, d.sc, { v: e.target.value })}
                  onBlur={e => { if (!(e.relatedTarget as HTMLElement | null)?.closest('.plan-cell-toolbar')) setEditing(false) }}
                  onKeyDown={e => {
                    if (mdShortcut(e, v => setCell(d.sr, d.sc, { v }))) return
                    if (e.key === 'Escape') { e.preventDefault(); stopEdit(true) }
                    else if (e.key === 'Enter' && !e.shiftKey && !e.altKey) { e.preventDefault(); stopEdit(); move(1, 0) }
                    else if (e.key === 'Tab') { e.preventDefault(); stopEdit(); move(0, e.shiftKey ? -1 : 1) }
                  }} />
              : <div className="plan-cell-body">
                {d.cell.img && <a className="plan-cell-img" href={d.cell.img.startsWith('data:') ? undefined : d.cell.img} target="_blank" rel="noopener noreferrer"><img src={d.cell.img} alt="" loading="lazy" /></a>}
                {d.cell.v && (d.cell.href
                  ? <a href={d.cell.href} target="_blank" rel="noopener noreferrer">{highlight(d.cell.v, q)}</a>
                  : q ? <span className="plan-cell-text">{linkify(d.cell.v, q)}</span> : <MarkdownText text={d.cell.v} className="plan-md plan-cell-md" />)}
              </div>}
          </Tag>
        })}</tr>)}</tbody>
      </table>
    </div>
    {editable && <p className="plan-grid-hint">{t('Kliknij komórkę, aby ją sformatować; pisz od razu lub kliknij dwukrotnie, aby edytować. Enter — zatwierdź, Shift+Enter — nowa linia, Esc — anuluj. W treści działa markdown: **pogrubienie**, *kursywa*, listy „- ”, [link](https://…).')}</p>}
  </>
}

const BG_COLORS = ['#fde2e2', '#fde9d4', '#fff3c4', '#dcf2dc', '#d7ecf7', '#e3e0f7', '#f2e1ee', '#e8e8e8', '#c62828', '#ef6c00', '#f9a825', '#2e7d32', '#1565c0', '#5e35b1', '#ad1457', '#455a64']
const INK_COLORS = ['#0e2235', '#5b6b7a', '#b3261e', '#c0561b', '#8a6d00', '#1e6b32', '#1556a8', '#5b3aa8', '#a1246a', '#ffffff']

function ColorMenu({ value, ink, onPick }: { value?: string; ink?: boolean; onPick: (c: string | undefined) => void }) {
  return <div className="plan-tb-menu plan-tb-colors" role="menu">
    <div className="plan-tb-swatches">{(ink ? INK_COLORS : BG_COLORS).map(c =>
      <button key={c} type="button" className={`plan-tb-chip${value === c ? ' is-on' : ''}`} style={{ background: c }} title={c} aria-label={t('Kolor {c}', { c })} onClick={() => onPick(c)} />)}</div>
    <div className="plan-tb-colors-row">
      <label className="plan-tb-custom">{t('Własny')}<input type="color" value={value ?? (ink ? '#0e2235' : '#ffffff')} onChange={e => onPick(e.target.value)} /></label>
      <button type="button" onClick={() => onPick(undefined)}><X size={13} />{t('Brak')}</button>
    </div>
  </div>
}
