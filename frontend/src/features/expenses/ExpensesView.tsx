import { formatCurrency, formatDate } from '../../utils/formatters'
import { EXPENSE_CATEGORIES, normalizeTransportType, transportTypeLabel } from '../../config/constants'
import { getTransportIcon } from '../../utils/transportIcons'
import { imgUrl } from '../../utils/imageUrl'
import { useUIStore } from '../../stores/uiStore'
import { useEntityModal, entityFromExpense } from '../../stores/entityModalStore'
import AppIcon, { type AppIconName } from '../../components/icons/AppIcon'
import RegistryList, { byDateAsc, byDateDesc, byNumberDesc, type RegistryColumn, type RegistrySort } from '../../components/registry/RegistryList'
import { t } from '../../i18n'
import { MAIN } from '../../config/currency'

/**
 * Wydatki: every priced record (stays, transport, activities, purchases) as one
 * money list — the same view in the Wydatki registry and in a travel's Wydatki
 * tab. A row opens its source record's own modal, whatever its kind.
 */

interface Cat { label: string; tone: string; icon: AppIconName }

// same hues as the journey (--cat-* tokens)
const CATS: Record<string, Cat> = {
  transport: { label: t('Transport'), tone: 'var(--cat-transport)', icon: 'route' },
  zakwaterowanie: { label: t('Noclegi'), tone: 'var(--cat-stay)', icon: 'hotel' },
  jedzenie: { label: t('Jedzenie'), tone: 'var(--cat-food)', icon: 'food' },
  atrakcje: { label: t('Atrakcje'), tone: 'var(--cat-activity)', icon: 'attraction' },
  zakupy: { label: t('Zakupy'), tone: 'var(--cat-shopping)', icon: 'gift' },
  inne: { label: t('Inne'), tone: 'var(--ink-4)', icon: 'expense' },
}
const catKey = (e: any) => (e.category === 'pamiątki' ? 'zakupy' : CATS[e.category] ? e.category : 'inne')
const cat = (e: any): Cat => CATS[catKey(e)] ?? { label: EXPENSE_CATEGORIES[e.category]?.label ?? t('Inne'), tone: 'var(--ink-4)', icon: 'expense' }

// transport rows are named "Lot …", "Pociąg: …" by the aggregator — the source record says it better
const TRANSPORT_PREFIX = /^(Lot |[A-ZĄĆĘŁŃÓŚŹŻa-ząćęłńóśźż ]+: )/
const SOURCE_LABEL: Record<string, string> = { accommodation: t('Nocleg'), flight: t('Lot'), car: t('Samochód'), activity: t('Aktywność'), purchase: t('Zakup') }

function source(e: any): { label: string; mode?: string } {
  if (e._source === 'transport') {
    const mode = normalizeTransportType(e.sourceRecord?.type)
    return { label: transportTypeLabel(mode), mode }
  }
  if (e._source === 'flight' || e._source === 'car') return { label: SOURCE_LABEL[e._source], mode: e._source }
  return { label: SOURCE_LABEL[e._source] ?? '' }
}
const title = (e: any) => (e.category === 'transport' ? String(e.name).replace(TRANSPORT_PREFIX, '') : e.name)
const pln = (e: any): number => Number(e.amountPln ?? (e.currency === MAIN ? e.amount : 0)) || 0
const thumb = (e: any) => imgUrl(e.thumbnailPath || e.imagePath) || undefined

function KindIcon({ e, size }: { e: any; size: number }) {
  const s = source(e)
  if (s.mode) { const Icon = getTransportIcon(s.mode); return <Icon size={size} /> }
  return <AppIcon name={cat(e).icon} size={size} />
}

function ExpenseTile({ e, travelName, onOpen }: { e: any; travelName?: string; onOpen: () => void }) {
  const c = cat(e)
  const s = source(e)
  const img = thumb(e)
  const foreign = e.currency && e.currency !== MAIN
  return (
    <button type="button" className="reg-tile exp-tile" style={{ '--tone': c.tone } as React.CSSProperties} onClick={onOpen}>
      <span className="reg-tile-head">
        <span className="reg-kind"><KindIcon e={e} size={14} />{c.label}</span>
        {s.mode && <span className="reg-aside">{s.label}</span>}
        {e.date && <time className="reg-date">{formatDate(e.date, 'd MMM yyyy')}</time>}
      </span>

      <span className="item-body">
        <span className="item-main">
          <span className="reg-title">{title(e)}</span>
          {e.location && <span className="reg-fact"><AppIcon name="pin" size={12} />{e.location}</span>}
        </span>
        {img && <span className="item-thumb"><img src={img} alt="" loading="lazy" /></span>}
      </span>

      <span className="reg-tile-foot">
        {travelName && <span className="reg-fact reg-trip"><AppIcon name="trips" size={12} />{travelName}</span>}
        <span className="reg-price num exp-amount">
          {formatCurrency(pln(e) || e.amount, pln(e) ? MAIN : e.currency)}
          {foreign && pln(e) > 0 && <small>{formatCurrency(e.amount, e.currency)}</small>}
        </span>
      </span>
    </button>
  )
}

export default function ExpensesView({ expenses, isLoading, travels, inline = false, chronological = false }: {
  expenses: any[]
  isLoading: boolean
  /** All travels: names on the tiles plus the travel filter (the registry). Left out in a trip's tab. */
  travels?: Array<{ id: string | number; name: string }>
  /** In a trip's tab: figures and filters above the list (the top bar holds the trip). */
  inline?: boolean
  /** Oldest first (a trip reads in order). */
  chronological?: boolean
}) {
  const layout = useUIStore(s => s.expensesLayout)
  const openEntity = useEntityModal(s => s.openEntity)
  const travelNames = new Map((travels ?? []).map(entry => [String(entry.id), entry.name]))
  const travelName = (e: any) => travelNames.get(String(e.travelId))

  const open = (e: any) => {
    const entity = entityFromExpense(e)
    if (entity) openEntity({ ...entity, travelId: e.travelId, travelName: travelName(e) })
  }

  const chips = Object.entries(CATS).map(([k, c]) => ({
    key: k, label: c.label, color: c.tone, icon: <AppIcon name={c.icon} size={13} />, match: (e: any) => catKey(e) === k,
  }))
  const methods = [...new Set(expenses.map(e => e.paymentMethod).filter(Boolean) as string[])].sort()

  const columns: RegistryColumn<any>[] = [
    { label: t('Kategoria'), cell: e => <span className="reg-kind" style={{ '--tone': cat(e).tone } as React.CSSProperties}><KindIcon e={e} size={13} />{cat(e).label}</span> },
    { label: t('Nazwa'), cell: e => <><strong>{title(e)}</strong>{source(e).label && <span className="reg-table-sub">{source(e).label}</span>}</> },
    { label: t('Data'), cell: e => (e.date ? formatDate(e.date, 'd MMM yyyy') : '—') },
    { label: t('Miejsce'), cell: e => e.location || '—' },
    ...(travels ? [{ label: t('Podróż'), cell: (e: any) => travelName(e) || '—' }] : []),
    { label: t('Kwota'), num: true, cell: e => formatCurrency(pln(e) || e.amount, pln(e) ? MAIN : e.currency) },
  ]

  const newest: RegistrySort<any> = { value: 'new', label: t('Najnowsze'), compare: byDateDesc(e => String(e.date ?? '')), byDate: true }
  const oldest: RegistrySort<any> = { value: 'old', label: t('Najstarsze'), compare: byDateAsc(e => String(e.date ?? '')), byDate: true }

  return (
    <RegistryList<any>
      items={expenses}
      isLoading={isLoading}
      itemKey={e => String(e.id)}
      dateOf={e => String(e.date ?? '').slice(0, 10)}
      searchText={e => [title(e), e.location, e.description, travelName(e), cat(e).label, source(e).label].filter(Boolean).join(' ')}
      searchPlaceholder={t('Nazwa, miejsce…')}
      statsLabel={t('Podsumowanie wydatków')}
      inline={inline}
      stats={list => {
        const sum = list.reduce((s, e) => s + pln(e), 0)
        const days = new Set(list.map(e => String(e.date ?? '').slice(0, 10)).filter(Boolean)).size
        const top = list.reduce<any>((m, e) => (pln(e) > (m ? pln(m) : 0) ? e : m), null)
        return [
          { icon: 'wallet', label: t('Łącznie'), value: formatCurrency(Math.round(sum)) },
          { icon: 'receipt', label: t('Pozycji'), value: list.length },
          { icon: 'expense', label: t('Średnio'), value: list.length ? formatCurrency(Math.round(sum / list.length)) : '—' },
          { icon: 'calendar', label: t('Na dzień z wydatkami'), value: days ? formatCurrency(Math.round(sum / days)) : '—' },
          { icon: 'crown', label: t('Największy'), value: top ? formatCurrency(Math.round(pln(top))) : '—' },
          ...(travels ? [{ icon: 'trips' as AppIconName, label: t('Podróży'), value: new Set(list.map(e => e.travelId).filter(Boolean)).size }] : []),
        ]
      }}
      groupSummary={list => `${list.length} · ${formatCurrency(Math.round(list.reduce((s, e) => s + pln(e), 0)))}`}
      split={{ label: t('Wydatki'), value: e => pln(e), format: n => formatCurrency(Math.round(n)), inline: true }}
      chips={chips}
      selects={[
        ...(travels ? [{ key: 'travel', label: t('Podróż'), all: t('Wszystkie podróże'), options: travels.map(entry => ({ value: String(entry.id), label: entry.name })), value: (e: any) => (e.travelId != null ? String(e.travelId) : undefined) }] : []),
        { key: 'pay', label: t('Płatność'), all: t('Każda płatność'), options: methods.map(m => ({ value: m, label: t(m) })), value: e => e.paymentMethod },
      ]}
      sorts={[
        ...(chronological ? [oldest, newest] : [newest, oldest]),
        { value: 'amount', label: t('Największe'), compare: byNumberDesc(pln) },
      ]}
      ranges={[
        { key: 'date', label: t('Data'), kind: 'date', value: e => e.date },
        { key: 'pln', label: MAIN, kind: 'number', value: pln },
      ]}
      layout={layout}
      tile={e => <ExpenseTile e={e} travelName={travelName(e)} onOpen={() => open(e)} />}
      columns={columns}
      onOpen={open}
      tileMin={280}
      empty={{ icon: 'wallet', title: t('Brak wydatków') }}
    />
  )
}
