import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Bed, Car, Check, CreditCard, Loader2, Plane, RefreshCw, Save, Train } from 'lucide-react'
import { bulkApi } from '../api/bulk'

type TabId = 'accommodations' | 'flights' | 'car-trips' | 'other-transports' | 'expenses'
type Row = Record<string, any>
type Field = { key: string; label: string; type?: string; width?: number; options?: string[] }

const tabs = [
  { id: 'accommodations' as const, label: 'Noclegi', icon: Bed },
  { id: 'flights' as const, label: 'Loty', icon: Plane },
  { id: 'car-trips' as const, label: 'Samochód', icon: Car },
  { id: 'other-transports' as const, label: 'Transport', icon: Train },
  { id: 'expenses' as const, label: 'Wydatki', icon: CreditCard },
]

const fields: Record<TabId, Field[]> = {
  accommodations: [
    { key: 'name', label: 'Nazwa', width: 210 }, { key: 'city', label: 'Miasto', width: 150 },
    { key: 'checkIn', label: 'Zameldowanie', type: 'datetime-local', width: 190 }, { key: 'checkOut', label: 'Wymeldowanie', type: 'datetime-local', width: 190 },
    { key: 'price', label: 'Cena', type: 'number', width: 105 }, { key: 'currency', label: 'Waluta', width: 85 },
  ],
  flights: [
    { key: 'airline', label: 'Linia', width: 150 }, { key: 'flightNumber', label: 'Numer', width: 100 },
    { key: 'fromCity', label: 'Z', width: 150 }, { key: 'toCity', label: 'Do', width: 150 },
    { key: 'departureTime', label: 'Wylot', type: 'datetime-local', width: 190 }, { key: 'distance', label: 'km', type: 'number', width: 95 },
    { key: 'price', label: 'Cena', type: 'number', width: 100 }, { key: 'currency', label: 'Waluta', width: 85 },
  ],
  'car-trips': [
    { key: 'from', label: 'Z', width: 180 }, { key: 'to', label: 'Do', width: 180 },
    { key: 'date', label: 'Data', type: 'date', width: 140 }, { key: 'distance', label: 'km', type: 'number', width: 100 },
    { key: 'vehicle', label: 'Pojazd', width: 150 }, { key: 'price', label: 'Koszt', type: 'number', width: 100 },
  ],
  'other-transports': [
    { key: 'type', label: 'Typ', width: 135, options: ['train', 'bus', 'ferry', 'metro', 'tram', 'taxi', 'walk', 'mixed', 'other'] },
    { key: 'from', label: 'Z', width: 180 }, { key: 'to', label: 'Do', width: 180 },
    { key: 'departureTime', label: 'Odjazd', type: 'datetime-local', width: 190 }, { key: 'arrivalTime', label: 'Przyjazd', type: 'datetime-local', width: 190 },
    { key: 'distance', label: 'km', type: 'number', width: 90 }, { key: 'operator', label: 'Operator', width: 140 },
  ],
  expenses: [
    { key: 'kind', label: 'Rodzaj', width: 110, options: ['activity', 'purchase'] }, { key: 'name', label: 'Nazwa', width: 220 },
    { key: 'category', label: 'Kategoria', width: 150 }, { key: 'location', label: 'Miejsce', width: 160 },
    { key: 'date', label: 'Data', type: 'date', width: 140 }, { key: 'price', label: 'Cena', type: 'number', width: 100 },
    { key: 'currency', label: 'Waluta', width: 85 },
  ],
}

const loaders: Record<TabId, () => Promise<Row[]>> = {
  accommodations: bulkApi.accommodations, flights: bulkApi.flights, 'car-trips': bulkApi.carTrips,
  'other-transports': bulkApi.otherTransports, expenses: bulkApi.expenses,
}

function normalize(tab: TabId, row: Row): Row {
  if (tab !== 'flights') return { ...row }
  return {
    ...row,
    fromCity: typeof row.from === 'object' ? row.from?.city ?? row.from?.iata ?? '' : row.from ?? '',
    toCity: typeof row.to === 'object' ? row.to?.city ?? row.to?.iata ?? '' : row.to ?? '',
  }
}

function serialize(tab: TabId, row: Row): Row {
  const out = { ...row }
  for (const field of fields[tab]) if (field.type === 'number') out[field.key] = out[field.key] === '' ? undefined : Number(out[field.key])
  if (tab === 'flights') {
    out.from = { ...(typeof out.from === 'object' ? out.from : {}), city: out.fromCity }
    out.to = { ...(typeof out.to === 'object' ? out.to : {}), city: out.toCity }
    delete out.fromCity; delete out.toCity
  }
  return out
}

export default function BulkEditorPage() {
  const queryClient = useQueryClient()
  const [tab, setTab] = useState<TabId>('accommodations')
  const [draft, setDraft] = useState<Row[]>([])
  const [dirty, setDirty] = useState<Set<string>>(new Set())
  const [saved, setSaved] = useState(false)
  const { data = [], isLoading, refetch } = useQuery({ queryKey: ['bulk-grid', tab], queryFn: loaders[tab] })
  useEffect(() => { setDraft(data.map(row => normalize(tab, row))); setDirty(new Set()) }, [data, tab])

  const save = useMutation({
    mutationFn: () => bulkApi.saveGrid(tab, draft.filter(row => dirty.has(`${row.travelId ?? ''}:${row.id}`)).map(row => serialize(tab, row))),
    onSuccess: () => { setDirty(new Set()); setSaved(true); setTimeout(() => setSaved(false), 2200); queryClient.invalidateQueries({ queryKey: ['bulk-grid', tab] }) },
  })
  const currentFields = fields[tab]
  const dirtyCount = dirty.size

  const update = (rowIndex: number, key: string, value: string) => {
    setDraft(rows => rows.map((row, index) => index === rowIndex ? { ...row, [key]: value } : row))
    const row = draft[rowIndex]
    setDirty(set => new Set(set).add(`${row.travelId ?? ''}:${row.id}`))
  }

  const paste = (event: React.ClipboardEvent<HTMLInputElement>, rowIndex: number, fieldIndex: number) => {
    const matrix = event.clipboardData.getData('text').trim().split(/\r?\n/).map(line => line.split('\t'))
    if (matrix.length === 1 && matrix[0].length === 1) return
    event.preventDefault()
    setDraft(rows => {
      const next = rows.map(row => ({ ...row }))
      const nextDirty = new Set(dirty)
      matrix.forEach((cells, r) => cells.forEach((value, c) => {
        const row = next[rowIndex + r]; const field = currentFields[fieldIndex + c]
        if (!row || !field) return
        row[field.key] = value
        nextDirty.add(`${row.travelId ?? ''}:${row.id}`)
      }))
      setDirty(nextDirty)
      return next
    })
  }

  return (
    <div className="sheet-editor-page">
      <div className="sheet-editor-head">
        <div><span>EDYTOR PREMIUM</span><h2>Edytuj jak w arkuszu.</h2><p>Kliknij dowolną komórkę, wklej dane z Excela i zapisz wszystkie zmiany razem.</p></div>
        <div className="sheet-editor-actions"><button onClick={() => refetch()}><RefreshCw /> Odśwież</button><button className="primary" disabled={!dirtyCount || save.isPending} onClick={() => save.mutate()}><Save /> {save.isPending ? 'Zapisywanie…' : `Zapisz zmiany (${dirtyCount})`}</button></div>
      </div>
      <div className="sheet-tabs">{tabs.map(({ id, label, icon: Icon }) => <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}><Icon /> {label}</button>)}</div>
      {saved && <div className="sheet-saved"><Check /> Wszystkie zmiany zostały zapisane.</div>}
      <div className="sheet-wrap">
        {isLoading ? <div className="sheet-empty"><Loader2 className="app-spin" /> Ładowanie danych z podróży…</div> : !draft.length ? <div className="sheet-empty">Brak danych w tej sekcji.</div> : <table className="sheet-grid">
          <thead><tr><th className="sheet-row-no">#</th>{currentFields.map(field => <th key={field.key} style={{ minWidth: field.width }}>{field.label}</th>)}<th style={{ minWidth: 180 }}>Podróż</th></tr></thead>
          <tbody>{draft.map((row, rowIndex) => {
            const key = `${row.travelId ?? ''}:${row.id}`
            return <tr key={key} className={dirty.has(key) ? 'dirty' : ''}><td className="sheet-row-no">{rowIndex + 1}</td>{currentFields.map((field, fieldIndex) => <td key={field.key}>{field.options ? <select value={row[field.key] ?? ''} onChange={e => update(rowIndex, field.key, e.target.value)}>{field.options.map(option => <option key={option}>{option}</option>)}</select> : <input type={field.type ?? 'text'} value={row[field.key] ?? ''} onPaste={e => paste(e, rowIndex, fieldIndex)} onChange={e => update(rowIndex, field.key, e.target.value)} />}</td>)}<td className="sheet-travel">{row.travelName || row.travelId}</td></tr>
          })}</tbody>
        </table>}
      </div>
    </div>
  )
}
