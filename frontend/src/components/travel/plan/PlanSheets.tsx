import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import {
  ClipboardPaste, Table2, FileText, Search, Maximize, Minimize, Copy, Download, Pencil, Trash2, CopyPlus,
  ArrowLeftRight, Merge, Palette, WrapText, Rows3, Columns3, CalendarPlus, ChevronLeft, ChevronRight, Plus, X, Replace,
} from 'lucide-react'
import type { PlanCell, PlanSheet, PlanSheetView, TravelPlan } from '../../../types'
import PlanPasteDialog, { type PastePayload } from './PlanPasteDialog'
import PlanTextView, { highlight, linkify } from './PlanTextView'
import { daysFromTable, daysFromText, detectDateOrder, gridToCsv, gridToTsv, planId, readableInk, toIsoDate, transposeGrid } from './planImport'
import { confirm } from '../../ui/confirm'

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
    if (!await confirm(`„${active.title}” zniknie z planu tej podróży po zapisaniu.`, { title: 'Usunąć wklejony plan?', confirmLabel: 'Usuń', danger: true })) return
    const next = sheets.filter(s => s.id !== active.id); onChange(next); setActiveId(next[0]?.id ?? '')
  }
  const duplicate = () => {
    if (!active) return
    const copy: PlanSheet = { ...JSON.parse(JSON.stringify(active)), id: planId('sheet'), title: `${active.title} (kopia)`, createdAt: new Date().toISOString() }
    const i = sheets.findIndex(s => s.id === active.id)
    onChange([...sheets.slice(0, i + 1), copy, ...sheets.slice(i + 1)]); setActiveId(copy.id)
  }
  const rename = () => {
    if (!active) return
    const title = window.prompt('Nowa nazwa', active.title)
    if (title?.trim()) replaceSheet({ ...active, title: title.trim() })
  }
  const toDays = () => {
    if (!active) return
    const days = active.kind === 'table' ? daysFromTable(active.cells ?? [], fallbackYear) : daysFromText(active.text ?? '', fallbackYear)
    if (!days.length) { window.alert('Nie znaleziono dat — nagłówki kolumn/wierszy albo początki linii muszą wyglądać jak 24.07, 24.07.2025 lub 2025-07-24.'); return }
    onChange(sheets, days)
  }
  const newBlank = () => {
    const sheet: PlanSheet = { id: planId('sheet'), title: 'Nowa tabela', kind: 'table', source: 'manual', createdAt: new Date().toISOString(),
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
      <div><h3><ClipboardPaste size={18} />Wklejone plany <span className="badge">{sheets.length}</span></h3>
        <p>Twoje własne rozpiski z arkuszy i notatek — widoczne tylko w tej podróży, niepowiązane z lotami, noclegami ani wydatkami.</p></div>
      {editable && <div className="travel-plan-actions">
        <button type="button" className="btn-secondary" onClick={newBlank}><Plus size={15} />Pusta tabela</button>
        <button type="button" className="btn-primary" onClick={() => setDialog({})}><ClipboardPaste size={15} />Wklej plan</button>
      </div>}
    </div>

    {!sheets.length ? <div className="travel-plan-empty plan-sheets-empty">
      <span className="travel-plan-empty-icon"><Table2 size={28} /></span>
      <h4>Masz już plan w arkuszu?</h4>
      <p>Skopiuj zakres z Excela lub Google Sheets (razem z kolorami i scaleniami) albo tekstowy terminarz i wklej go tutaj{editable ? ' — wystarczy Ctrl+V w dowolnym miejscu tej karty.' : '.'}</p>
      {editable && <button type="button" className="btn-secondary" onClick={() => setDialog({})}><ClipboardPaste size={15} />Wklej pierwszy plan</button>}
    </div> : <>
      <div className="plan-tabs" role="tablist" aria-label="Wklejone plany">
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

interface SheetActions { rename: () => void; remove: () => void; duplicate: () => void; toDays: () => void; replace: () => void; left?: () => void; right?: () => void }

function SheetView({ sheet, view, editable, fallbackYear, onView, onSheet, actions }: {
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
      <label className="plan-search"><Search size={14} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Szukaj w planie…" aria-label="Szukaj w planie" />{query && <button type="button" aria-label="Wyczyść" onClick={() => setQuery('')}><X size={13} /></button>}</label>
      {sheet.kind === 'table' && <>
        <div className="plan-seg" role="group" aria-label="Gęstość">
          {(['compact', 'normal', 'roomy'] as const).map(d => <button key={d} type="button" aria-pressed={view.density === d} onClick={() => onView({ density: d })}>{{ compact: 'Gęsto', normal: 'Średnio', roomy: 'Luźno' }[d]}</button>)}
        </div>
        <Toggle k="headerRow" icon={<Rows3 size={14} />} label="Nagłówek" />
        <Toggle k="headerCol" icon={<Columns3 size={14} />} label="Etykiety" />
        {hasColors && <Toggle k="colors" icon={<Palette size={14} />} label="Kolory" />}
        <Toggle k="merge" icon={<Merge size={14} />} label="Scal powtórzenia" />
        <Toggle k="transpose" icon={<ArrowLeftRight size={14} />} label="Zamień osie" />
        <Toggle k="wrap" icon={<WrapText size={14} />} label="Zawijaj" />
      </>}
      <span className="plan-toolbar-spacer" />
      <button type="button" className="plan-tool" onClick={copy} title="Kopiuj — wkleisz z powrotem do arkusza"><Copy size={14} /><span>{copied ? 'Skopiowano' : 'Kopiuj'}</span></button>
      <button type="button" className="plan-tool" onClick={download} title="Pobierz plik"><Download size={14} /><span>{sheet.kind === 'table' ? 'CSV' : 'TXT'}</span></button>
      <button type="button" className="plan-tool" onClick={() => setFull(f => !f)} title={full ? 'Zamknij pełny ekran (Esc)' : 'Pełny ekran'}>{full ? <Minimize size={14} /> : <Maximize size={14} />}<span>{full ? 'Zamknij' : 'Pełny ekran'}</span></button>
    </div>
    {actions && <div className="plan-toolbar plan-toolbar--manage">
      <button type="button" className="plan-tool" onClick={actions.rename}><Pencil size={14} /><span>Nazwa</span></button>
      <button type="button" className="plan-tool" onClick={actions.replace}><Replace size={14} /><span>Zastąp wklejką</span></button>
      {sheet.kind === 'text' && <button type="button" className="plan-tool" aria-pressed={editText} onClick={() => setEditText(v => !v)}><FileText size={14} /><span>{editText ? 'Podgląd' : 'Edytuj tekst'}</span></button>}
      <button type="button" className="plan-tool" onClick={actions.toDays} title="Utwórz pozycje w rozpisce dni z kolumn/linii z datą"><CalendarPlus size={14} /><span>Do rozpiski dni</span></button>
      <button type="button" className="plan-tool" onClick={actions.duplicate}><CopyPlus size={14} /><span>Duplikuj</span></button>
      <button type="button" className="plan-tool" disabled={!actions.left} onClick={actions.left} aria-label="Przesuń w lewo"><ChevronLeft size={14} /></button>
      <button type="button" className="plan-tool" disabled={!actions.right} onClick={actions.right} aria-label="Przesuń w prawo"><ChevronRight size={14} /></button>
      <span className="plan-toolbar-spacer" />
      <button type="button" className="plan-tool plan-tool--danger" onClick={actions.remove}><Trash2 size={14} /><span>Usuń</span></button>
    </div>}

    {full && <div className="plan-full-title"><b>{sheet.title}</b><span>Esc zamyka</span></div>}
    {sheet.kind === 'table'
      ? <SheetGrid cells={cells} view={view} query={query.trim()} editable={editable} fallbackYear={fallbackYear} onCells={next => onSheet({ ...sheet, cells: next, updatedAt: new Date().toISOString() })} />
      : editable && editText
        ? <div className="plan-text-edit field"><textarea value={sheet.text ?? ''} onChange={e => onSheet({ ...sheet, text: e.target.value, updatedAt: new Date().toISOString() })} aria-label="Treść planu" /></div>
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
  const editorRef = useRef<HTMLTextAreaElement>(null)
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
  const deleteRow = () => { if (!sel || cells.length < 2) return; onCells(cells.filter((_, i) => i !== sel.r).map(r => r)); setSel({ r: Math.min(sel.r, cells.length - 2), c: sel.c }) }
  const deleteCol = () => { if (!sel || (cells[0]?.length ?? 0) < 2) return; onCells(cells.map(row => row.filter((_, j) => j !== sel.c))); setSel({ r: sel.r, c: Math.min(sel.c, cells[0].length - 2) }) }

  // Keyboard navigation in display space.
  const onKey = (e: KeyboardEvent<HTMLTableElement>) => {
    if (!sel) return
    const dr = view.transpose ? sel.c : sel.r, dc = view.transpose ? sel.r : sel.c
    const moves: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }
    if (moves[e.key]) {
      e.preventDefault()
      const nr = Math.max(0, Math.min(display.length - 1, dr + moves[e.key][0]))
      const nc = Math.max(0, Math.min((display[0]?.length ?? 1) - 1, dc + moves[e.key][1]))
      const d = display[nr][nc]; setSel({ r: d.sr, c: d.sc })
      return
    }
    if (!editable) return
    if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); editorRef.current?.focus() }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); setCell(sel.r, sel.c, { v: '' }) }
  }

  const pad = { compact: 'is-compact', normal: '', roomy: 'is-roomy' }[view.density]

  return <>
    {(editable || q) && <div className="plan-formula">
      {q && <span className="plan-hits">{hits} {hits === 1 ? 'trafienie' : 'trafień'}</span>}
      {editable && <>
        <span className="plan-addr">{sel ? `${colName(sel.c)}${sel.r + 1}` : '—'}</span>
        <textarea ref={editorRef} rows={1} disabled={!sel || !!selCell?.x} value={selCell?.x ? '' : selCell?.v ?? ''}
          placeholder={sel ? 'Treść komórki' : 'Kliknij komórkę, aby ją edytować'} aria-label="Treść zaznaczonej komórki"
          onChange={e => sel && setCell(sel.r, sel.c, { v: e.target.value })}
          onKeyDown={e => { if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey)) { e.preventDefault(); tableRef.current?.focus() } }} />
        <div className="plan-formula-ops">
          <button type="button" className="plan-tool" disabled={!sel} onClick={() => insertRow(true)} title="Wstaw wiersz poniżej"><Plus size={13} />wiersz</button>
          <button type="button" className="plan-tool" disabled={!sel} onClick={() => insertCol(true)} title="Wstaw kolumnę po prawej"><Plus size={13} />kolumna</button>
          <button type="button" className="plan-tool plan-tool--danger" disabled={!sel || cells.length < 2} onClick={deleteRow} title="Usuń wiersz"><Trash2 size={13} />wiersz</button>
          <button type="button" className="plan-tool plan-tool--danger" disabled={!sel || (cells[0]?.length ?? 0) < 2} onClick={deleteCol} title="Usuń kolumnę"><Trash2 size={13} />kolumna</button>
          <button type="button" className="plan-tool" disabled={!sel} aria-pressed={!!selCell?.b} onClick={() => sel && setCell(sel.r, sel.c, { b: !selCell?.b })} title="Pogrubienie"><b>B</b></button>
          <label className="plan-tool plan-color" title="Kolor tła komórki"><Palette size={13} /><input type="color" disabled={!sel} value={selCell?.bg ?? '#ffffff'} onChange={e => sel && setCell(sel.r, sel.c, { bg: e.target.value })} /></label>
          {selCell?.bg && <button type="button" className="plan-tool" onClick={() => sel && setCell(sel.r, sel.c, { bg: undefined, fg: undefined })} title="Usuń kolor"><X size={13} /></button>}
        </div>
      </>}
    </div>}
    <div className="plan-scroll">
      <table ref={tableRef} tabIndex={0} onKeyDown={onKey} aria-label="Tabela planu"
        className={`plan-grid ${pad}${view.wrap ? '' : ' is-nowrap'}${view.headerRow ? ' has-head-row' : ''}${view.headerCol ? ' has-head-col' : ''}${q ? ' is-searching' : ''}`}>
        <tbody>{display.map((row, r) => <tr key={r}>{row.map((d, c) => {
          if (d.hidden) return null
          const head = (view.headerRow && r === 0) || (view.headerCol && c === 0)
          const Tag = head ? 'th' : 'td'
          const color = view.colors && d.cell.bg
          const style: CSSProperties | undefined = color ? { background: d.cell.bg, color: readableInk(d.cell.bg!, d.cell.fg) } : undefined
          const match = q && d.cell.v.toLowerCase().includes(q)
          const isSel = sel && sel.r === d.sr && sel.c === d.sc
          const date = dateCols.get(c)
          const cls = [
            head && 'is-head', view.headerRow && r === 0 && 'is-top', view.headerCol && c === 0 && 'is-side', color && 'is-colored',
            match && 'is-hit', isSel && 'is-sel', d.cell.b && 'is-bold', d.cell.i && 'is-italic',
            d.cell.a === 'c' && 'is-center', d.cell.a === 'r' && 'is-right', date && date === todayIso && 'is-today',
            !d.cell.v && !d.cell.img && 'is-empty',
          ].filter(Boolean).join(' ')
          return <Tag key={c} colSpan={d.cs > 1 ? d.cs : undefined} rowSpan={d.rs > 1 ? d.rs : undefined} className={cls} style={style}
            onMouseDown={() => setSel({ r: d.sr, c: d.sc })}
            onDoubleClick={() => editable && window.setTimeout(() => editorRef.current?.focus(), 0)}>
            {d.cell.img && <a className="plan-cell-img" href={d.cell.img.startsWith('data:') ? undefined : d.cell.img} target="_blank" rel="noopener noreferrer"><img src={d.cell.img} alt="" loading="lazy" /></a>}
            {d.cell.v && (d.cell.href
              ? <a href={d.cell.href} target="_blank" rel="noopener noreferrer">{highlight(d.cell.v, q)}</a>
              : <span className="plan-cell-text">{linkify(d.cell.v, q)}</span>)}
          </Tag>
        })}</tr>)}</tbody>
      </table>
    </div>
  </>
}
