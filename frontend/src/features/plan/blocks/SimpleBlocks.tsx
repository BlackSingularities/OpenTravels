import { useState } from 'react'
import { CalendarDays, Clock, MapPin, Plus, Trash2, Check, Info, Lightbulb, TriangleAlert, ArrowUpDown } from '../../../components/icons/symbols'
import MarkdownText from '../../../components/ui/MarkdownText'
import MarkdownField from '../../../components/travel/plan/MarkdownField'
import { SheetView } from '../../../components/travel/plan/PlanSheets'
import { daysFromTable, daysFromText, planId } from '../../../components/travel/plan/planImport'
import type { PlanBlock, PlanDayRow, PlanSheetView } from '../../../types'
import RichText from '../RichText'
import { shortPl } from '../planModel'
import { t } from '../../../i18n'

type Of<T extends PlanBlock['type']> = Extract<PlanBlock, { type: T }>
interface BlockProps<T extends PlanBlock['type']> { block: Of<T>; editable: boolean; onChange: (b: Of<T>) => void }

/* ── Ramka ─────────────────────────────────────────────────────────────── */

const TONES = { tip: { icon: Lightbulb, label: t('Wskazówka') }, info: { icon: Info, label: t('Informacja') }, warn: { icon: TriangleAlert, label: t('Uwaga') } } as const

export function CalloutBlock({ block, editable, onChange }: BlockProps<'callout'>) {
  const Icon = TONES[block.tone].icon
  return <div className={`plan-callout is-${block.tone}`}>
    {editable
      ? <button type="button" className="plan-callout-icon" title={t('Zmień rodzaj ramki')} aria-label={t('Rodzaj: {label}. Kliknij, aby zmienić', { label: TONES[block.tone].label })}
          onClick={() => onChange({ ...block, tone: block.tone === 'tip' ? 'info' : block.tone === 'info' ? 'warn' : 'tip' })}><Icon size={18} /></button>
      : <span className="plan-callout-icon" aria-hidden><Icon size={18} /></span>}
    <div className="plan-callout-body">
      {editable ? <RichText value={block.md} onChange={md => onChange({ ...block, md })} label={t('Treść ramki')} placeholder={t('Coś, o czym trzeba pamiętać…')} />
        : <MarkdownText text={block.md} className="plan-md" />}
    </div>
  </div>
}

/* ── Lista przygotowań ─────────────────────────────────────────────────── */

export function ChecklistBlock({ block, editable, onChange }: BlockProps<'checklist'>) {
  const done = block.items.filter(i => i.done).length
  const set = (items: Of<'checklist'>['items']) => onChange({ ...block, items })
  const focusItem = (id: string) => requestAnimationFrame(() => document.querySelector<HTMLInputElement>(`[data-item="${id}"]`)?.focus())
  return <div className="plan-check">
    <div className="plan-check-progress" aria-label={t('Zrobione {done} z {items}', { done, items: block.items.length })}>
      <span style={{ width: `${block.items.length ? (done / block.items.length) * 100 : 0}%` }} />
    </div>
    <p className="pd-card-meta">{done} z {block.items.length} {t('gotowe')}</p>
    <ul className="plan-check-list">
      {(editable ? block.items : block.items.filter(x => x.text.trim())).map((item, i) => <li key={item.id} className={item.done ? 'is-done' : ''}>
        <button type="button" className="plan-check-box" role="checkbox" aria-checked={item.done} aria-label={item.text || t('Pozycja {i}', { i: i + 1 })}
          onClick={() => set(block.items.map(x => x.id === item.id ? { ...x, done: !x.done } : x))}>{item.done && <Check size={13} strokeWidth={3} />}</button>
        {editable
          ? <input data-item={item.id} value={item.text} placeholder={t('Np. wydrukować bilety, wymienić walutę…')} aria-label={t('Pozycja {i}', { i: i + 1 })}
              onChange={e => set(block.items.map(x => x.id === item.id ? { ...x, text: e.target.value } : x))}
              onKeyDown={e => {
                if (e.key === 'Enter') { e.preventDefault(); const it = { id: planId('it'), text: '', done: false }; set([...block.items.slice(0, i + 1), it, ...block.items.slice(i + 1)]); focusItem(it.id) }
                if (e.key === 'Backspace' && !item.text && block.items.length > 1) { e.preventDefault(); set(block.items.filter(x => x.id !== item.id)); focusItem(block.items[Math.max(0, i - 1)].id) }
              }} />
          : <span className="plan-check-text">{item.text}</span>}
        {editable && <input type="date" className="plan-check-due" value={item.due ?? ''} aria-label={t('Termin')} title={t('Do kiedy')}
          onChange={e => set(block.items.map(x => x.id === item.id ? { ...x, due: e.target.value || undefined } : x))} />}
        {!editable && item.due && <span className="plan-check-due-text">{shortPl(item.due)}</span>}
        {editable && <button type="button" className="icon-btn plan-row-del" aria-label={t('Usuń pozycję')} onClick={() => set(block.items.filter(x => x.id !== item.id))}><Trash2 size={14} /></button>}
      </li>)}
    </ul>
    {editable && <button type="button" className="plan-add-line" onClick={() => { const it = { id: planId('it'), text: '', done: false }; set([...block.items, it]); focusItem(it.id) }}><Plus size={14} />{t('Dodaj pozycję')}</button>}
  </div>
}

/* ── Rozpiska dni ──────────────────────────────────────────────────────── */

const sortRows = (rows: PlanDayRow[]) => [...rows].sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || a.time.localeCompare(b.time))

export function DaysBlock({ block, editable, onChange, range }: BlockProps<'days'> & { range?: { start?: string; end?: string } }) {
  const set = (rows: PlanDayRow[]) => onChange({ ...block, rows })
  const patch = (id: string, p: Partial<PlanDayRow>) => set(block.rows.map(r => r.id === id ? { ...r, ...p } : r))
  const groups = new Map<string, PlanDayRow[]>()
  for (const r of editable ? block.rows : sortRows(block.rows)) { const k = r.date || ''; groups.set(k, [...(groups.get(k) ?? []), r]) }
  const start = range?.start?.slice(0, 10)
  const dayNo = (iso: string) => start && iso ? Math.round((Date.parse(iso) - Date.parse(start)) / 86400000) + 1 : null
  const fill = () => {
    if (!range?.start || !range.end) return
    const s = Date.parse(`${range.start.slice(0, 10)}T00:00:00Z`), e = Date.parse(`${range.end.slice(0, 10)}T00:00:00Z`)
    const rows = [...block.rows]
    for (let timer = s; timer <= e && rows.length < 400; timer += 86400000) {
      const iso = new Date(timer).toISOString().slice(0, 10)
      if (!rows.some(r => r.date === iso)) rows.push({ id: planId('day'), date: iso, time: '', place: '', description: '' })
    }
    set(sortRows(rows))
  }
  const add = (date = '') => set([...block.rows, { id: planId('day'), date, time: '', place: '', description: '' }])

  return <div className="pd-days">
    {block.rows.length === 0 && <p className="plan-card-empty">{t('Pusta rozpiska.')} {editable ? t('Dodaj punkt albo utwórz po jednym dniu na cały termin podróży.') : ''}</p>}
    {[...groups.entries()].map(([date, rows]) => <section key={date || 'none'} className="pd-day">
      <header className="pd-day-head">
        <span className="plan-day-no">{dayNo(date) != null && dayNo(date)! > 0 ? t('Dzień {date}', { date: dayNo(date) }) : date ? '' : t('Bez daty')}</span>
        <b>{date ? shortPl(date) : t('Do ustalenia')}</b>
        {editable && <button type="button" className="plan-tool" onClick={() => add(date)}><Plus size={13} /><span>{t('Punkt w tym dniu')}</span></button>}
      </header>
      <ol className="plan-day-items">{rows.map(r => <li key={r.id} className="plan-day-item">
        {editable ? <>
          <div className="plan-day-fields">
            <label className="plan-inline"><CalendarDays size={13} /><input type="date" value={r.date} onChange={e => patch(r.id, { date: e.target.value })} aria-label={t('Data')} /></label>
            <label className="plan-inline"><Clock size={13} /><input type="time" value={r.time} onChange={e => patch(r.id, { time: e.target.value })} aria-label={t('Godzina')} /></label>
            <label className="plan-inline is-grow"><MapPin size={13} /><input value={r.place} placeholder={t('Miejsce lub trasa')} onChange={e => patch(r.id, { place: e.target.value })} aria-label={t('Miejsce')} /></label>
            <button type="button" className="icon-btn plan-row-del" aria-label={t('Usuń punkt')} onClick={() => set(block.rows.filter(x => x.id !== r.id))}><Trash2 size={14} /></button>
          </div>
          <MarkdownField label={t('Co w planie')} placeholder={t('Co w planie? Kliknij, aby opisać')} value={r.description} onChange={v => patch(r.id, { description: v })} />
        </> : <>
          <div className="plan-day-line">{r.time && <time>{r.time}</time>}{r.place && <b>{r.place}</b>}</div>
          {r.description && <MarkdownText text={r.description} className="plan-md" />}
        </>}
      </li>)}</ol>
    </section>)}
    {editable && <div className="plan-card-actions">
      <button type="button" className="plan-add-line" onClick={() => add()}><Plus size={14} />{t('Dodaj punkt')}</button>
      {range?.start && range.end && <button type="button" className="plan-add-line" onClick={fill}><CalendarDays size={14} />{t('Po jednym dniu na cały termin')}</button>}
      <button type="button" className="plan-add-line" onClick={() => set(sortRows(block.rows))}><ArrowUpDown size={14} />{t('Ułóż chronologicznie')}</button>
    </div>}
  </div>
}

/* ── Tabela / wklejony plan ────────────────────────────────────────────── */

export function SheetBlock({ block, editable, onChange, fallbackYear, onReplace, onToDays }: BlockProps<'sheet'> & {
  fallbackYear?: number; onReplace: () => void; onToDays: (rows: PlanDayRow[]) => void
}) {
  const [localView, setLocalView] = useState<Partial<PlanSheetView>>({})
  const sheet = block.sheet
  const view = { ...sheet.view, ...localView }
  return <SheetView sheet={sheet} view={view} editable={editable} fallbackYear={fallbackYear}
    onView={p => editable ? onChange({ ...block, sheet: { ...sheet, view: { ...sheet.view, ...p } } }) : setLocalView(v => ({ ...v, ...p }))}
    onSheet={s => onChange({ ...block, sheet: s })}
    actions={editable ? {
      replace: onReplace,
      toDays: () => {
        const days = sheet.kind === 'table' ? daysFromTable(sheet.cells ?? [], fallbackYear) : daysFromText(sheet.text ?? '', fallbackYear)
        if (!days.length) { window.alert(t('Nie znaleziono dat — nagłówki kolumn/wierszy albo początki linii muszą wyglądać jak 24.07, 24.07.2025 lub 2025-07-24.')); return }
        onToDays(days)
      },
    } : undefined} />
}
