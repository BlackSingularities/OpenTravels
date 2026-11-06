import { useCallback, useEffect, useState } from 'react'
import MarkdownField, { MdToolbar } from './plan/MarkdownField'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { travelsApi } from '../../api/travels'
import { editorApi } from '../../api/editor'
import { queryKeys } from '../../config/queryKeys'
import { useAuthStore } from '../../stores/authStore'
import type { Travel, TravelPlan } from '../../types'
import { CalendarDays, Plus, Save, Pencil, Trash2, BookOpen, Calendar } from 'lucide-react'
import OperationAlert from '../ui/OperationAlert'
import MarkdownText from '../ui/MarkdownText'
import PlanSheets from './plan/PlanSheets'
import type { PastePayload } from './plan/PlanPasteDialog'
import '../../styles/pages/travel-plan.css'

// HTTP LAN hosts do not expose randomUUID; these IDs are only local row keys.
const rowId = () => globalThis.crypto?.randomUUID?.() ?? `plan-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`

const emptyPlan = (): TravelPlan => ({ days: [], notes: '', sheets: [] })

export default function TravelPlanTab({ travelId, editable = false }: { travelId: string; editable?: boolean }) {
  const qc = useQueryClient()
  const { isDemo } = useAuthStore()
  const { data: travel, isLoading, isError } = useQuery<Travel>({
    queryKey: queryKeys.travels.detail(travelId), queryFn: () => travelsApi.get(travelId),
  })
  const [plan, setPlan] = useState<TravelPlan>(emptyPlan)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [pendingPaste, setPendingPaste] = useState<PastePayload | null>(null)
  const clearPendingPaste = useCallback(() => setPendingPaste(null), [])
  const draftKey = `travel-plan-draft:${travelId}`
  useEffect(() => {
    if (!travel || dirty) return
    let draft: TravelPlan | undefined
    if (editable) {
      try { const raw = sessionStorage.getItem(draftKey); if (raw) draft = JSON.parse(raw) } catch { /* storage unavailable */ }
    }
    const loaded = draft ?? travel.plan ?? emptyPlan()
    setPlan({ ...loaded, sheets: loaded.sheets ?? [] })
    if (draft) { setDirty(true); setMessage('Przywrócono niezapisany szkic z tej karty przeglądarki.') }
  }, [travel, dirty, editable, draftKey])
  useEffect(() => {
    if (!editable || !dirty) return
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty, editable])
  useEffect(() => {
    if (!editable) return
    const onPaste = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.closest('input, textarea, select, [contenteditable="true"]') || t.closest('[role="dialog"]'))) return
      const html = e.clipboardData?.getData('text/html') ?? ''
      const text = e.clipboardData?.getData('text/plain') ?? ''
      if (!html.includes('<table') && text.trim().split('\n').length < 2) return
      e.preventDefault(); setPendingPaste({ html, text })
    }
    document.addEventListener('paste', onPaste)
    return () => document.removeEventListener('paste', onPaste)
  }, [editable])
  const update = (next: TravelPlan) => {
    setPlan(next); setDirty(true); setMessage(''); setError('')
    try { sessionStorage.setItem(draftKey, JSON.stringify(next)) } catch { /* manual save still available */ }
  }
  const add = () => update({ ...plan, days: [...plan.days, { id: rowId(), date: '', time: '', place: '', description: '' }] })
  const generateDays = () => {
    if (!travel?.startDate || !travel.endDate) { setError('Najpierw ustaw termin podróży w podstawowych informacjach.'); return }
    const start = new Date(`${travel.startDate.slice(0, 10)}T00:00:00Z`)
    const end = new Date(`${travel.endDate.slice(0, 10)}T00:00:00Z`)
    const count = Math.floor((end.getTime() - start.getTime()) / 86400000) + 1
    if (!Number.isFinite(count) || count < 1 || count > 366) { setError('Uzupełnianie dni wymaga poprawnego terminu do 366 dni.'); return }
    const rows = [...plan.days]
    for (let i = 0; i < count; i++) {
      const date = new Date(start.getTime() + i * 86400000).toISOString().slice(0, 10)
      if (!rows.some(row => row.date === date)) rows.push({ id: rowId(), date, time: '', place: '', description: '' })
    }
    update({ ...plan, days: rows.sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || a.time.localeCompare(b.time)) })
  }
  const save = async () => {
    setSaving(true); setError(''); setMessage('')
    try {
      await editorApi.updatePlan(travelId, plan)
      try { sessionStorage.removeItem(draftKey) } catch { /* storage unavailable */ }
      qc.setQueryData<Travel>(queryKeys.travels.detail(travelId), old => old ? { ...old, plan } : old)
      setDirty(false); setMessage('Plan zapisany.')
      await qc.invalidateQueries({ queryKey: ['travel', travelId] })
      await qc.invalidateQueries({ queryKey: queryKeys.travels.detail(travelId) })
    } catch { setError('Nie udało się zapisać planu. Twoje zmiany pozostały w formularzu — spróbuj ponownie.') }
    finally { setSaving(false) }
  }
  if (isLoading) return <p>Wczytywanie planu…</p>
  if (isError || !travel) return <p role="alert">Nie udało się wczytać planu. Odśwież stronę i spróbuj ponownie.</p>
  const fallbackYear = travel.startDate ? +travel.startDate.slice(0, 4) : undefined
  const onSheets = (sheets: NonNullable<TravelPlan['sheets']>, newDays?: TravelPlan['days']) => {
    if (!newDays?.length) { update({ ...plan, sheets }); return }
    const merged = [...plan.days, ...newDays].sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || a.time.localeCompare(b.time))
    update({ ...plan, sheets, days: merged })
    setMessage(`Dodano ${newDays.length} pozycji do rozpiski dni. Pamiętaj o zapisaniu planu.`)
  }
  const rows = editable ? plan.days : [...plan.days].sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || a.time.localeCompare(b.time))
  return <section className="travel-plan" aria-label="Plan podróży">
    <header className="travel-plan-header">
      <div><h2 className="section-title"><CalendarDays size={21} />Plan podróży</h2><p>Zaplanuj dni i zbierz wszystko, co przyda się przed wyjazdem.</p></div>
      {editable ? <button type="button" className="btn-primary" disabled={saving || !dirty} onClick={save}><Save size={15} />{saving ? 'Zapisywanie…' : 'Zapisz plan'}</button>
        : !isDemo && <Link className="btn-primary" to={`/travel/${travelId}/edit?tab=plan`}><Pencil size={15} />Edytuj plan</Link>}
    </header>
    {message && <OperationAlert tone="success" message={message} />}{error && <OperationAlert tone="danger" message={error} />}
    <fieldset disabled={saving}>
      {(editable || (plan.sheets?.length ?? 0) > 0) && <PlanSheets sheets={plan.sheets ?? []} editable={editable} fallbackYear={fallbackYear}
        pendingPaste={pendingPaste} onPendingPasteHandled={clearPendingPaste} onChange={onSheets} />}
      <section className="travel-plan-panel">
      <div className="travel-plan-header"><div><h3><Calendar size={18} />Rozpiska dni <span className="badge">{rows.length}</span></h3><p>Dodaj kilka punktów jednego dnia lub zostaw datę do ustalenia.</p></div>{editable && <div className="travel-plan-actions">
        <button className="btn-secondary" type="button" onClick={generateDays}><CalendarDays size={15} />Uzupełnij dni z terminu</button>
        <button className="btn-secondary" type="button" onClick={add}><Plus size={15} />Dodaj pozycję</button>
      </div>}</div>
      {rows.length === 0 ? <div className="travel-plan-empty"><span className="travel-plan-empty-icon"><CalendarDays size={28} /></span><h4>Twój plan zaczyna się tutaj</h4><p>Dodaj pierwszy punkt lub utwórz pustą rozpiskę na każdy dzień podróży.</p>{editable && <button className="btn-secondary" type="button" onClick={add}><Plus size={15} />Dodaj pierwszy punkt</button>}</div> : <div className="travel-plan-table"><table>
        <thead><tr><th>Data</th><th>Godzina</th><th>Miejsce / trasa</th><th>Co planuję</th>{editable && <th>Akcje</th>}</tr></thead>
        <tbody>{rows.map((row, index) => <tr key={row.id || index}>
          {(['date', 'time', 'place', 'description'] as const).map(key => <td className="field" key={key} data-label={{date: 'Data', time: 'Godzina', place: 'Miejsce / trasa', description: 'Co planuję'}[key]}>{editable ? key === 'description' ?
            <MarkdownField label={`Co planuję — pozycja ${index + 1}`} placeholder="Kliknij, aby opisać plan dnia (markdown)" value={row[key]} onChange={v => update({ ...plan, days: plan.days.map((r, i) => i === index ? { ...r, [key]: v } : r) })} /> :
            <input aria-label={`${({ date: 'Data', time: 'Godzina', place: 'Miejsce / trasa' })[key]} — pozycja ${index + 1}`} type={key === 'date' || key === 'time' ? key : 'text'} value={row[key]} onChange={e => update({ ...plan, days: plan.days.map((r, i) => i === index ? { ...r, [key]: e.target.value } : r) })} />
            : key === 'description' && row[key] ? <div className="plan-md-field is-readonly"><MarkdownText text={row[key]} className="plan-md" /></div> : row[key] || (key === 'date' ? 'Do ustalenia' : '—')}</td>)}
          {editable && <td><button type="button" className="icon-btn" title="Usuń pozycję" aria-label={`Usuń pozycję ${index + 1}`} onClick={() => update({ ...plan, days: plan.days.filter((_, i) => i !== index) })}><Trash2 size={16} /></button></td>}
        </tr>)}</tbody>
      </table></div>}
      </section>
      <section className="travel-plan-panel"><div className="travel-plan-header"><h3><BookOpen size={18} /><label htmlFor="travel-plan-notes">Notatki i przygotowania</label></h3></div><div className="travel-plan-panel-body field">
      {editable ? <><p>Pomysły, linki, rezerwacje, lista rzeczy do zrobienia — możesz używać Markdown.</p><MdToolbar target={() => document.getElementById('travel-plan-notes') as HTMLTextAreaElement | null} onValue={v => update({ ...plan, notes: v })} /><textarea id="travel-plan-notes" className="travel-plan-notes" value={plan.notes} onChange={e => update({ ...plan, notes: e.target.value })} placeholder="Co warto zobaczyć? Co zarezerwować? Wklej linki i zapisz pomysły…" /></> : plan.notes ? <MarkdownText text={plan.notes} /> : <p>Brak notatek do planu.</p>}
      </div></section>
    </fieldset>
    {editable && dirty && <p role="status">Masz niezapisane zmiany. Użyj przycisku „Zapisz plan”, aby były dostępne na innych urządzeniach.</p>}
  </section>
}
