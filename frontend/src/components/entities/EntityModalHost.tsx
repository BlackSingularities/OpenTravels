import { useEffect } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { takeHandedOverEntity, useEntityModal } from '../../stores/entityModalStore'
import { normalizeTransportType } from '../../config/constants'
import { TransportModal } from '../transport/TransportModal'
import { AccommodationModal } from '../accommodation/AccommodationModal'
import { ExpenseItemModal } from '../expenses/ExpenseItemModal'
import { CountryModal } from '../countries/CountryModal'

/** The single place record detail modals are rendered from — see `entityModalStore`. */
export default function EntityModalHost() {
  const { entity, closeEntity } = useEntityModal()
  const { pathname } = useLocation()
  useEffect(() => { closeEntity() }, [pathname, closeEntity])
  // a tab opened for one record (openEntityInNewTab): show it, then tidy the address
  const [params, setParams] = useSearchParams()
  const handoff = params.get('entity')
  useEffect(() => {
    if (!handoff) return
    const handed = takeHandedOverEntity(handoff)
    if (handed) useEntityModal.getState().openEntity(handed)
    setParams(prev => { prev.delete('entity'); return prev }, { replace: true })
  }, [handoff, setParams])
  if (!entity) return null
  const { kind, record, travelId, travelName, onDelete } = entity
  switch (kind) {
    case 'transport': {
      const type = record.type === 'flight' || record.type === 'car' ? record.type : normalizeTransportType(record.type)
      return <TransportModal item={{ ...record, type }} travelId={travelId ?? record.travelId} travelName={travelName} onClose={closeEntity} />
    }
    case 'accommodation':
      return <AccommodationModal acc={record} onClose={closeEntity} />
    case 'country':
      return <CountryModal country={record} onClose={closeEntity} />
    case 'activity':
    case 'purchase':
      return <ExpenseItemModal item={{ ...record, kind, travelId: travelId ?? record.travelId, travelName: travelName ?? record.travelName }} onClose={closeEntity} onDelete={onDelete} />
  }
}
