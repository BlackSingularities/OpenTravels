import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { accommodationsApi, expenseItemsApi, transportApi, travelsApi } from '../../api/index'
import { queryKeys } from '../../config/queryKeys'
import { fetchAllPages } from '../../utils/fetchAllPages'
import { formatDate } from '../../utils/formatters'
import { imgUrl } from '../../utils/imageUrl'
import { useEntityModal } from '../../stores/entityModalStore'
import { useUIStore } from '../../stores/uiStore'
import { LegTile } from '../../features/transport/TransportView'
import { toLegs } from '../../features/transport/transportItems'
import { StayTile, toRow } from '../../pages/AccommodationsPage'
import { ItemTile } from '../../pages/AttractionsPage'
import AppIcon from '../icons/AppIcon'
import { Loader2 } from '../icons/symbols'
import { t } from '../../i18n'

/** What was clicked on the map: a route, a pin of a record, or a photo. */
export type MapPick =
  | { kind: 'transport'; id: string }
  | { kind: 'stay'; id: string; name?: string; date?: string }
  | { kind: 'item'; id: string; name?: string; date?: string }
  | { kind: 'photo'; id: string; thumb?: string; title?: string; date?: string; ids: string[] }

/**
 * The tile of the clicked record, the same one its registry page shows
 * (Transport, Noclegi, Aktywności i zakupy), floating over the map instead of
 * a Leaflet bubble. A click on the tile opens the record's own window.
 */
export default function MapRecordCard({ pick, travelId, onClose }: { pick: MapPick; travelId?: string; onClose: () => void }) {
  const openEntity = useEntityModal(s => s.openEntity)
  const openLightbox = useUIStore(s => s.openLightbox)
  const { data: travels = [] } = useQuery({ queryKey: queryKeys.travels.all(), queryFn: () => travelsApi.list() })
  const tripName = (id?: string) => (id ? (travels as any[]).find(tr => tr.id === id)?.name : undefined)

  const isT = pick.kind === 'transport'
  // by id; pins of old data without one by name and day
  const same = (rec: any, name?: string, date?: string) => (pick.id
    ? String(rec.id) === pick.id
    : 'name' in pick && !!pick.name && name === pick.name && (!pick.date || String(date ?? '').slice(0, 10) === pick.date.slice(0, 10)))
  // inside a trip: its own lists (already loaded by its tabs); on the world map: everything
  const tripT = useQuery<any>({ queryKey: queryKeys.travels.transport(travelId ?? ''), queryFn: () => travelsApi.transport(travelId!), enabled: isT && !!travelId })
  const tripItems = useQuery<any[]>({ queryKey: queryKeys.travels.expenseItems(travelId ?? ''), queryFn: () => travelsApi.expenseItems(travelId!), enabled: pick.kind === 'item' && !!travelId })
  const flights = useQuery({ queryKey: queryKeys.transport.flights({ per_page: 10000 }), queryFn: () => transportApi.flights({ per_page: 10000 }), enabled: isT && !travelId })
  const cars = useQuery({ queryKey: queryKeys.transport.carTrips(), queryFn: () => transportApi.carTrips(), enabled: isT && !travelId })
  const other = useQuery({ queryKey: queryKeys.transport.other(), queryFn: () => transportApi.other(), enabled: isT && !travelId })
  const stays = useQuery({ queryKey: queryKeys.accommodations.all({}), queryFn: () => accommodationsApi.list({}), enabled: pick.kind === 'stay' })
  const items = useQuery({ queryKey: queryKeys.expenseItems.all({ all: true }), queryFn: () => fetchAllPages<any>(expenseItemsApi.list), enabled: pick.kind === 'item' && !travelId })

  const leg = useMemo(() => {
    if (!isT) return null
    const lists = travelId
      ? (tripT.data ? [tripT.data.flights ?? [], tripT.data.carTrips ?? [], tripT.data.other ?? []] : null)
      : (flights.data && cars.data && other.data ? [flights.data.items ?? [], cars.data ?? [], other.data ?? []] : null)
    if (!lists) return null
    return toLegs(lists[0], lists[1], lists[2]).map(l => (l.travelId || !travelId ? l : { ...l, travelId }))
      .find(l => String(l.record.id) === pick.id) ?? null
  }, [isT, travelId, tripT.data, flights.data, cars.data, other.data, pick.id])
  const stay = useMemo(() => {
    const i = (stays.data as any[] | undefined)?.findIndex(a => same(a, a.name, a.checkIn ?? a.check_in)) ?? -1
    return i >= 0 ? toRow((stays.data as any[])[i], i) : null
  }, [stays.data, pick])
  const itemList = (travelId ? tripItems.data : items.data) as any[] | undefined
  const item = useMemo(() => itemList?.find(x => same(x, x.name ?? x.description, x.date)) ?? null, [itemList, pick])

  const loading = isT ? (travelId ? tripT.isLoading : flights.isLoading || cars.isLoading || other.isLoading)
    : pick.kind === 'stay' ? stays.isLoading : pick.kind === 'item' ? (travelId ? tripItems.isLoading : items.isLoading) : false

  let body: React.ReactNode
  if (pick.kind === 'photo') {
    body = (
      <button type="button" className="reg-tile map-card-photo" onClick={() => { onClose(); openLightbox(pick.id, pick.ids) }}>
        {pick.thumb && <img src={imgUrl(pick.thumb)} alt="" />}
        <span className="reg-tile-head">
          <span className="reg-kind"><AppIcon name="camera" size={14} />{t('Zdjęcie')}</span>
          {pick.date && <time className="reg-date">{formatDate(pick.date.slice(0, 10), 'd MMM yyyy')}</time>}
        </span>
        {pick.title && <span className="reg-title">{pick.title}</span>}
      </button>
    )
  } else if (leg) {
    const name = tripName(leg.travelId)
    body = <LegTile leg={leg} travelName={name} onOpen={() => { onClose(); openEntity({ kind: 'transport', record: leg.record, travelId: leg.travelId, travelName: name }) }} />
  } else if (stay) {
    const r = { ...stay, acc: { ...stay.acc, travelName: stay.acc.travelName ?? tripName(stay.acc.travelId) } }
    body = <StayTile row={r} onOpen={() => { onClose(); openEntity({ kind: 'accommodation', record: stay.acc, travelId: stay.acc.travelId }) }} />
  } else if (item) {
    const it = { ...item, travelName: item.travelName ?? tripName(item.travelId) }
    body = <ItemTile item={it} onOpen={() => { onClose(); openEntity({ kind: item.kind === 'purchase' ? 'purchase' : 'activity', record: item, travelId: item.travelId }) }} />
  } else if (loading) {
    body = <div className="map-card-wait"><Loader2 size={18} className="app-spin" /></div>
  } else {
    body = <div className="map-card-wait">{t('Nie znaleziono tego wpisu.')}</div>
  }

  return (
    <div className="map-card" onClick={e => e.stopPropagation()}>
      <button type="button" className="map-card-close icon-btn" onClick={onClose} aria-label={t('Zamknij')} title={t('Zamknij')}>
        <AppIcon name="close" size={14} />
      </button>
      {body}
    </div>
  )
}
