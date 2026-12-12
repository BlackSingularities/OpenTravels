import { useMemo } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { expenseItemsApi, travelsApi } from '../api/index'
import { editorApi } from '../api/editor'
import { confirm } from '../components/ui/confirm'
import { queryKeys } from '../config/queryKeys'
import { ATTRACTION_SUBCATEGORY_LABELS } from '../config/constants'
import { formatCurrency, formatDate, formatPriceWithPln } from '../utils/formatters'
import { imgUrl } from '../utils/imageUrl'
import { fetchAllPages } from '../utils/fetchAllPages'
import { getLinkedTransports } from '../utils/linkedTransports'
import { useUIStore } from '../stores/uiStore'
import { useEntityModal } from '../stores/entityModalStore'
import { useTopBarSlot } from '../hooks/useTopBarSlot'
import AppIcon from '../components/icons/AppIcon'
import RegistryList, { byDateAsc, byDateDesc, byNumberDesc, type RegistryColumn } from '../components/registry/RegistryList'
import { ItemIcon, categoryLabel } from '../components/expenses/ExpenseItemModal'
import { locale, t } from '../i18n'
import { MAIN } from '../config/currency'

/** Activities and purchases (the unified expense-items table, `kind`). */

const isFood = (i: any) => ['jedzenie', 'food', 'restauracja'].includes(String(i.category ?? '').toLowerCase())
/** Same hues as the journey: food green, purchases violet, everything else amber. */
const tone = (i: any) => (isFood(i) ? 'var(--cat-food)' : i.kind === 'purchase' ? 'var(--cat-shopping)' : 'var(--cat-activity)')
const pln = (i: any): number | null => {
  const v = Number(i.pricePln ?? (String(i.currency || MAIN).toUpperCase() === MAIN ? i.price : NaN))
  return Number.isFinite(v) && v > 0 ? v : null
}
const thumb = (i: any): string | undefined => {
  const p = i.photoItems?.[0]
  return imgUrl(i.thumbnailPath || i.imagePath || p?.thumbnailPath || p?.imagePath || i.photoUrls?.[0]) || undefined
}
/** Category as shown on chips, tiles and the table — one wording everywhere. */
const catName = (i: any): string => {
  const c = categoryLabel(i)
  return c ? c.charAt(0).toUpperCase() + c.slice(1) : i.kind === 'purchase' ? t('Zakupy') : t('Aktywności')
}
const subLabel = (i: any) => (i.subcategory ? t(ATTRACTION_SUBCATEGORY_LABELS[i.subcategory] ?? i.subcategory) : '')

function ItemTile({ item, onOpen }: { item: any; onOpen: () => void }) {
  const img = thumb(item)
  const linked = item.kind === 'activity' ? getLinkedTransports(item) : []
  const place = item.kind === 'purchase' ? item.shop || item.location : item.location || item.address
  const photos = (item.photoItems?.length ?? 0) + (item.photoUrls?.length ?? 0)
  return (
    <button type="button" className={`reg-tile item-tile${img ? ' has-img' : ''}`} style={{ '--tone': tone(item) } as React.CSSProperties} onClick={onOpen}>
      <span className="reg-tile-head">
        <span className="reg-kind"><ItemIcon kind={item.kind} category={item.category} size={14} />{catName(item)}</span>
        {subLabel(item) && <span className="reg-aside">{subLabel(item)}</span>}
        {item.date && <time className="reg-date">{formatDate(item.date, 'd MMM yyyy')}</time>}
      </span>

      <span className="item-body">
        <span className="item-main">
          <span className="reg-title">{item.name}</span>
          {place && <span className="reg-fact"><AppIcon name={item.kind === 'purchase' ? 'store' : 'pin'} size={12} />{place}</span>}
          {typeof item.description === 'string' && item.description !== item.name && <span className="reg-text">{item.description.replace(/[#*_>`]/g, '')}</span>}
        </span>
        {img && <span className="item-thumb"><img src={img} alt="" loading="lazy" /></span>}
      </span>

      {(linked.length > 0 || photos > 1 || item.recipient || item.model3dPath) && (
        <span className="reg-facts">
          {linked.length > 0 && <span className="reg-fact"><AppIcon name="route" size={12} />{linked.length === 1 ? t('z transportem') : t('{linked} transporty', { linked: linked.length })}</span>}
          {photos > 1 && <span className="reg-fact"><AppIcon name="camera" size={12} />{photos} {t('zdjęć')}</span>}
          {item.recipient && <span className="reg-fact"><AppIcon name="people" size={12} />{t('dla:')} {item.recipient}</span>}
          {item.model3dPath && <span className="reg-fact"><AppIcon name="layers" size={12} />{t('model 3D')}</span>}
        </span>
      )}

      <span className="reg-tile-foot">
        {item.travelName && <span className="reg-fact reg-trip"><AppIcon name="trips" size={12} />{item.travelName}</span>}
        {item.price > 0 && (
          <span className={`reg-price num${item.sharedCost ? ' is-muted' : ''}`} title={item.sharedCost ? t('Koszt wspólny z transportem') : undefined}>
            {formatPriceWithPln(item.price, item.currency, item.pricePln)}
          </span>
        )}
      </span>
    </button>
  )
}

export default function AttractionsPage() {
  const slot = useTopBarSlot()
  const layout = useUIStore(s => s.attractionsLayout)
  const { openEntity, closeEntity } = useEntityModal()
  const queryClient = useQueryClient()

  const { data: items = [], isLoading } = useQuery({
    queryKey: queryKeys.expenseItems.all({ all: true }),
    queryFn: () => fetchAllPages<any>(expenseItemsApi.list),
  })
  const { data: travels = [] } = useQuery({ queryKey: queryKeys.travels.all(), queryFn: () => travelsApi.list() })

  const handleDelete = async (item: any) => {
    if (!item.id) return
    if (!(await confirm(t('Usunąć "{name}"?', { name: item.name })))) return
    try {
      await editorApi.deleteExpenseItem(item.id)
      closeEntity()
      void queryClient.invalidateQueries({ queryKey: queryKeys.expenseItems.all() })
      if (item.travelId) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.travels.timeline(item.travelId) })
        void queryClient.invalidateQueries({ queryKey: queryKeys.travels.expenseItems(item.travelId) })
        void queryClient.invalidateQueries({ queryKey: queryKeys.travels.expenses(item.travelId) })
      }
    } catch {
      alert(t('Błąd podczas usuwania.'))
    }
  }
  const open = (item: any) => openEntity({ kind: item.kind === 'purchase' ? 'purchase' : 'activity', record: item, onDelete: handleDelete })

  const chips = useMemo(() => {
    const seen = new Map<string, any>()
    for (const i of items as any[]) {
      const label = catName(i)
      if (!seen.has(label)) seen.set(label, i)
    }
    return [...seen.entries()]
      .map(([label, sample]) => ({
        key: label, label, color: tone(sample),
        icon: <ItemIcon kind={sample.kind} category={sample.category} size={13} />,
        match: (i: any) => catName(i) === label,
      }))
      .sort((a, b) => (items as any[]).filter(b.match).length - (items as any[]).filter(a.match).length)
  }, [items])

  const countries = [...new Set((items as any[]).map(i => i.country).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, locale))

  const columns: RegistryColumn<any>[] = [
    { label: t('Rodzaj'), cell: i => <span className="reg-kind" style={{ '--tone': tone(i) } as React.CSSProperties}><ItemIcon kind={i.kind} category={i.category} size={13} />{catName(i)}</span> },
    { label: t('Nazwa'), cell: i => <><strong>{i.name}</strong>{subLabel(i) && <span className="reg-table-sub">{subLabel(i)}</span>}</> },
    { label: t('Miejsce'), cell: i => (i.kind === 'purchase' ? i.shop || i.location : i.location) || '—' },
    { label: t('Data'), cell: i => (i.date ? formatDate(i.date, 'd MMM yyyy') : '—') },
    { label: t('Podróż'), cell: i => i.travelName || '—' },
    { label: t('Cena'), num: true, cell: i => (i.price > 0 ? formatPriceWithPln(i.price, i.currency, i.pricePln) : '—') },
  ]

  return (
    <div className="page-container" style={{ maxWidth: 'none' }}>
      <RegistryList<any>
        items={items as any[]}
        isLoading={isLoading}
        itemKey={i => String(i.id)}
        dateOf={i => String(i.date ?? '').slice(0, 10)}
        searchText={i => [i.name, i.location, i.address, i.shop, i.country, i.description, i.travelName, catName(i), subLabel(i)].filter(Boolean).join(' ')}
        searchPlaceholder={t('Nazwa, miejsce, sklep…')}
        statsLabel={t('Podsumowanie aktywności i zakupów')}
        statsSlot={slot}
        stats={list => {
          const sum = list.reduce((s, i) => s + (i.sharedCost ? 0 : pln(i) ?? 0), 0)
          return [
            { icon: 'attraction', label: t('Aktywności'), value: list.filter(i => i.kind === 'activity').length },
            { icon: 'gift', label: t('Zakupów'), value: list.filter(i => i.kind === 'purchase').length },
            { icon: 'wallet', label: t('Wydano'), value: formatCurrency(Math.round(sum)) },
            { icon: 'expense', label: t('Średnio'), value: list.length ? formatCurrency(Math.round(sum / list.length)) : '—' },
            { icon: 'countries', label: t('Krajów'), value: new Set(list.map(i => i.country).filter(Boolean)).size },
            { icon: 'trips', label: t('Podróży'), value: new Set(list.map(i => i.travelId).filter(Boolean)).size },
          ]
        }}
        groupSummary={list => {
          const sum = list.reduce((s, i) => s + (i.sharedCost ? 0 : pln(i) ?? 0), 0)
          return `${list.length}${sum ? ` · ${formatCurrency(Math.round(sum))}` : ''}`
        }}
        chips={chips}
        selects={[
          { key: 'kind', label: t('Rodzaj'), all: t('Aktywności i zakupy'), options: [{ value: 'activity', label: t('Tylko aktywności') }, { value: 'purchase', label: t('Tylko zakupy') }], value: i => i.kind },
          { key: 'travel', label: t('Podróż'), all: t('Wszystkie podróże'), options: (travels as any[]).map(entry => ({ value: String(entry.id), label: entry.name })), value: i => (i.travelId != null ? String(i.travelId) : undefined) },
          { key: 'country', label: t('Kraj'), all: t('Wszystkie kraje'), options: countries.map(c => ({ value: c, label: c })), value: i => i.country },
        ]}
        sorts={[
          { value: 'new', label: t('Najnowsze'), compare: byDateDesc(i => String(i.date ?? '')), byDate: true },
          { value: 'old', label: t('Najstarsze'), compare: byDateAsc(i => String(i.date ?? '')), byDate: true },
          { value: 'price', label: t('Najdroższe'), compare: byNumberDesc(pln) },
          { value: 'name', label: t('Nazwa A–Z'), compare: (a, b) => String(a.name).localeCompare(String(b.name), 'pl') },
        ]}
        ranges={[
          { key: 'date', label: t('Data'), kind: 'date', value: i => i.date },
          { key: 'pln', label: MAIN, kind: 'number', value: pln },
        ]}
        layout={layout}
        tile={i => <ItemTile item={i} onOpen={() => open(i)} />}
        columns={columns}
        onOpen={open}
        tileMin={300}
        empty={{ icon: 'attraction', title: t('Brak aktywności i zakupów') }}
      />
    </div>
  )
}
