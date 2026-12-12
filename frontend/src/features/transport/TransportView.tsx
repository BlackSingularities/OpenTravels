import { useMemo } from 'react'
import { formatCurrency, formatDate, formatPriceWithPln } from '../../utils/formatters'
import { getTransportIcon } from '../../utils/transportIcons'
import { useEntityModal } from '../../stores/entityModalStore'
import { useUIStore } from '../../stores/uiStore'
import AppIcon from '../../components/icons/AppIcon'
import RegistryList, { byDateAsc, byDateDesc, byNumberDesc, type RegistryColumn, type RegistrySort } from '../../components/registry/RegistryList'
import { legStats, type TransportLeg } from './transportItems'
import { locale, t } from '../../i18n'
import { MAIN } from '../../config/currency'

/**
 * The transport list — the same view in the Transport registry and in a
 * travel's Transport tab. Each leg opens the shared transport detail modal.
 */

const kmFmt = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 })
const km = (v: number | null) => (v ? `${kmFmt.format(v)} km` : null)
export function duration(min: number | null): string | null {
  if (!min) return null
  const h = Math.floor(min / 60), m = min % 60
  return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`
}
const priceText = (l: TransportLeg) =>
  l.price > 0 ? formatPriceWithPln(l.price, l.currency, l.pricePln ?? undefined)
    : l.sharedPrice ? formatPriceWithPln(l.record.linkedAttractionPrice, l.record.linkedAttractionCurrency || MAIN)
      : null
const when = (l: TransportLeg) => `${l.date}${l.depTime ?? ''}`

// ── tile ────────────────────────────────────────────────────────────────────

function LegTile({ leg, travelName, onOpen }: { leg: TransportLeg; travelName?: string; onOpen: () => void }) {
  const Icon = getTransportIcon(leg.mode)
  const price = priceText(leg)
  const timed = !!(leg.depTime || leg.arrTime)
  return (
    <button type="button" className={`reg-tile tp-tile${timed ? '' : ' is-untimed'}`} style={{ '--tone': leg.color } as React.CSSProperties} onClick={onOpen}>
      <span className="reg-tile-head">
        <span className="reg-kind"><Icon size={14} />{leg.label}</span>
        {(leg.carrier || leg.number) && <span className="reg-aside">{[leg.carrier, leg.number].filter(Boolean).join(' ')}</span>}
        {leg.date && <time className="reg-date" dateTime={leg.date}>{formatDate(leg.date, 'd MMM yyyy')}</time>}
      </span>

      <span className="tp-route">
        <span className="tp-end">
          {timed && <b className="tp-time num">{leg.depTime ?? '—'}</b>}
          <span className="tp-place">{leg.from}</span>
          {leg.fromSub && <span className="tp-sub">{leg.fromSub}</span>}
        </span>
        <span className="tp-line" aria-hidden="true">
          <i className="tp-line-track" />
          <span className="tp-line-badge"><Icon size={13} /></span>
          {duration(leg.minutes) && <span className="tp-line-dur num">{duration(leg.minutes)}</span>}
        </span>
        <span className="tp-end is-dest">
          {timed && (
            <b className="tp-time num">
              {leg.arrTime ?? '—'}
              {leg.overnight > 0 && <sup>+{leg.overnight}</sup>}
            </b>
          )}
          <span className="tp-place">{leg.to}</span>
          {leg.toSub && <span className="tp-sub">{leg.toSub}</span>}
        </span>
      </span>

      <span className="reg-tile-foot">
        {km(leg.km) && <span className="reg-fact"><AppIcon name="distance" size={12} />{km(leg.km)}</span>}
        {travelName && <span className="reg-fact reg-trip"><AppIcon name="trips" size={12} />{travelName}</span>}
        <span className={`reg-price num${leg.sharedPrice ? ' is-muted' : ''}`}
          title={leg.sharedPrice ? t('Cena aktywności „{linkedAttractionName}” — informacyjnie, nie liczona do kosztów transportu', { linkedAttractionName: leg.record.linkedAttractionName ?? '' }) : undefined}>
          {price ?? ''}
        </span>
      </span>
    </button>
  )
}

// ── view ────────────────────────────────────────────────────────────────────

export default function TransportView({ legs, isLoading, travels, statsSlot, chronological = false }: {
  legs: TransportLeg[]
  isLoading?: boolean
  /** Registry only: travel names for the tiles and the travel filter. */
  travels?: Array<{ id: string | number; name: string }>
  /** Where the figures go — the top bar slot, or inline when null. */
  statsSlot?: HTMLElement | null
  /** A single trip reads oldest → newest. */
  chronological?: boolean
}) {
  const layout = useUIStore(s => s.transportLayout)
  const openEntity = useEntityModal(s => s.openEntity)
  const travelNames = useMemo(() => new Map((travels ?? []).map(timer => [String(timer.id), timer.name])), [travels])
  const travelName = (l: TransportLeg) => (travels && l.travelId ? travelNames.get(l.travelId) : undefined)

  const chips = useMemo(() => {
    const modes = new Map<string, TransportLeg>()
    legs.forEach(l => { if (!modes.has(l.mode)) modes.set(l.mode, l) })
    return [...modes.values()].map(l => {
      const Icon = getTransportIcon(l.mode)
      return { key: l.mode, label: l.label, color: l.color, icon: <Icon size={13} />, match: (x: TransportLeg) => x.mode === l.mode }
    }).sort((a, b) => legs.filter(b.match).length - legs.filter(a.match).length)
  }, [legs])

  const newest: RegistrySort<TransportLeg> = { value: 'new', label: t('Najnowsze'), compare: byDateDesc(when), byDate: true }
  const oldest: RegistrySort<TransportLeg> = { value: 'old', label: t('Najstarsze'), compare: byDateAsc(when), byDate: true }
  const sorts: RegistrySort<TransportLeg>[] = [
    ...(chronological ? [oldest, newest] : [newest, oldest]),
    { value: 'price', label: t('Najdroższe'), compare: byNumberDesc(l => l.pricePln) },
    { value: 'km', label: t('Najdłuższe'), compare: byNumberDesc(l => l.km) },
  ]

  const columns: RegistryColumn<TransportLeg>[] = [
    { label: t('Środek'), cell: l => { const Icon = getTransportIcon(l.mode); return <span className="tp-mode" style={{ '--tone': l.color } as React.CSSProperties}><Icon size={13} />{l.label}</span> } },
    { label: t('Trasa'), cell: l => <><strong>{l.from} → {l.to}</strong>{travelName(l) && <span className="reg-table-sub">{travelName(l)}</span>}</> },
    { label: t('Data'), cell: l => (l.date ? formatDate(l.date, 'd MMM yyyy') : '—') },
    { label: t('Godziny'), cell: l => (l.depTime || l.arrTime ? `${l.depTime ?? '—'} – ${l.arrTime ?? '—'}${l.overnight ? ` +${l.overnight}` : ''}` : '—') },
    { label: t('Czas'), cell: l => duration(l.minutes) ?? '—' },
    { label: t('Dystans'), cell: l => km(l.km) ?? '—' },
    { label: t('Przewoźnik'), cell: l => [l.carrier, l.number].filter(Boolean).join(' ') || '—' },
    { label: t('Cena'), num: true, cell: l => priceText(l) ?? '—' },
  ]

  return (
    <RegistryList<TransportLeg>
      items={legs}
      isLoading={isLoading}
      itemKey={l => l.id}
      domId={l => ((l.record as { id?: string } | undefined)?.id ? `rec-${(l.record as { id?: string }).id}` : undefined)}
      dateOf={l => l.date}
      searchText={l => [l.from, l.to, l.fromSub, l.toSub, l.carrier, l.number, travelName(l) ?? ''].join(' ')}
      searchPlaceholder={t('Miasto, przewoźnik, numer…')}
      statsLabel={t('Podsumowanie transportu')}
      statsSlot={statsSlot}
      stats={items => {
        const s = legStats(items)
        return [
          { icon: 'route', label: t('Przejazdów'), value: s.count },
          { icon: 'distance', label: t('Kilometrów'), value: kmFmt.format(s.km) },
          { icon: 'clock', label: t('W drodze'), value: duration(s.minutes) ?? '—' },
          { icon: 'wallet', label: t('Koszt'), value: formatCurrency(s.pln) },
          { icon: 'expense', label: t('Średnio za przejazd'), value: s.avg ? formatCurrency(s.avg) : '—' },
          { icon: 'tree', label: t('CO₂ (szac.)'), value: `${kmFmt.format(s.co2)} kg` },
        ]
      }}
      groupSummary={items => { const s = legStats(items); return `${s.count} · ${kmFmt.format(s.km)} km${s.pln ? ` · ${formatCurrency(s.pln)}` : ''}` }}
      chips={chips}
      selects={travels ? [{ key: 'travel', label: t('Podróż'), all: t('Wszystkie podróże'), options: travels.map(timer => ({ value: String(timer.id), label: timer.name })), value: l => l.travelId }] : []}
      sorts={sorts}
      ranges={[
        { key: 'date', label: t('Data'), kind: 'date', value: l => l.date },
        { key: 'km', label: 'km', kind: 'number', value: l => l.km },
        { key: 'pln', label: MAIN, kind: 'number', value: l => l.pricePln },
      ]}
      layout={layout}
      tile={l => <LegTile leg={l} travelName={travelName(l)} onOpen={() => openEntity({ kind: 'transport', record: l.record, travelId: l.travelId, travelName: travelName(l) })} />}
      columns={columns}
      onOpen={l => openEntity({ kind: 'transport', record: l.record, travelId: l.travelId, travelName: travelName(l) })}
      tileMin={330}
      empty={{ icon: 'route', title: t('Brak przejazdów') }}
    />
  )
}
