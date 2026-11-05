import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { travelsApi } from '../../api/travels'
import { editorApi } from '../../api/editor'
import { queryKeys } from '../../config/queryKeys'
import { useAuthStore } from '../../stores/authStore'
import type { Travel, TravelPlan } from '../../types'
import MarkdownText from '../ui/MarkdownText'
import '../../styles/pages/travel-plan.css'

const emptyPlan = (): TravelPlan => ({ days: [], notes: '' })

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
  const draftKey = `travel-plan-draft:${travelId}`
  useEffect(() => {
    if (!travel || dirty) return
    let draft: TravelPlan | undefined
    if (editable) {
      try { const raw = sessionStorage.getItem(draftKey); if (raw) draft = JSON.parse(raw) } catch { /* storage unavailable */ }
    }
    setPlan(draft ?? travel.plan ?? emptyPlan())
    if (draft) { setDirty(true); setMessage('Przywrócono niezapisany szkic z tej karty przeglądarki.') }
  }, [travel, dirty, editable, draftKey])
  useEffect(() => {
    if (!editable || !dirty) return
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty, editable])
  const update = (next: TravelPlan) => {
    setPlan(next); setDirty(true); setMessage(''); setError('')
    try { sessionStorage.setItem(draftKey, JSON.stringify(next)) } catch { /* manual save still available */ }
  }
  const add = () => update({ ...plan, days: [...plan.days, { id: crypto.randomUUID(), date: '', time: '', place: '', description: '' }] })
  const generateDays = () => {
    if (!travel?.startDate || !travel.endDate) return
    const start = new Date(`${travel.startDate.slice(0, 10)}T00:00:00Z`)
    const end = new Date(`${travel.endDate.slice(0, 10)}T00:00:00Z`)
    const count = Math.floor((end.getTime() - start.getTime()) / 86400000) + 1
    if (!Number.isFinite(count) || count < 1 || count > 366) { setError('Uzupełnianie dni wymaga poprawnego terminu do 366 dni.'); return }
    const rows = [...plan.days]
    for (let i = 0; i < count; i++) {
      const date = new Date(start.getTime() + i * 86400000).toISOString().slice(0, 10)
      if (!rows.some(row => row.date === date)) rows.push({ id: crypto.randomUUID(), date, time: '', place: '', description: '' })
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
  const rows = editable ? plan.days : [...plan.days].sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || a.time.localeCompare(b.time))
  return <section className="travel-plan" aria-label="Plan podróży">
    <header className="travel-plan-header">
      <div><h2>Plan podróży</h2><p>Rozpiska dni, pomysły i sprawy do załatwienia. Plan jest osobny od przebiegu podróży i rzeczywistych wydatków.</p></div>
      {editable ? <button type="button" className="btn-primary" disabled={saving || !dirty} onClick={save}>{saving ? 'Zapisywanie…' : 'Zapisz plan'}</button>
        : !isDemo && <Link className="btn-primary" to={`/travel/${travelId}/edit?tab=plan`}>Edytuj plan</Link>}
    </header>
    {message && <p role="status">{message}</p>}{error && <p role="alert">{error}</p>}
    <fieldset disabled={saving}>
      <div className="travel-plan-header"><h3>Rozpiska dni</h3>{editable && <div className="travel-plan-actions">
        <button className="btn-secondary" type="button" onClick={generateDays}>Uzupełnij dni z terminu podróży</button>
        <button className="btn-secondary" type="button" onClick={add}>Dodaj pozycję</button>
      </div>}</div>
      <p>Możesz dodać kilka pozycji na ten sam dzień albo zostawić datę do ustalenia.</p>
      {rows.length === 0 ? <p>Brak rozpiski. Dodaj pierwszy pomysł lub uzupełnij dni z terminu podróży.</p> : <div className="travel-plan-table"><table>
        <thead><tr><th>Data</th><th>Godzina</th><th>Miejsce / trasa</th><th>Co planuję</th>{editable && <th>Akcje</th>}</tr></thead>
        <tbody>{rows.map((row, index) => <tr key={row.id || index}>
          {(['date', 'time', 'place', 'description'] as const).map(key => <td key={key}>{editable ? key === 'description' ?
            <textarea aria-label={`Co planuję — pozycja ${index + 1}`} value={row[key]} onChange={e => update({ ...plan, days: plan.days.map((r, i) => i === index ? { ...r, [key]: e.target.value } : r) })} /> :
            <input aria-label={`${({ date: 'Data', time: 'Godzina', place: 'Miejsce / trasa' })[key]} — pozycja ${index + 1}`} type={key === 'date' || key === 'time' ? key : 'text'} value={row[key]} onChange={e => update({ ...plan, days: plan.days.map((r, i) => i === index ? { ...r, [key]: e.target.value } : r) })} />
            : row[key] || (key === 'date' ? 'Do ustalenia' : '—')}</td>)}
          {editable && <td><button type="button" className="btn-secondary" aria-label={`Usuń pozycję ${index + 1}`} onClick={() => update({ ...plan, days: plan.days.filter((_, i) => i !== index) })}>Usuń</button></td>}
        </tr>)}</tbody>
      </table></div>}
      <h3><label htmlFor="travel-plan-notes">Notatki i przygotowania</label></h3>
      {editable ? <><p>Pomysły, linki, rezerwacje, lista rzeczy do zrobienia — możesz używać Markdown.</p><textarea id="travel-plan-notes" className="travel-plan-notes" value={plan.notes} onChange={e => update({ ...plan, notes: e.target.value })} placeholder={'## Do załatwienia\n- Zarezerwować nocleg\n- Sprawdzić dojazd\n\n## Pomysły i linki\n'} /></> : plan.notes ? <MarkdownText text={plan.notes} /> : <p>Brak notatek do planu.</p>}
    </fieldset>
    {editable && dirty && <p role="status">Masz niezapisane zmiany. Użyj przycisku „Zapisz plan”, aby były dostępne na innych urządzeniach.</p>}
  </section>
}
