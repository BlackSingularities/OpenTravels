import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { accommodationsApi, travelsApi } from '../api/index'
import { queryKeys } from '../config/queryKeys'
import { formatCurrency, formatDate, formatPriceWithPln, pluralize } from '../utils/formatters'
import { imgUrl } from '../utils/imageUrl'
import { accommodationNights, effectiveCheckIn, effectiveCheckOut } from '../utils/accommodation'
import { useUIStore } from '../stores/uiStore'
import { useEntityModal } from '../stores/entityModalStore'
import { useTopBarSlot } from '../hooks/useTopBarSlot'
import AppIcon, { type AppIconName } from '../components/icons/AppIcon'
import CountryFlag from '../components/ui/CountryFlag'
import ImageWithFallback from '../components/ui/ImageWithFallback'
import RegistryList, { byDateAsc, byDateDesc, byNumberDesc, type RegistryColumn } from '../components/registry/RegistryList'
import { providerLogo, accommodationAddress, pricePerNightPln } from '../components/accommodation/AccommodationModal'

/** A stay with the figures every tile, sort and sum needs, computed once. */
interface StayRow {
  acc: any
  key: string
  checkIn: string
  checkOut: string
  nights: number
  pln: number | null
  perNight: number | null
}

const AMENITIES: Array<[string, AppIconName, string]> = [
  ['wifi', 'wifi', 'Wi-Fi'], ['airConditioning', 'thermometer', 'Klimatyzacja'], ['kitchen', 'food', 'Kuchnia'],
  ['washingMachine', 'refresh', 'Pralka'], ['balcony', 'tree', 'Balkon'], ['elevator', 'layers', 'Winda'],
]

const time = (v: string) => (v.includes('T') ? v.slice(11, 16) : null)
const day = (v: string) => (v ? formatDate(v.slice(0, 10), 'd MMM') : '—')

function toRow(acc: any, i: number): StayRow {
  const nights = accommodationNights(acc)
  const pln = Number(acc.pricePln ?? (String(acc.currency || 'PLN').toUpperCase() === 'PLN' ? acc.price : NaN))
  return {
    acc,
    key: String(acc.id ?? `${acc.travelId}-${acc.name}-${i}`),
    checkIn: effectiveCheckIn(acc) ?? '',
    checkOut: effectiveCheckOut(acc) ?? '',
    nights,
    pln: Number.isFinite(pln) && pln > 0 ? pln : null,
    perNight: pricePerNightPln(acc, nights),
  }
}

function StayTile({ row, onOpen }: { row: StayRow; onOpen: () => void }) {
  const { acc } = row
  const photo = acc.photos?.[0]
  const logo = providerLogo(acc.provider)
  const amenities = AMENITIES.filter(([k]) => acc[k])
  const floor = acc.floor != null && acc.floor !== '' ? (Number(acc.floor) === 0 ? 'parter' : `piętro ${acc.floor}`) : null
  return (
    <button type="button" className="reg-tile acc-tile" style={{ '--tone': 'var(--cat-stay)' } as React.CSSProperties} onClick={onOpen}>
      <span className={`acc-photo${photo ? '' : ' is-empty'}`}>
        {photo
          ? <ImageWithFallback src={imgUrl(photo)} alt="" />
          : <AppIcon name="hotel" size={34} />}
        {acc.country && <span className="acc-flag" title={acc.country}><CountryFlag country={acc.country} /></span>}
        {logo && <span className="acc-provider" title={acc.provider}><img src={logo} alt={acc.provider} /></span>}
        {row.nights > 0 && <span className="acc-nights num">{pluralize(row.nights, 'noc', 'noce', 'nocy')}</span>}
      </span>

      <span className="reg-tile-head">
        <span className="reg-kind"><AppIcon name="bed" size={14} />{acc.city || 'Nocleg'}</span>
        <span className="reg-date">{row.checkIn ? `${day(row.checkIn)} – ${day(row.checkOut)}` : ''}</span>
      </span>
      <span className="reg-title">{acc.name}</span>
      {accommodationAddress(acc) && <span className="reg-text">{accommodationAddress(acc)}</span>}

      <span className="reg-facts">
        {time(row.checkIn) && <span className="reg-fact"><AppIcon name="login" size={12} />{time(row.checkIn)}</span>}
        {time(row.checkOut) && <span className="reg-fact"><AppIcon name="logout" size={12} />{time(row.checkOut)}</span>}
        {acc.beds && <span className="reg-fact"><AppIcon name="bed" size={12} />{acc.beds}</span>}
        {floor && <span className="reg-fact"><AppIcon name="layers" size={12} />{floor}</span>}
      </span>
      {amenities.length > 0 && (
        <span className="acc-amenities">
          {amenities.map(([k, icon, label]) => <span key={k} title={label}><AppIcon name={icon} size={13} />{label}</span>)}
        </span>
      )}

      <span className="reg-tile-foot">
        {acc.travelName && <span className="reg-fact reg-trip"><AppIcon name="trips" size={12} />{acc.travelName}</span>}
        {acc.price ? (
          <span className="reg-price num">
            {formatPriceWithPln(acc.price, acc.currency || 'PLN', acc.pricePln)}
            {row.perNight && <small>{formatCurrency(row.perNight)} / noc</small>}
          </span>
        ) : null}
      </span>
    </button>
  )
}

export default function AccommodationsPage() {
  const slot = useTopBarSlot()
  const layout = useUIStore(s => s.accommodationsLayout)
  const openEntity = useEntityModal(s => s.openEntity)

  const { data: accommodations = [], isLoading } = useQuery({
    queryKey: queryKeys.accommodations.all({}),
    queryFn: () => accommodationsApi.list({}),
  })
  const { data: travels = [] } = useQuery({ queryKey: queryKeys.travels.all(), queryFn: () => travelsApi.list() })

  const rows = useMemo(() => (accommodations as any[]).map(toRow), [accommodations])
  const distinct = (pick: (r: StayRow) => string | undefined) =>
    [...new Set(rows.map(pick).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, 'pl'))

  const providers = distinct(r => r.acc.provider)
  const chips = providers.map(p => {
    const logo = providerLogo(p)
    return { key: p, label: p, icon: logo ? <img className="reg-chip-logo" src={logo} alt="" /> : undefined, match: (r: StayRow) => r.acc.provider === p }
  })

  const columns: RegistryColumn<StayRow>[] = [
    { label: 'Nazwa', cell: r => <><strong>{r.acc.name}</strong><span className="reg-table-sub">{accommodationAddress(r.acc)}</span></> },
    { label: 'Miasto', cell: r => r.acc.city || '—' },
    { label: 'Zameldowanie', cell: r => (r.checkIn ? `${day(r.checkIn)}${time(r.checkIn) ? `, ${time(r.checkIn)}` : ''}` : '—') },
    { label: 'Wymeldowanie', cell: r => (r.checkOut ? `${day(r.checkOut)}${time(r.checkOut) ? `, ${time(r.checkOut)}` : ''}` : '—') },
    { label: 'Noce', num: true, cell: r => r.nights || '—' },
    { label: 'Usługodawca', cell: r => r.acc.provider || '—' },
    { label: 'Podróż', cell: r => r.acc.travelName || '—' },
    { label: 'Za noc', num: true, cell: r => (r.perNight ? formatCurrency(r.perNight) : '—') },
    { label: 'Koszt', num: true, cell: r => (r.acc.price ? formatPriceWithPln(r.acc.price, r.acc.currency || 'PLN', r.acc.pricePln) : '—') },
  ]

  return (
    <div className="page-container" style={{ maxWidth: 'none' }}>
      <RegistryList<StayRow>
        items={rows}
        isLoading={isLoading}
        itemKey={r => r.key}
        dateOf={r => r.checkIn.slice(0, 10)}
        searchText={r => [r.acc.name, r.acc.city, r.acc.address, r.acc.country, r.acc.provider, r.acc.travelName].filter(Boolean).join(' ')}
        searchPlaceholder="Nazwa, miasto, adres…"
        statsLabel="Podsumowanie noclegów"
        statsSlot={slot}
        stats={items => {
          const nights = items.reduce((s, r) => s + r.nights, 0)
          const pln = items.reduce((s, r) => s + (r.pln ?? 0), 0)
          const pricedNights = items.reduce((s, r) => s + (r.pln ? r.nights : 0), 0)
          return [
            { icon: 'hotel', label: 'Noclegów', value: items.length },
            { icon: 'moon', label: 'Nocy', value: nights },
            { icon: 'wallet', label: 'Koszt', value: formatCurrency(Math.round(pln)) },
            { icon: 'expense', label: 'Średnio za noc', value: pricedNights ? formatCurrency(Math.round(pln / pricedNights)) : '—' },
            { icon: 'calendar', label: 'Średni pobyt', value: items.length ? `${(nights / items.length).toFixed(1).replace('.', ',')} nocy` : '—' },
            { icon: 'countries', label: 'Krajów', value: new Set(items.map(r => r.acc.country).filter(Boolean)).size },
          ]
        }}
        groupSummary={items => {
          const nights = items.reduce((s, r) => s + r.nights, 0)
          const pln = items.reduce((s, r) => s + (r.pln ?? 0), 0)
          return `${items.length} · ${pluralize(nights, 'noc', 'noce', 'nocy')}${pln ? ` · ${formatCurrency(Math.round(pln))}` : ''}`
        }}
        chips={chips}
        selects={[
          { key: 'travel', label: 'Podróż', all: 'Wszystkie podróże', options: (travels as any[]).map(t => ({ value: String(t.id), label: t.name })), value: r => (r.acc.travelId != null ? String(r.acc.travelId) : undefined) },
          { key: 'country', label: 'Kraj', all: 'Wszystkie kraje', options: distinct(r => r.acc.country).map(c => ({ value: c, label: c })), value: r => r.acc.country },
        ]}
        sorts={[
          { value: 'new', label: 'Najnowsze', compare: byDateDesc(r => r.checkIn), byDate: true },
          { value: 'old', label: 'Najstarsze', compare: byDateAsc(r => r.checkIn), byDate: true },
          { value: 'price', label: 'Najdroższe', compare: byNumberDesc(r => r.pln) },
          { value: 'night', label: 'Najdroższa noc', compare: byNumberDesc(r => r.perNight) },
          { value: 'nights', label: 'Najdłuższe', compare: byNumberDesc(r => r.nights) },
        ]}
        ranges={[
          { key: 'date', label: 'Zameldowanie', kind: 'date', value: r => r.checkIn },
          { key: 'nights', label: 'Noce', kind: 'number', value: r => r.nights },
          { key: 'pln', label: 'zł', kind: 'number', value: r => r.pln },
        ]}
        layout={layout}
        tile={r => <StayTile row={r} onOpen={() => openEntity({ kind: 'accommodation', record: r.acc })} />}
        columns={columns}
        onOpen={r => openEntity({ kind: 'accommodation', record: r.acc })}
        tileMin={300}
        empty={{ icon: 'hotel', title: 'Brak noclegów' }}
      />
    </div>
  )
}
