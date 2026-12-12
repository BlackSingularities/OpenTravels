import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Bed, Check, CreditCard, Loader2, RefreshCw, Save } from '../components/icons/symbols'
import { Car, Plane, Train } from '../components/icons/vehicleIcons'
import { bulkApi } from '../api/bulk'
import { t } from '../i18n'

type TabId = 'accommodations' | 'flights' | 'car-trips' | 'other-transports' | 'expenses'
type Row = Record<string, any>
type Field = { key: string; label: string; type?: string; width?: number; options?: string[] }

const tabs = [
  { id: 'accommodations' as const, label: t('Noclegi'), icon: Bed },
  { id: 'flights' as const, label: t('Loty'), icon: Plane },
  { id: 'car-trips' as const, label: t('Samochód'), icon: Car },
  { id: 'other-transports' as const, label: t('Transport'), icon: Train },
  { id: 'expenses' as const, label: t('Wydatki'), icon: CreditCard },
]

const fields: Record<TabId, Field[]> = {
  accommodations: [
    { key: 'name', label: t('Nazwa'), width: 210 }, { key: 'city', label: t('Miasto'), width: 150 },
    { key: 'checkIn', label: t('Zameldowanie'), type: 'datetime-local', width: 190 }, { key: 'checkOut', label: t('Wymeldowanie'), type: 'datetime-local', width: 190 },
    { key: 'price', label: t('Cena'), type: 'number', width: 105 }, { key: 'currency', label: t('Waluta'), width: 85 },
  ],
  flights: [
    { key: 'airline', label: t('Linia'), width: 150 }, { key: 'flightNumber', label: t('Numer'), width: 100 },
    { key: 'fromCity', label: 'Z', width: 150 }, { key: 'toCity', label: 'Do', width: 150 },
    { key: 'departureTime', label: t('Wylot'), type: 'datetime-local', width: 190 }, { key: 'distance', label: 'km', type: 'number', width: 95 },
    { key: 'price', label: t('Cena'), type: 'number', width: 100 }, { key: 'currency', label: t('Waluta'), width: 85 },
  ],
  'car-trips': [
    { key: 'from', label: 'Z', width: 180 }, { key: 'to', label: 'Do', width: 180 },
    { key: 'date', label: t('Data'), type: 'date', width: 140 }, { key: 'distance', label: 'km', type: 'number', width: 100 },
    { key: 'vehicle', label: t('Pojazd'), width: 150 }, { key: 'price', label: t('Koszt'), type: 'number', width: 100 },
  ],
  'other-transports': [
    { key: 'type', label: t('Typ'), width: 135, options: ['train', 'bus', 'ferry', 'metro', 'tram', 'taxi', 'walk', 'mixed', 'other'] },
    { key: 'from', label: 'Z', width: 180 }, { key: 'to', label: 'Do', width: 180 },
    { key: 'departureTime', label: t('Odjazd'), type: 'datetime-local', width: 190 }, { key: 'arrivalTime', label: t('Przyjazd'), type: 'datetime-local', width: 190 },
    { key: 'distance', label: 'km', type: 'number', width: 90 }, { key: 'operator', label: t('Operator'), width: 140 },
  ],
  expenses: [
    { key: 'kind', label: t('Rodzaj'), width: 110, options: ['activity', 'purchase'] }, { key: 'name', label: t('Nazwa'), width: 220 },
    { key: 'category', label: t('Kategoria'), width: 150 }, { key: 'location', label: t('Miejsce'), width: 160 },
    { key: 'date', label: t('Data'), type: 'date', width: 140 }, { key: 'price', label: t('Cena'), type: 'number', width: 100 },
    { key: 'currency', label: t('Waluta'), width: 85 },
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
      <div className="sheet-editor-head" style={{ justifyContent: 'flex-end' }}>
        <div className="sheet-editor-actions"><button onClick={() => refetch()}><RefreshCw /> {t('Odśwież')}</button><button className="primary" disabled={!dirtyCount || save.isPending} onClick={() => save.mutate()}><Save /> {save.isPending ? t('Zapisywanie…') : t('Zapisz zmiany ({dirtyCount})', { dirtyCount })}</button></div>
      </div>
      <div className="sheet-tabs">{tabs.map(({ id, label, icon: Icon }) => <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}><Icon /> {label}</button>)}</div>
      {saved && <div className="sheet-saved"><Check /> {t('Wszystkie zmiany zostały zapisane.')}</div>}
      <div className="sheet-wrap">
        {isLoading ? <div className="sheet-empty"><Loader2 className="app-spin" /> {t('Ładowanie danych z podróży…')}</div> : !draft.length ? <div className="sheet-empty">{t('Brak danych w tej sekcji.')}</div> : <table className="sheet-grid">
          <thead><tr><th className="sheet-row-no">#</th>{currentFields.map(field => <th key={field.key} style={{ minWidth: field.width }}>{field.label}</th>)}<th style={{ minWidth: 180 }}>{t('Podróż')}</th></tr></thead>
          <tbody>{draft.map((row, rowIndex) => {
            const key = `${row.travelId ?? ''}:${row.id}`
            return <tr key={key} className={dirty.has(key) ? 'dirty' : ''}><td className="sheet-row-no">{rowIndex + 1}</td>{currentFields.map((field, fieldIndex) => <td key={field.key}>{field.options ? <select value={row[field.key] ?? ''} onChange={e => update(rowIndex, field.key, e.target.value)}>{field.options.map(option => <option key={option} value={option}>{t(option)}</option>)}</select> : <input type={field.type ?? 'text'} value={row[field.key] ?? ''} onPaste={e => paste(e, rowIndex, fieldIndex)} onChange={e => update(rowIndex, field.key, e.target.value)} />}</td>)}<td className="sheet-travel">{row.travelName || row.travelId}</td></tr>
          })}</tbody>
        </table>}
      </div>
    </div>
  )
}
