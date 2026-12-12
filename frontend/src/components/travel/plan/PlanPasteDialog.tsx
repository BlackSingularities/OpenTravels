import { useEffect, useMemo, useRef, useState } from 'react'
import { ClipboardPaste, Table2, FileText, Palette, Link2, Image as ImageIcon, CalendarDays, Rows3, Sparkles } from '../../icons/symbols'
import AppModal from '../../ui/AppModal'
import type { PlanSheet, TravelPlan } from '../../../types'
import { analyzePaste, daysFromTable, daysFromText, readableInk, sheetFromAnalysis, shortDate, trimGrid, type PasteAnalysis } from './planImport'
import { t, tn } from '../../../i18n'

export interface PastePayload { html: string; text: string }

interface Props {
  initial?: PastePayload
  replacing?: PlanSheet
  fallbackYear?: number
  onClose: () => void
  onSubmit: (sheet: PlanSheet, days: TravelPlan['days']) => void
}

const SOURCE_LABEL: Record<PasteAnalysis['source'], string> = {
  html: t('Arkusz (Excel / Google Sheets) — z formatowaniem'),
  tsv: t('Tabela rozdzielana tabulatorami'),
  csv: t('Tabela CSV (średniki)'),
  text: t('Tekst / terminarz'),
}

export default function PlanPasteDialog({ initial, replacing, fallbackYear, onClose, onSubmit }: Props) {
  const [payload, setPayload] = useState<PastePayload | null>(initial ?? null)
  const [typed, setTyped] = useState('')
  const [force, setForce] = useState<'table' | 'text' | undefined>(undefined)
  const [title, setTitle] = useState(replacing?.title ?? '')
  const [titleTouched, setTitleTouched] = useState(!!replacing)
  const [headerRow, setHeaderRow] = useState(replacing?.view.headerRow ?? true)
  const [headerCol, setHeaderCol] = useState(replacing?.view.headerCol ?? true)
  const [colors, setColors] = useState(true)
  const [dropEmpty, setDropEmpty] = useState(false)
  const [toDays, setToDays] = useState(false)
  const areaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => { if (!payload) areaRef.current?.focus() }, [payload])

  const analysis = useMemo(() => payload ? analyzePaste(payload.html, payload.text, force) : null, [payload, force])
  useEffect(() => { if (analysis && !titleTouched) setTitle(analysis.suggestedTitle) }, [analysis, titleTouched])
  useEffect(() => { if (analysis?.kind === 'table' && !replacing) setHeaderCol(analysis.suggestHeaderCol) }, [analysis, replacing])

  const previewCells = useMemo(() => analysis?.kind === 'table' ? (dropEmpty ? trimGrid(analysis.cells, true) : analysis.cells) : [], [analysis, dropEmpty])
  const days = useMemo(() => {
    if (!analysis) return []
    return analysis.kind === 'table' ? daysFromTable(previewCells, fallbackYear, analysis.dateOrder) : daysFromText(analysis.text, fallbackYear)
  }, [analysis, previewCells, fallbackYear])

  const onPaste = (e: React.ClipboardEvent) => {
    const html = e.clipboardData.getData('text/html')
    const text = e.clipboardData.getData('text/plain')
    if (!html && !text) return
    e.preventDefault()
    setForce(undefined)
    setPayload({ html, text })
  }

  const submit = () => {
    if (!analysis) return
    const sheet = sheetFromAnalysis(analysis, { title, headerRow, headerCol, colors, dropEmpty })
    if (replacing) { sheet.id = replacing.id; sheet.createdAt = replacing.createdAt; sheet.updatedAt = new Date().toISOString() }
    onSubmit(sheet, toDays ? days : [])
  }

  const s = analysis?.stats
  const shownRows = previewCells.slice(0, 9)
  const shownCols = Math.min(previewCells[0]?.length ?? 0, 10)

  return <AppModal onClose={onClose} maxWidth={920} icon={<ClipboardPaste size={18} />}
    title={replacing ? t('Zastąp „{title}”', { title: replacing.title }) : t('Wklej plan')}
    subtitle={t('Tabela z Excela, Google Sheets, Numbers, tekst z notatek — wszystko zostaje tylko w planie tej podróży.')}
    bodyClassName="plan-paste-body"
    actions={<>
      <button type="button" className="btn-secondary" onClick={onClose}>{t('Anuluj')}</button>
      {payload && <button type="button" className="btn-secondary" onClick={() => { setPayload(null); setTyped(''); setForce(undefined); setTitleTouched(!!replacing) }}>{t('Wklej inne')}</button>}
      <button type="button" className="btn-primary" disabled={!analysis || (analysis.kind === 'table' ? !previewCells.length : !analysis.text.trim())} onClick={submit}>
        <ClipboardPaste size={15} />{replacing ? t('Zastąp') : t('Dodaj do planu')}{toDays && days.length ? ` ${t('+ {days} dni', { days: days.length })}` : ''}
      </button>
    </>}>
    {!payload ? <div className="plan-paste-drop">
      <textarea ref={areaRef} className="plan-paste-area" value={typed} onChange={e => setTyped(e.target.value)} onPaste={onPaste}
        aria-label={t('Miejsce na wklejenie planu')} placeholder={t('Zaznacz komórki w arkuszu, skopiuj (Ctrl+C) i wklej tutaj (Ctrl+V).\n\nMożesz też wkleić lub wpisać tekst, np.:\n17.07 Kraków −1¦PKP → Wenecja 1¦NOC\n18.07 Wenecja\n\nPrzejazdy\n1¦PKP 05:40-08:58, PKP Intercity, 89,04 zł')} />
      <div className="plan-paste-hints">
        <span><Table2 size={14} />{t('Kolory, scalone komórki, linki i obrazki z arkusza są zachowywane')}</span>
        <span><CalendarDays size={14} />{t('Daty w nagłówkach lub na początku linii można przenieść do rozpiski dni')}</span>
        <span><Sparkles size={14} />{t('Odnośniki „1¦PKP” w terminarzu łączą się z listą przejazdów i noclegów')}</span>
      </div>
      {typed.trim() && <button type="button" className="btn-secondary" onClick={() => setPayload({ html: '', text: typed })}>{t('Analizuj wpisany tekst')}</button>}
    </div> : analysis && <div className="plan-paste-result">
      <div className="plan-paste-detect">
        <span className="plan-chip plan-chip--accent">{analysis.kind === 'table' ? <Table2 size={14} /> : <FileText size={14} />}{SOURCE_LABEL[analysis.source]}</span>
        {analysis.kind === 'table' ? <span className="plan-chip"><Rows3 size={14} />{s!.rows} × {s!.cols} · {s!.filled} {t('wypełnionych')}</span> : <span className="plan-chip"><Rows3 size={14} />{s!.rows} {t('linii')}</span>}
        {!!s!.colored && <span className="plan-chip"><Palette size={14} />{s!.colored} {t('kolorowych')}</span>}
        {!!s!.links && <span className="plan-chip"><Link2 size={14} />{s!.links} {tn(s!.links, 'link', 'linki', 'linków')}</span>}
        {!!s!.images && <span className="plan-chip"><ImageIcon size={14} />{s!.images} {tn(s!.images, 'obraz', 'obrazy', 'obrazów')}</span>}
        {!!s!.droppedImages && <span className="plan-chip" title={t('Excel kopiuje obrazki jako pliki tymczasowe na dysku — przeglądarka nie ma do nich dostępu. Wstaw je potem ręcznie w komórce.')}><ImageIcon size={14} />{s!.droppedImages} {t('obrazów pominiętych')}</span>}
        {!!(analysis.kind === 'table' ? s!.dateCells : s!.dateLines) && <span className="plan-chip"><CalendarDays size={14} />{analysis.kind === 'table' ? s!.dateCells : s!.dateLines} {t('dat')}</span>}
        {!!s!.refs && <span className="plan-chip"><Sparkles size={14} />{s!.refs} {t('odnośników')}</span>}
        <div className="plan-seg" role="group" aria-label={t('Interpretacja wklejki')}>
          <button type="button" aria-pressed={analysis.kind === 'table'} onClick={() => setForce('table')}>{t('Tabela')}</button>
          <button type="button" aria-pressed={analysis.kind === 'text'} onClick={() => setForce('text')}>{t('Tekst')}</button>
        </div>
      </div>

      <div className="plan-paste-form">
        <label className="field"><span>{t('Nazwa')}</span><input value={title} onChange={e => { setTitle(e.target.value); setTitleTouched(true) }} placeholder={t('np. Kanada i USA — rozpiska')} /></label>
        <div className="plan-paste-options">
          {analysis.kind === 'table' && <>
            <label className="plan-check"><input type="checkbox" checked={headerRow} onChange={e => setHeaderRow(e.target.checked)} />{t('Pierwszy wiersz to nagłówek')}</label>
            <label className="plan-check"><input type="checkbox" checked={headerCol} onChange={e => setHeaderCol(e.target.checked)} />{t('Pierwsza kolumna to etykiety')}</label>
            {!!s!.colored && <label className="plan-check"><input type="checkbox" checked={colors} onChange={e => setColors(e.target.checked)} />{t('Zachowaj kolory arkusza')}</label>}
            <label className="plan-check"><input type="checkbox" checked={dropEmpty} onChange={e => setDropEmpty(e.target.checked)} />{t('Usuń puste wiersze i kolumny')}</label>
          </>}
          {days.length > 0 && !replacing && <label className="plan-check plan-check--accent"><input type="checkbox" checked={toDays} onChange={e => setToDays(e.target.checked)} />{t('Dodaj też')} {days.length} {tn(days.length, 'dzień', 'dni', 'dni')} {t('do rozpiski (')}{shortDate(days[0].date)} – {shortDate(days[days.length - 1].date)}{analysis.dateOrder === 'md' ? t(', daty miesiąc.dzień') : ''})</label>}
        </div>
      </div>

      <div className="plan-paste-preview" aria-label={t('Podgląd')}>
        {analysis.kind === 'table' ? <table><tbody>{shownRows.map((row, r) => <tr key={r}>{row.slice(0, shownCols).map((cell, c) => {
          if (cell.x) return <td key={c} className="is-covered" />
          const head = (headerRow && r === 0) || (headerCol && c === 0)
          const style = colors && cell.bg ? { background: cell.bg, color: readableInk(cell.bg, cell.fg) } : undefined
          return <td key={c} className={head ? 'is-head' : undefined} style={style}>{cell.img ? <img className="plan-paste-thumb" src={cell.img} alt="" loading="lazy" /> : null}{cell.v.length > 80 ? `${cell.v.slice(0, 80)}…` : cell.v}</td>
        })}</tr>)}</tbody></table>
          : <pre>{analysis.text.split('\n').slice(0, 14).join('\n')}{analysis.text.split('\n').length > 14 ? '\n…' : ''}</pre>}
        {analysis.kind === 'table' && (previewCells.length > shownRows.length || (previewCells[0]?.length ?? 0) > shownCols) &&
          <p className="plan-paste-more">{t('Podgląd pokazuje')} {shownRows.length} z {previewCells.length} {t('wierszy i')} {shownCols} z {previewCells[0]?.length} {t('kolumn.')}</p>}
      </div>
    </div>}
  </AppModal>
}
